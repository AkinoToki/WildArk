import { afterEach,beforeEach,expect,it } from 'vitest';
import { Group,PerspectiveCamera,Scene,Vector3 as V } from 'three';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { EnergyCircuit } from '../src/arts/EnergyCircuit';
import { PlayerController } from '../src/player/PlayerController';
import { SoundSynth } from '../src/core/SoundSynth';
import { ArtsCaster } from '../src/player/ArtsCaster';
import type { InputSnapshot } from '../src/core/InputManager';
import { RecoveryController } from '../src/recovery/world/RecoveryController';
import { canResetMine,mineCount,minePowered,resetMinePower } from '../src/recovery/sim/mineCircuit';
import { verifyConservation } from '../src/recovery/sim/engine';
import { validateSnapshot } from '../src/recovery/storage/store';
import { mineRoute,type MineTarget } from '../src/recovery/world/MineRoute';

const noop=()=>{},dt=1/60;
let w:PhysicsWorld,p:PlayerController,r:RecoveryController;
beforeEach(async()=>{
  w=new PhysicsWorld(new Scene(),{onFloatingNumber:noop,onSound:noop,onSpRefill:noop,onReactionLog:noop});
  await w.init();
  w.addStaticBox(new V(125,-.5,0),new V(69,.5,50),new Group(),'地基');
  r=new RecoveryController(w,{},null);r.mount();
  const sound=new SoundSynth();sound.enabled=false;
  p=new PlayerController(w.scene,new PerspectiveCamera(),w,new EnergyCircuit(),sound);
  w.world.updateSceneQueries();
});
afterEach(()=>{r.bridge.dispose();w.world.free();});
function step(n=1,active=true,physics=true){
  for(let i=0;i<n;i++){if(physics)w.step(dt); r.update(dt,dt,active,physics);}
}
function walk(x:number,z:number,y?:number) {
  for(let i=0;i<460;i++){
    const dx=x-p.position.x,dz=z-p.position.z;
    if(Math.hypot(dx,dz)<.2){
      if(y!==undefined)expect(p.position.y,'at '+x+' '+z).toBeCloseTo(y,1);return;
    }
    p.yaw=Math.atan2(-dx,-dz);
    p.update(dt,{moveX:0,moveZ:-1,mouseDX:0,mouseDY:0,selectSlot:null} as InputSnapshot,false);
    w.step(dt);
  }
  throw Error('Blocked en route to '+[x,z]+' at '+p.position.toArray());
}
const perimeter=[
  [82,-14,-12],[80.5,-18,-12],[80.5,-30,-12],[82.5,-31,-12],[94.3,-31,-12],
  [94.3,-38,-12],[103,-38,-12],[137,-38,-12],[155,-37,-12],[155,-12,-20],
  [160.7,-12,-20],[155,-12,-20],[155,10.9,-27],[137,10.9,-27],[121,12.35,-27],
  [103,12.35,-22],[94.25,12.35,-22],[94.25,8.32,-22],[81.5,8.32,-22],[81.5,-14,-12]
];
it.each([1,-1])('traverses the entire outer loop without solving or jumping (%i)',dir=>{
  p.position.set(82,-12,-14);
  for(const [x,z,y] of dir===1?perimeter:[...perimeter].reverse())walk(x,z,y);
  expect(mineCount(r.state)).toBe(0);
  expect(minePowered(r.state)).toBe(false);
},15000);
it('climbs and descends the C–E incline and both deployed spans of H',()=>{
  p.position.set(137,-12,-36);
  walk(137,11,-27);walk(137,-38,-12);
  walk(103,-38,-12);
  for(const z of [-16,-2])expect(w.raycast(new V(103,-20,z),new V(0,-1,0),3)).toBeFalsy();
  Object.assign(r.state,{sample04:true,drain04:true});
  r.bridge.mount(r.state);
  for(const z of [-16,-2])expect(w.raycast(new V(103,-20,z),new V(0,-1,0),3)?.distance).toBeCloseTo(2);
  walk(103,-9,-22);walk(103,12,-22);walk(103,-9,-22);walk(103,-38,-12);
},15000);

