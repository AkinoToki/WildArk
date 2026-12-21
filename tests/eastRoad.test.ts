import RAPIER from '@dimforge/rapier3d-compat';
import { PerspectiveCamera, Scene, Vector3 } from 'three';
import { afterEach, expect, it, vi } from 'vitest';
import { EnergyCircuit } from '../src/arts/EnergyCircuit';
import type { InputSnapshot } from '../src/core/InputManager';
import { SoundSynth } from '../src/core/SoundSynth';
import { EAST_WALL } from '../src/east/Bounds';
import { EastLine } from '../src/east/EastLine';
import { eastGuide, Letters, letters } from '../src/east/Letters';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { PlayerController } from '../src/player/PlayerController';
import { SandboxArena } from '../src/sandbox/SandboxArena';
import { createProceduralMaterials } from '../src/visuals/ProceduralMaterials';

afterEach(()=>vi.unstubAllGlobals());

it('walks from the original landing pad to the office, around all four stops and up to the garden',{timeout:18000},async()=>{
  // Only texture painting needs a browser. Use the actual arena and Rapier colliders.
  const noop=()=>{};
  const gradient=()=>({addColorStop:noop});
  const ctx=new Proxy({createLinearGradient:gradient,createRadialGradient:gradient,
    getImageData:()=>({data:new Uint8Array(0)})},{get:(obj,k)=>Reflect.get(obj,k)??noop});
  vi.stubGlobal('Path2D',class {});
  vi.stubGlobal('document',{createElement:()=>({getContext:()=>ctx})});
  const physics=new PhysicsWorld(new Scene(),{
    onReactionLog:noop,onSound:noop,onSpRefill:noop,onFloatingNumber:noop,
  });
  await physics.init();
  try {
    const mats=createProceduralMaterials();
    new SandboxArena(physics.scene,physics,mats).rebuild();
    const arenaCount=physics.world.colliders.len();
    const east=new EastLine(physics,mats);
    const sound=new SoundSynth();
    sound.enabled=false;
    const player=new PlayerController(physics.scene,new PerspectiveCamera(),physics,new EnergyCircuit(),sound);
    const book=new Letters();
    const p=player.position;
    const step=(moveZ:number)=>{
      player.update(1/60,{moveX:0,moveZ,mouseDX:0,mouseDY:0,selectSlot:null} as InputSnapshot,false);
      physics.step(1/60);
    };
    for(let frame=0;frame<60;frame++) step(0);
    for(let frame=0;frame<800;frame++){
      const {point}=eastGuide(book,p);
      player.yaw=Math.atan2(p.x-point.x,p.z-point.z);
      step(-1);
      if(book.read(p,player.locomotion==='grounded')) break;
    }
    expect([...book.found],p.toArray().join(',')).toEqual([0]);
    expect(p.z).toBeLessThan(11);
    // Follow only the live route cues. No jumps, scripted waypoints or
    // interaction from the wrong floor to skip a section of the route.
    for(let i=1;i<=letters.length;i++){
      for(let frame=0;frame<2200;frame++){
        const {point}=eastGuide(book,p);
        if(book.next===letters.length && p.y>13.4 && Math.hypot(p.x-80.34,p.z-12)<.4) break;
        player.yaw=Math.atan2(p.x-point.x,p.z-point.z);
        step(-1);
        if(i<letters.length && book.read(p,player.locomotion==='grounded')===letters[i]) break;
      }
      const context='leg '+i+' at '+p.toArray()+' towards '+JSON.stringify(eastGuide(book,p));
      if(i<letters.length) expect(book.found.has(i),context).toBe(true);
      else expect(p.distanceTo(new Vector3(80.34,13.5,12)),context).toBeLessThan(.45);
    }
    expect(book.complete).toBe(false);
    // Use the real controller from the wet apron. The arena clamp used to
    // stop 21 cm short of a grip. A plain section must retain that setback.
    p.set(163.74,0,42);
    player.velocity.set(0,0,0);
    player.locomotion='grounded';
    player.yaw=Math.PI;
    const climbing=()=>player.locomotion==='climbing';
    let onWall=false;
    for(let i=0;i<328;i++){
      step(-1);
      if(climbing()) onWall=true;
    }
    expect(onWall).toBe(true);
    expect(p.y).toBeCloseTo(11.2,2);
    expect(p.z).toBeGreaterThan(48);
    expect(p.z).toBeLessThan(50);
    expect(player.locomotion).toBe('grounded');
    step(0);
    player.yaw=0;
    for(let i=0;i<110;i++) step(-1);
    expect(p.z).toBeLessThan(46);
    expect(p.y).toBeCloseTo(0,2);
    p.set(173.74,0,42);
    player.yaw=Math.PI;
    for(let i=0;i<92;i++) step(-1);
    expect(p.z).toBeCloseTo(47);
    expect(p.y).toBeCloseTo(0);
    const edge=new RAPIER.Ray({x:EAST_WALL-2,y:1,z:43},{x:1,y:0,z:0});
    const wall=physics.world.castRay(edge,3,true,RAPIER.QueryFilterFlags.ONLY_FIXED);
    expect(wall?.timeOfImpact).toBeCloseTo(2);
    const count=physics.world.colliders.len();
    physics.clearDynamicWorld();
    east.reset();
    physics.world.updateSceneQueries();
    for(const [x,y,z] of [[170,13,-26],[76,13.5,12],[95,4.065,-24.6],[163.74,11.2,49]]){
      const ray=new RAPIER.Ray({x,y:y+.8,z},{x:0,y:-1,z:0});
      const hit=physics.world.castRay(ray,2,true);
      expect(hit?.timeOfImpact).toBeCloseTo(.8,2);
    }
    expect(physics.world.colliders.len()).toBe(count-arenaCount);
  } finally {
    physics.world.free();
  }
});
