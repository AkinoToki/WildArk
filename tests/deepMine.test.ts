import { afterEach,beforeEach,expect,it } from 'vitest';
import { Group,PerspectiveCamera,Scene,Vector3 as V } from 'three';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { EnergyCircuit } from '../src/arts/EnergyCircuit';
import { PlayerController } from '../src/player/PlayerController';
import { Traversal } from '../src/player/Traversal';
import { SoundSynth } from '../src/core/SoundSynth';
import { ArtsCaster } from '../src/player/ArtsCaster';
import type { InputSnapshot } from '../src/core/InputManager';
import { FractureBridge } from '../src/recovery/world/FractureBridge';
import { createRecoveryWorld } from '../src/recovery/sim/engine';
import { CastPreview } from '../src/visuals/CastPreview';

const noop=()=>{}, dt=1/60;
let w:PhysicsWorld,p:PlayerController,bridge:FractureBridge,state:ReturnType<typeof createRecoveryWorld>;
beforeEach(async()=>{
  w=new PhysicsWorld(new Scene(),{onFloatingNumber:noop,onSound:noop,onSpRefill:noop,onReactionLog:noop});
  await w.init();
  w.addStaticBox(new V(125,-.5,0),new V(69,.5,50),new Group(),'地基');
  bridge=new FractureBridge(w);
  state=createRecoveryWorld({seed:202607});
  bridge.mount(state);
  const sound=new SoundSynth(); sound.enabled=false;
  p=new PlayerController(w.scene,new PerspectiveCamera(),w,new EnergyCircuit(),sound);
  p.position.set(53,-7.2,-29);
});
afterEach(()=>w.world.free());
function cast(phase:'cryo'|'bio',from:V,to:V) {
  w.world.updateSceneQueries();
  p.setPhase(phase);p.chargeRatio=1;p.camera.position.copy(from);p.camera.lookAt(to);
  const preview=new CastPreview(w.scene,w);
  preview.update(p,p.camera,true,dt);
  new ArtsCaster(p).update(dt,{aimHeld:true,lmbReleased:true} as InputSnapshot);
  return preview;
}
it('places charged ice on the mine floor, supports a rider and accepts impulses',()=>{
  const preview=cast('cryo',new V(53,-5,-29),new V(53,-7.2,-33));
  expect(preview.label).toBe('造冰');
  const ice=w.bodies.find(b=>b.isIceConstruct)!;
  expect(w.getBodyPos(ice).y).toBeCloseTo(-6.3,1);
  for(let i=0;i<90;i++) w.step(dt);
  expect(w.getBodyPos(ice).y).toBeCloseTo(-6.375,1);
  const feet=new V(53,-5.5,-33);
  expect(new Traversal(w).move(feet,new V(0,-2,0),dt,false)).toBe(true);
  expect(feet.y).toBeCloseTo(-5.55,1);
  ice.body.applyImpulse(new V(10,0,0),true);
  for(let i=0;i<30;i++)w.step(dt);
  expect(w.getBodyPos(ice).x).toBeGreaterThan(53.25);
});
it('anchors a vine between the actual rock floor and roof, permits climb and release',()=>{
  cast('bio',new V(53,-5,-34),new V(45,-5,-34));
  const l=w.ladders[0];
  expect(l.basePos.y).toBeCloseTo(-7.1,1);
  expect(l.basePos.y+l.height).toBeLessThan(-1.32);
  const t=new Traversal(w),feet=new V(46.36,-7.2,-34),velocity=new V();
  expect(t.grab(feet,new V(-1,0,0),p.group)).toBe(true);
  for(let i=0;i<14;i++)t.climb(feet,velocity,{moveX:0,moveZ:-1} as InputSnapshot,dt);
  expect(feet.y).toBeGreaterThan(-6);
  expect(t.climb(feet,velocity,{letGoPressed:true} as InputSnapshot,dt)).toBe('airborne');
});
it('allows shots only inside the underground play space and still expires them',()=>{
  for(const x of [52,5]) w.spawnEnemyProjectile(new V(x,-5,-34),new V(1,0,0));
  w.step(dt);
  expect(w.enemyProjectiles.map(x=>x.position.x)).toEqual([52+dt]);
  w.enemyProjectiles[0].life=dt/2;w.step(dt);expect(w.enemyProjectiles).toHaveLength(0);
});
it('keeps deep ground below the lake dry',()=>{
  expect(w.isInWater(new V(-26,-8,3))).toBe(false);
  expect(w.isInWater(new V(-26,.15,3))).toBe(true);
});
it('declines an obstructed cube without spending SP or evicting the last construct',()=>{
  w.addStaticBox(new V(53,-5.7,-33),new V(1.1,.1,1.1),new Group(),'矮檐');
  const prev=cast('cryo',new V(53,-6.1,-29),new V(53,-7.2,-33));
  expect(prev.blocked).toBe(true);
  expect(p.energy.getSp('cryo')).toBe(100);
  expect(w.bodies.some(b=>b.isIceConstruct)).toBe(false);
});

