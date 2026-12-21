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