const controls=()=>r.bridge.deep!.annex.circuit;
it('walks the lines drawn on the survey with the real capsule and deployed decks',()=>{
  const follow=(target:MineTarget)=>{
    const route=mineRoute(r.state,controls().open,p.position,target)!;
    expect(route.target).toBe(target);
    for(const v of route.path)walk(v.x,v.z,v.y);
    expect(mineRoute(r.state,controls().open,p.position,target)?.arrived).toBe(true);
  };
  p.position.set(94.42,-12,-11.43);
  follow('A');follow('C');follow('E');follow('W');follow('E');
  Object.assign(r.state,{sample04:true,drain04:true});
  r.bridge.mount(r.state);
  follow('H');
  use(103,-22,-9,'restore');follow('D');follow('C');follow('W');
},25000);
function shoot(phase:'thermal'|'bio'|'cryo',x:number,drum:boolean,heavy=false){
  const y=drum?-10.18:-25.34;
  p.position.set(x,drum?-12:-27,drum?-35:10);
  p.setPhase(phase);p.chargeRatio=heavy?1:0;
  p.camera.position.set(x,y+.28,drum?-32.2:7);
  p.camera.lookAt(new V(x,y,drum?-40.25:15.69));
  w.world.updateSceneQueries();
  new ArtsCaster(p).update(dt,{aimHeld:true,lmbReleased:true} as InputSnapshot);
}
function use(x:number,y:number,z:number,id:string) {
  const target=r.findInteractable({x,y,z},true);
  expect(target?.id).toBe(id);expect(r.performInteract(target)).toBe(true);
}
it('requires both shafts to lose momentum together; heat breaks the hold and time alone will not solve it',()=>{
  const c=controls();
  use(146,-12,-35,'brake');
  shoot('bio',141,true);step(136);
  expect(c.drums[0].isJammed).toBe(true);
  expect(c.rpm[0]).toBe(0);expect(c.hold).toBe(0);
  shoot('cryo',151,true);step(74);
  expect(c.hold).toBeGreaterThan(.3);expect(r.state.brake04).toBeFalsy();
  shoot('thermal',141,true);step(5);
  expect(c.hold).toBe(0);expect(c.rpm[0]).toBeGreaterThan(0);
  shoot('bio',141,true,true);step(30);
  const held=c.hold;step(80,false);step(120,true,false);
  expect(c.hold).toBe(held);expect(r.state.brake04).toBeFalsy();
  step(101);expect(r.state.brake04).toBe(true);expect(c.open).toBe(false);
  shoot('thermal',141,true);step(20);
  expect(c.rpm).toEqual([0,0]);expect(verifyConservation(r.state).ok).toBe(true);
});
it('refills an open inlet, accepts a bio plug, then latches only at the low float',()=>{
  const c=controls();
  use(146,-27,11,'pump');step(42);
  expect(c.percent).toBe(100);expect(c.thawed).toBe(false);
  shoot('thermal',151,false);step(101);
  expect(c.thawed).toBe(true);expect(c.percent).toBe(100);
  shoot('cryo',141,false);step(120);
  expect(c.percent).toBe(50);expect(r.state.drain04).toBeFalsy();
  shoot('thermal',141,false);step(120);
  expect(c.percent).toBeGreaterThan(50);expect(r.state.drain04).toBeFalsy();
  shoot('bio',141,false);step(190);
  expect(c.percent).toBe(0);expect(r.state.drain04).toBe(true);
  expect(c.open).toBe(false);
  shoot('thermal',141,false);step(8);expect(c.percent).toBe(0);
});
it('does not carry a half-drained pool, ice, jam timers or held time across a restore',()=>{
  const c=controls();
  shoot('thermal',151,false);shoot('cryo',141,false,true);shoot('bio',141,true);step(70);
  expect(c.percent).toBeLessThan(100);
  const imported=r.store.importJson(r.exportSaveJson()).snapshot!;
  r.bridge.mount(imported);
  expect(c.percent).toBe(100);expect(c.drums[0].isJammed).toBe(false);
  expect(c.thawed).toBe(false);expect(c.plugged).toBe(false);
  expect(c.bridge).toBe(0);expect(mineCount(imported)).toBe(0);
});
it('rejects early arrival at H, mere F presses, an unpowered lift and invalid save flags',()=>{
  for(const [x,y,z,id] of [[146,-12,-37,'brake'],[146,-27,11,'pump'],[103,-22,-9,'restore'],[160,-20,-12,'lift']] as const)
    use(x,y,z,id);
  step(33);expect(r.ridingLift).toBe(false);expect(minePowered(r.state)).toBe(false);
  expect(r.findInteractable(new V(103,-22,-9),false)).toBeNull();
  expect(r.findInteractable(new V(103,-12,-9),true)).toBeNull();
  for(const k of ['brake04','drain04','power04'])
    expect(validateSnapshot({...r.state,[k]:'ok'}).valid).toBe(false);
  expect(validateSnapshot({...r.state,power04:true,sample04:true}).valid).toBe(false);
  expect(validateSnapshot({...r.state,sample04:true}).valid).toBe(true);
});
it.each([0,1,2,3,4,5,6,7])('checks every combination of station receipts (%i)',mask=>{
  const s=r.state;
  s.sample04=!!(mask&1);s.brake04=!!(mask&2);s.drain04=!!(mask&4);
  const allowed=[3,5,6,7].includes(mask);
  expect(canResetMine(s)).toBe(allowed);
  const version=s.header.revision;
  expect(resetMinePower(s)).toBe(allowed);expect(resetMinePower(s)).toBe(false);
  expect(s.header.revision).toBe(version+Number(allowed));
  expect(minePowered(s)).toBe(allowed);expect(validateSnapshot(s).valid).toBe(true);
});
it('solves C + E without A, extends both spans, powers the lift manually and restores them',()=>{
  const c=controls();
  shoot('cryo',141,true);shoot('bio',151,true);step(150);
  shoot('cryo',141,false);shoot('thermal',151,false);step(247);
  expect(c.bridge).toBeGreaterThan(0);expect(c.open).toBe(false);expect(mineCount(r.state)).toBe(2);
  expect(w.raycast(new V(103,-20,-16),new V(0,-1,0),3)).toBeFalsy();
  step(109);expect(c.open).toBe(true);
  expect(w.raycast(new V(103,-20,-16),new V(0,-1,0),3)?.distance).toBeCloseTo(2);
  use(160,-20,-12,'lift');expect(r.ridingLift).toBe(false);
  use(103,-22,-9,'restore');expect(r.state.power04).toBe(true);
  const saved=r.store.importJson(r.exportSaveJson()).snapshot!;
  expect(minePowered(saved)).toBe(true);expect(saved.sample04).toBeFalsy();
  r.bridge.mount(saved);expect(c.open).toBe(true);expect(c.percent).toBe(0);
  use(160,-20,-12,'lift');expect(r.ridingLift).toBe(true);
  const rises:number[]=[];
  while(r.ridingLift&&rises.length<300)rises.push(r.advanceLift(dt)!.rise);
  expect(rises[100]).toBeGreaterThan(4);expect(rises.at(-1)).toBeCloseTo(11.68);
  expect(r.ridingLift).toBe(false);expect(verifyConservation(r.state).ok).toBe(true);
  expect(w.raycast(new V(160,-17,-12),new V(0,-1,0),4)?.distance).toBeCloseTo(3);
});

