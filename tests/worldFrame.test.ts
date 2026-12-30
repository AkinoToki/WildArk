import { describe, it, expect, vi } from 'vitest';
import { Group, PerspectiveCamera, Scene, Vector3 } from 'three';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { WorldFrame } from '../src/world/WorldFrame';
import { ChunkStreamer } from '../src/world/ChunkStreamer';
import { toLocal, toWorld, REGIONS } from '../src/world/WorldRegistry';
import { worldHeight } from '../src/world/WorldTerrain';
import { RecoveryController } from '../src/recovery/world/RecoveryController';
import { PlayerController } from '../src/player/PlayerController';
import { SoundSynth } from '../src/core/SoundSynth';
import { EnergyCircuit } from '../src/arts/EnergyCircuit';
import type { InputSnapshot } from '../src/core/InputManager';

const zero = {x:0,z:0};
const down = new Vector3(0,-1,0);
const noop=()=>{};
async function run(test:(p: PhysicsWorld,f:WorldFrame)=>void, terrain=false) {
  const p = new PhysicsWorld(new Scene(),{
    onReactionLog:noop,onFloatingNumber:noop,onSpRefill:vi.fn(),onSound:noop,
  });
  await p.init();
  const stream = terrain ? new ChunkStreamer(p.scene,p) : undefined;
  const f = new WorldFrame(p,(point,origin)=>stream?.update(point,origin));
  try { test(p,f); } finally { stream?.dispose(); p.world.free(); }
}

