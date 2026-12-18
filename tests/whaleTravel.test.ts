import { Group, MeshStandardMaterial, PerspectiveCamera, Scene, Vector3 } from 'three';
import { expect, it } from 'vitest';
import { EnergyCircuit } from '../src/arts/EnergyCircuit';
import type { InputSnapshot } from '../src/core/InputManager';
import { SoundSynth } from '../src/core/SoundSynth';
import { EastLine } from '../src/east/EastLine';
import { eastStart } from '../src/east/Letters';
import { stations, trailGuide, WhaleTrail } from '../src/east/WhaleTrail';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { PlayerController } from '../src/player/PlayerController';
import type { ProceduralMaterialSet } from '../src/visuals/ProceduralMaterials';

it('relights the street, launches through the ring and cools the wreck on a continuous foot route',{timeout:12000},async()=>{
  const noop=()=>{};
  const physics=new PhysicsWorld(new Scene(),{
    onReactionLog:noop,onSound:noop,onSpRefill:noop,onFloatingNumber:noop,
  });
  await physics.init();
  try {
    physics.addStaticBox(new Vector3(122,-.5,0),new Vector3(72,.5,50),new Group(),'east apron');
    const east=new EastLine(physics,{
      warmWood:new MeshStandardMaterial(),stonePath:new MeshStandardMaterial(),
    } as ProceduralMaterialSet);
    const trail=new WhaleTrail();
    const sound=new SoundSynth();
    sound.enabled=false;
    const player=new PlayerController(physics.scene,new PerspectiveCamera(),physics,new EnergyCircuit(),sound);
    const p=player.position;
    const events:number[]=[];
    const dt=1/60;
    const tick=(input:Partial<InputSnapshot>={})=>{
      player.update(dt,{moveX:0,moveZ:0,mouseDX:0,mouseDY:0,selectSlot:null,...input} as InputSnapshot,false);
      physics.step(dt);
      const bits=east.step(trail,dt,player);
      if(bits) events.push(bits);
    };
    const wait=(n:number)=>{ for(let i=0;i<n;i++) tick(); };
    const approach=(id:number,range:number)=>{
      const site=stations[id];
      for(let i=0;i<1500;i++){
        const {point}=trailGuide(trail,p);
        player.yaw=Math.atan2(p.x-point.x,p.z-point.z);
        if(player.locomotion==='grounded' && Math.hypot(p.x-site.x,p.z-site.z)<range) break;
        tick({moveZ:-1});
      }
      wait(20);
      expect(Math.hypot(p.x-site.x,p.z-site.z),site.name+' '+p.toArray()).toBeLessThan(range);
      expect(player.locomotion).toBe('grounded');
      player.yaw=Math.atan2(p.x-site.x,p.z-site.z);
    };
    const strike=(selectSlot:1|2)=>tick({selectSlot,lmbReleased:true,lmbHoldDuration:.1});

    p.copy(eastStart);
    approach(0,2.5);
    strike(1); wait(25);
    expect(trail.count).toBe(0);
    strike(1); wait(30);
    expect(events).toEqual([1]);

    approach(1,.65);
    expect(trail.count).toBe(1);
    // Aim at the grass inside the ring and place a real T1 spring pad.
    player.pitch=1;
    for(let i=0;i<25;i++) tick({selectSlot:3,aimHeld:true});
    tick({aimHeld:true,lmbReleased:true,lmbHoldDuration:.1});
    player.pitch=.08;
    wait(20);
    expect(player.velocity.y).toBeGreaterThan(0);
    expect(events).toEqual([1,2]);

    approach(2,2.6);
    strike(2); wait(25);
    expect(trail.complete).toBe(false);
    strike(2); wait(45);
    expect(events).toEqual([1,2,4]);
    expect(trail.complete).toBe(true);
    expect(trail.unlocked).toBe(true);
  } finally {
    physics.world.free();
  }
});