import { RecoveryStore,validateSnapshot } from '../src/recovery/storage/store';
import { verifyConservation } from '../src/recovery/sim/engine';
function advance(frames:number) {
  let events=0;
  for(let i=0;i<frames;i++){
    w.step(dt);
    if(bridge.deep!.scale.step(state,dt))events++;
  }
  return events;
}
function walk(x:number,z:number,limit=440) {
  for(let i=0;i<limit;i++){
    const dx=x-p.position.x,dz=z-p.position.z;
    if(Math.hypot(dx,dz)<.22)return;
    p.yaw=Math.atan2(-dx,-dz);
    p.update(dt,{moveX:0,moveZ:-1,mouseDX:0,mouseDY:0,selectSlot:null} as InputSnapshot,false);
    bridge.deep!.scale.push(p.position,p.velocity);
    advance(1);
  }
  throw Error('Blocked en route to '+[x,z]+' at '+p.position.toArray());
}
it.each([1,-1])('walks the full loop both ways and leaves without a key (%i)',direction=>{
  p.position.set(53.55,0,-2);
  const route=[[53.55,-2],[53.55,-27.5],[54.7,-34.88],[61.5,-35],[72,-35],[72,-14],[82,-14]];
  for(const [x,z] of route)walk(x,z);
  expect(p.position.y).toBeCloseTo(-12,1);
  const loop=[[80.5,-19],[80.5,-31],[94.17,-31],[94.25,-10],[94.25,8.1],[81.5,8.1],[81.5,-14]];
  for(const [x,z] of direction>0?loop:loop.reverse()){
    walk(x,z);
    if(z>6)expect(p.position.y).toBeCloseTo(-22,1);
  }
  expect(state.sample04).toBeFalsy();
  for(const [x,z] of route.reverse())walk(x,z);
  expect(p.position.y).toBeCloseTo(0,1);
},15000);
it('takes a stable pair of separately cast ice cubes, persists once and restores older saves',()=>{
  const store=new RecoveryStore(null),legacy=store.exportJson(state);
  const block=(x:number)=>cast('cryo',new V(x,-9,-31),new V(x,-12,-35));
  p.position.set(87.5,-12,-31);
  expect(block(86.85).label).toBe('造冰');
  for(let i=0;i<94;i++){
    p.update(dt,{moveX:0,moveZ:0,mouseDX:0,mouseDY:0,selectSlot:null} as InputSnapshot,false);
    expect(advance(1)).toBe(0);
  }
  expect(bridge.deep!.scale.load).toBeCloseTo(3,2);
  expect(block(89.15).label).toBe('造冰');
  expect(advance(36)).toBe(0);
  expect(advance(90)).toBe(1);
  expect(advance(90)).toBe(0);
  expect(verifyConservation(state).ok).toBe(true);
  const save=store.exportJson(state);
  expect(validateSnapshot({...state,sample04:'yes'}).valid).toBe(false);
  const old=store.importJson(legacy).snapshot!;
  bridge.mount(old);expect(bridge.deep!.scale.unlocked).toBe(false);
  state=store.importJson(save).snapshot!;
  bridge.mount(state);
  expect(bridge.deep!.scale.unlocked).toBe(true);
  expect(advance(80)).toBe(0);
});
it('pushes the actual rail weight and recovers a lost one without duplicates',()=>{
  const scale=bridge.deep!.scale;
  const sled=()=>w.bodies.filter(b=>b.state.label==='04 轨道配重');
  w.retireBody(sled()[0]);scale.recall();scale.recall();w.world.updateSceneQueries();
  expect(sled()).toHaveLength(1);
  p.position.set(79.99,-12,-35);
  walk(86.74,-35,490);
  expect(advance(118)).toBe(1);
  expect(state.sample04).toBe(true);
  expect(scale.load).toBeCloseTo(6,2);
});
it('rejects an airborne mass, combatants, sensors, transient or interrupted contact',()=>{
  const obj=w.addDynamicBox(new V(88,-9,-35),new V(.6,.6,.6),new Group(),'test',['MovableBody'],7,3);
  obj.body.setGravityScale(0,true);
  expect(advance(70)).toBe(0);
  obj.body.setGravityScale(1,true);
  advance(54);
  expect(bridge.deep!.scale.load).toBeCloseTo(7,3);
  obj.state.traits.add('CombatUnit');
  expect(advance(90)).toBe(0);
  obj.state.traits.delete('CombatUnit');
  obj.collider.setSensor(true);
  expect(advance(70)).toBe(0);
  expect(bridge.deep!.scale.held).toBe(0);
});
it('falls across deep decks without snapping to the surface and recovers at the balcony',()=>{
  const t=new Traversal(w),feet=new V(108,-12,-16),v=new V(0,-12,0);
  t.move(feet,v,dt,false);expect(feet.y).toBeLessThan(-12);
  for(let i=0;i<140;i++)if(t.move(feet,v,dt,false))break;
  expect(feet.toArray()).toEqual([82,-12,-14]);
});
it('returns to a previously walked dry deck, even at a step that reaches the sump floor',()=>{
  w.world.updateSceneQueries();
  const t=new Traversal(w),feet=new V(141,-27,10.5),v=new V();
  expect(t.move(feet,v,dt,false)).toBe(true);
  feet.set(143,-36.55,-9);v.set(0,-32,0);
  expect(t.move(feet,v,.05,false)).toBe(true);
  expect(t.rescued).toBe(true);
  expect(feet.distanceTo(new V(141,-27,10.5))).toBeLessThan(.01);
  expect(v.length()).toBe(0);
  expect(state.drain04).toBeFalsy();
  t.clearLandings();
  feet.set(143,-36.55,-9);v.set(0,-20,0);
  t.move(feet,v,dt,false);
  expect(feet.toArray()).toEqual([82,-12,-14]);
});
it('rejects the lift, narrow slopes and blocked return spots, using the previous clear landing',()=>{
  w.world.updateSceneQueries();
  const t=new Traversal(w),v=new V(),feet=new V();
  for(const point of [[144,-12,-35],[150,-12,-35],[155,-16,-24],[160.5,-20,-12]]) {
    feet.set(point[0],point[1],point[2]);t.move(feet,v,dt,false);
  }
  w.addDynamicBox(new V(150,-11.5,-35),new V(.55,.5,.55),new Group(),'临时配重',['MovableBody'],3,2);
  w.world.updateSceneQueries();
  feet.set(143,-36.58,-9);v.set(0,-6,0);t.move(feet,v,dt,false);
  expect(t.rescued).toBe(true);
  expect(feet.distanceTo(new V(144,-12,-35))).toBeLessThan(.01);
});
it('keeps batched architecture in query space and retires its colliders each time the mine is rebuilt',()=>{
  const find=()=>{
    w.world.updateSceneQueries();
    return w.raycast(new V(88,-9,-35),new V(0,-1,0),4)?.body;
  };
  const plate=find()!;
  expect(plate.state.label).toBe('04 号称重台');
  expect(w.bodies).toContain(plate);
  expect(plate.staticShell).toBe(true);
  expect(plate.mesh.parent).toBeNull();
  const total=w.bodyByHandle.size;
  bridge.mount(state,true);
  expect(find()).not.toBe(plate);
  expect(w.bodyByHandle.size).toBe(total);
  bridge.dispose();
  expect(find()).toBeUndefined();
});
it('does not charge for a short vine between a low roof and the floor',()=>{
  w.addStaticBox(new V(46.55,-5.5,-34),new V(.97,.1,.91),new Group(),'薄檐');
  const prev=cast('bio',new V(49,-6.3,-34),new V(45,-6.3,-34));
  expect(prev.blocked).toBe(true);
  expect(w.ladders).toHaveLength(0);
  expect(p.energy.getSp('bio')).toBe(100);
});