describe('regional runtime',()=>{
  it('isolates colliders, mesh visibility, water and combat lists at identical local coordinates',()=>run((p,f)=>{
    const make=(y:number)=>p.addStaticBox(new Vector3(0,y,0),new Vector3(1,.5,1),new Group(),'platform');
    const lake=f.capture('frostlake',()=>make(1));
    const city=f.capture('whitecove',()=>make(4));
    const top=()=>p.raycast(new Vector3(0,8,0),down,12)?.point.y;
    for (let i=0;i<3;i++) {
      f.enter('frostlake',zero);
      expect(top()).toBeCloseTo(1.5);
      expect(p.isInWater(new Vector3(-26,0,-2))).toBe(true);
      f.beforeDraw();
      expect(lake.mesh.visible).toBe(true);
      expect(city.mesh.visible).toBe(false);
      f.afterDraw();
      f.enter('whitecove',zero);
      expect(p.isInWater(new Vector3(-26,0,-2))).toBe(false);
      expect(top()).toBeCloseTo(4.5);
      expect(p.bodies.map(b=>b.id)).toEqual([city.id]);
    }
    expect(p.world.bodies.len()).toBe(2);
    expect(p.callbacks.onSpRefill).not.toHaveBeenCalled();
  }));

  it('isolates heat, frost and steam while preserving the texture identity on return',()=>run((p,f)=>{
    f.enter('frostlake',zero);
    const texture=p.meadow.pixels;
    const point=new Vector3(29.5,1,28.5);
    p.climate.steam(point,2);
    p.meadow.react('cryo',point,3);
    const first=texture.slice();
    expect(first.some(x=>x>0)).toBe(true);
    f.enter('highlands',zero);
    expect(p.meadow.pixels.some(x=>x>0)).toBe(false);
    expect(p.climate.hasSteam(point)).toBe(false);
    p.climate.step(4);
    f.enter('frostlake',zero);
    expect(p.meadow.pixels).toBe(texture);
    expect(texture.every((v,i)=>v===first[i])).toBe(true);
    expect(p.climate.hasSteam(point)).toBe(true);
  }));

  it('retires parked bodies permanently, resets all banks and ignores previous world handles',()=>run((p,f)=>{
    const spawn=()=>p.addStaticBox(new Vector3(),new Vector3(1,1,1),new Group(),'test');
    const old=f.capture('highlands',spawn);
    f.capture('outpost07',spawn);
    f.enter('whitecove',zero);
    p.retireBody(old);
    f.enter('highlands',zero);
    expect(p.bodies).toHaveLength(0);
    p.clearDynamicWorld();
    expect(p.scene.children).toHaveLength(0);
    f.enter('outpost07',zero);
    expect(p.bodies).toHaveLength(0);
    expect(p.world.bodies.len()).toBe(0);
  }));

  it('conserves world coordinates, camera boom, momentum and map limits across all seven regions',()=>run((_p,f)=>{
    const feet = new Vector3(), model = new Vector3(), camera = new Vector3();
    const boom=new Vector3(1,3,6);
    for (const {id,anchor:[x,,z]} of REGIONS) {
      const goal={x,y:48,z};
      feet.copy(toLocal(f.region,goal));
      model.copy(feet);
      camera.copy(feet).add(boom);
      f.follow(feet,camera,model);
      expect(f.region).toBe(id);
      expect(toWorld(id,feet)).toEqual(goal);
      expect(camera.sub(feet)).toEqual(boom);
      expect(model).toEqual(feet);
      const edge=toLocal(id,{x:-802,z:902});
      f.clamp(edge);
      expect(toWorld(id,edge)).toEqual({x:-699.5,z:599.5});
    }
  }));

  it('walks the end of the old box and crosses a region divide using the real movement controller',()=>run((p,f)=>{
    const sound=new SoundSynth();sound.enabled=false;
    const player=new PlayerController(p.scene,new PerspectiveCamera(),p,new EnergyCircuit(),sound);
    const input={moveX:0,moveZ:-1,mouseDX:0,mouseDY:0,selectSlot:null} as InputSnapshot;
    // Both stretches lie along the Frostlake -> Outpost road.
    for (const t of [.23,.485]) {
      const x=-420+t*300,z=-140-t*120;
      player.position.copy(toLocal('frostlake',{x,y:worldHeight(x,z),z}));
      f.enter('frostlake',player.position);
      player.yaw=Math.atan2(-300,120);
      player.velocity.set(0,0,0);
      for(let i=0;i<120;i++){
        player.update(1/60,input,false);
        f.follow(player.position,player.camera.position,player.group.position);
      }
      const after=toWorld(f.region,player.position);
      expect(after.x).toBeGreaterThan(x+9);
      expect(after.y).toBeCloseTo(worldHeight(after.x,after.z),3);
    }
    expect(f.region).toBe('outpost07');
  },true),30000);

  it('separates both real ramps, the short mine ledger, garden and service bench without ticking on entry',()=>run((p,f)=>{
    const c=new RecoveryController(p,{},null);
    c.mount();
    const snapshot=JSON.stringify(c.state);
    const site={x:53,z:-8};
    const point=new Vector3(53,1,-8);
    const bench={x:55.2,y:0,z:1.8};
    f.enter('outpost07',site);
    expect(p.raycast(point,down,9)?.point.y).toBeLessThan(-.2);
    expect(c.findInteractable(bench,true)?.kind).toBe('bench');
    const count=p.bodies.length;
    const sled=()=>p.bodies.filter(b=>b.state.label==='04 轨道配重');
    expect(sled()).toHaveLength(0);
    const ore=c.bridge.getOreBody(c.state.veins[0].veinId)!;
    expect(ore.body.isEnabled()).toBe(true);
    for (const id of ['quarry04','maplevale','whitecove'] as const) {
      f.enter(id,site);
      expect(c.findInteractable(bench,true)).toBeNull();
      expect(ore.body.isEnabled()).toBe(false);
      expect(sled()).toHaveLength(id==='quarry04'?1:0);
      const floor=p.raycast(point,down,9)?.point.y;
      if (id==='quarry04') expect(floor).toBeLessThan(-.2);
      if (id==='whitecove') expect(floor).toBeCloseTo(0);
    }
    f.enter('outpost07',site);
    expect(p.bodies.length).toBe(count);
    expect(JSON.stringify(c.state)).toBe(snapshot);
    const tick=c.state.header.tick;
    c.update(.055,.055,true,true);
    f.enter('singularity',zero);
    c.update(.045,.045,true,true);
    expect(c.state.header.tick).toBe(tick+1);
  },true),30000);
});