it('keeps stop bars solid until deployment and restores them on a legacy import',()=>{
  const c=controls();
  const check=(locked:boolean)=>{
    w.world.updateSceneQueries();
    const north=w.raycast(new V(103,-11.48,-38),new V(0,0,1),2.45);
    const south=w.raycast(new V(103,-21.48,2.7),new V(0,0,-1),2.45);
    for(const hit of [north,south])expect(hit?.body?.state.label==='检修桥止步栏').toBe(locked);
  };
  const legacy=r.exportSaveJson();
  check(true);
  r.state.sample04=r.state.brake04=true;
  step(66);expect(c.bridge).toBeGreaterThan(0);
  expect(r.findInteractable(new V(103,-12,-38),true)?.detail).toContain('展开中');
  use(103,-22,-9,'restore');expect(minePowered(r.state)).toBe(false);
  check(true);step(51);check(false);
  const old=r.store.importJson(legacy).snapshot!;
  r.bridge.mount(old);
  check(true);expect(c.bridge).toBe(0);
});
it('allows the third receipt after reset, with no second power event or material payout',()=>{
  r.state.sample04=r.state.brake04=true;
  r.bridge.mount(r.state);
  use(103,-22,-9,'restore');expect(minePowered(r.state)).toBe(true);
  const inventory=JSON.stringify(r.state.bag);
  shoot('thermal',151,false);shoot('cryo',141,false);step(251);
  expect(mineCount(r.state)).toBe(3);
  const revision=r.state.header.revision;
  use(103,-22,-9,'restore');
  expect(r.state.header.revision).toBe(revision);
  expect(JSON.stringify(r.state.bag)).toBe(inventory);
  expect(r.store.importJson(r.exportSaveJson()).snapshot?.drain04).toBe(true);
});
