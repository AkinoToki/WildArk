import {Group,Scene,Vector3 as V} from 'three';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {PhysicsWorld} from '../src/physics/PhysicsWorld';
import {Traversal} from '../src/player/Traversal';
import {newHomestead, place, stations, useStation, validateHomestead} from '../src/recovery/sim/homestead';
import {silt} from '../src/recovery/sim/lakeChannel';
import {HomesteadScene} from '../src/recovery/world/HomesteadScene';
import {RecoveryController} from '../src/recovery/world/RecoveryController';
import {shoreMouth, vacant} from '../src/recovery/world/ShoreChannel';
import {SandboxArena} from '../src/sandbox/SandboxArena';
import {createProceduralMaterials} from '../src/visuals/ProceduralMaterials';
import type {StorageBackend} from '../src/recovery/storage/store';

const noop=()=>{};
let physics:PhysicsWorld, ctrl:RecoveryController, backend:StorageBackend;
const north=new V(0,0,-1);
const frost={phase:'cryo',tier:'t0',thermalDelta:-35,kineticImpulse:5,baseDamage:16} as const;
const tap={phase:'kinetic',tier:'t0',thermalDelta:0,kineticImpulse:15,baseDamage:18} as const;
const foundation=()=>physics.addStaticBox(new V(0,-1,0),new V(30,1,30),new Group(),'坝基');
beforeEach(async()=>{
  const map=new Map<string,string>();
  backend={getItem:k=>map.get(k)??null,setItem:(k,v)=>{map.set(k,v);},removeItem:k=>{map.delete(k);}};
  physics=new PhysicsWorld(new Scene(),{
    onReactionLog:noop,onSpRefill:noop,onFloatingNumber:noop,onSound:noop,
    onBrittleFracture:(body,stimulus,at)=>ctrl.bridge.onBrittleFracture(body,stimulus,at),
  });
  await physics.init();
  foundation();
  ctrl=new RecoveryController(physics,{},backend);
  ctrl.mount();
});
afterEach(()=>{physics.world.free();vi.unstubAllGlobals();});

function crack() {
  const gate=ctrl.channel.gate!;
  physics.applyStimulusToBody(gate,tap,north);
  expect(gate.state.destroyed).toBe(false);
  physics.applyStimulusToBody(gate,frost,north);
  expect(gate.state.temperature).toBeLessThanOrEqual(-30);
  physics.applyStimulusToBody(gate,tap,north);
  expect(gate.fractured).toBe(true);
}
function restart() {
  physics.clearDynamicWorld();
  foundation();
  ctrl=new RecoveryController(physics,{},backend);
  ctrl.mount();
}

describe('寒湖支渠 / physical fracture and snapshot boundaries',()=>{
  it('only drains the live gate event once and remounts the right collision on load, import, reset and trial',()=>{
    const gate=ctrl.channel.gate!;
    const legacy=ctrl.exportSaveJson();
    const base=physics.world.colliders.len();
    crack();
    ctrl.update(0,0,false);
    expect(ctrl.state.homestead?.channelCleared).toBeFalsy();
    ctrl.update(.016,.016,true);
    expect(ctrl.state.homestead?.channelCleared).toBe(true);
    expect(ctrl.state.pendingDrops).toHaveLength(0);
    const rev=ctrl.state.header.revision;
    ctrl.bridge.onBrittleFracture(gate,tap,north);
    ctrl.update(.016,.016,true);
    expect(ctrl.state.header.revision).toBe(rev);
    const opened=ctrl.exportSaveJson();
    expect(validateHomestead(ctrl.state)).toBe(true);
    restart();
    expect(ctrl.channel.gate).toBeUndefined();
    expect(physics.world.colliders.len()).toBe(base-1);
    expect(ctrl.toggleTrial()).toBe(true);
    expect(ctrl.channel.gate).toBeDefined();
    expect(ctrl.toggleTrial()).toBe(true);
    expect(ctrl.channel.gate).toBeUndefined();
    physics.clearDynamicWorld(); foundation(); ctrl.mount(true);
    expect(ctrl.channel.gate).toBeUndefined();
    for(let i=0;i<3;i++){
      expect(ctrl.importSaveJson(legacy).ok).toBe(true);
      expect(ctrl.channel.gate).toBeDefined();
      expect(physics.world.colliders.len()).toBe(base);
      expect(ctrl.importSaveJson(opened).ok).toBe(true);
      expect(ctrl.channel.gate).toBeUndefined();
      expect(physics.world.colliders.len()).toBe(base-1);
    }
  });
  it('ignores disappearance, stale events, a destroyed weight and other brittle bodies',()=>{
    const body=ctrl.channel.gate!;
    physics.destroyBody(body,true);
    ctrl.bridge.onBrittleFracture(body,tap,north);
    ctrl.update(.1,.1,true);
    expect(ctrl.state.homestead?.channelCleared).toBeFalsy();
    const original=ctrl.exportSaveJson();
    expect(ctrl.importSaveJson(original).ok).toBe(true);
    const other=physics.addStaticBox(new V(3,1,0),new V(1,1,1),new Group(),'stone',['BrittleRock']);
    physics.applyStimulusToBody(other,{...tap,kineticImpulse:24},north);
    expect(other.fractured).toBe(true);
    ctrl.update(.01,.01,true);
    expect(ctrl.state.homestead?.channelCleared).toBeFalsy();
    crack();
    expect(ctrl.importSaveJson(original).ok).toBe(true);
    ctrl.update(.01,.01,true);
    expect(ctrl.state.homestead?.channelCleared).toBeFalsy();
    physics.destroyBody(ctrl.channel.weight!,true);
    crack();
    ctrl.update(.01,.01,true);
    expect(ctrl.state.homestead?.channelCleared).toBe(true);
  });
  it('can practice the break in a sample yard without writing the parked ledger',()=>{
    ctrl.saveNow();
    expect(ctrl.toggleTrial()).toBe(true);
    crack();
    ctrl.update(.11,.11,true);
    expect(ctrl.state.homestead?.channelCleared).toBe(true);
    expect(ctrl.toggleTrial()).toBe(true);
    expect(ctrl.state.homestead?.channelCleared).toBeFalsy();
    expect(ctrl.channel.gate).toBeDefined();
    restart();
    expect(ctrl.channel.gate).toBeDefined();
  });
  it.each([30,60])('transfers stored momentum through solver contacts at %i Hz',hz=>{
    const weight=ctrl.channel.weight!;
    physics.applyStimulusToBody(weight,{...tap,tier:'t2',kineticImpulse:0},north);
    for(let i=0;i<4;i++)physics.applyStimulusToBody(weight,tap,north);
    expect(weight.stasisStoredPower).toBe(48);
    expect(weight.state.isStasis).toBe(true);
    const gate=ctrl.channel.gate!;
    for(let i=0;i<6*hz && !gate.state.destroyed;i++)physics.step(1/hz);
    expect(weight.state.isStasis).toBe(false);
    expect(gate.fractured).toBe(true);
    ctrl.update(1/hz,1/hz,true);
    expect(ctrl.state.homestead?.channelCleared).toBe(true);
  });
  it('moves the gate around old buildings, leaves old terrain legal and does not drop a new rock in a plot',()=>{
    const h=ctrl.state.homestead=newHomestead();
    const old={x:-6,z:10.75,y:0,turn:0};
    expect(place(h,'shelter',old,{...old,x:-2})).toBe('');
    const plot={...old,z:14.5};
    expect(place(h,'plot',plot,{...plot,x:-3})).toBe('');
    expect(vacant(h,shoreMouth,1,.72)).toBe(false);
    expect(validateHomestead(ctrl.state)).toBe(true);
    const raw=ctrl.exportSaveJson();
    expect(ctrl.importSaveJson(raw).ok).toBe(true);
    expect(ctrl.state.homestead?.pieces).toEqual(h.pieces);
    expect(ctrl.channel.site).not.toEqual(shoreMouth);
    expect(vacant(h,ctrl.channel.site,1.04,.72)).toBe(true);
    const b=ctrl.channel.weight;
    if (b) expect(vacant(h,physics.getBodyPos(b),.73,.73)).toBe(true);
  });
});

it('keeps a walking lane, flat build sites and safe working time on actual terrain, preserving live fire at Z-05',()=>{
  const gradient=()=>({addColorStop:noop});
  const ctx=new Proxy({createLinearGradient:gradient,createRadialGradient:gradient,
    getImageData:()=>({data:new Uint8Array(0)})},{get:(o,k)=>Reflect.get(o,k)??noop});
  vi.stubGlobal('Path2D',class {});
  vi.stubGlobal('document',{createElement:()=>({getContext:()=>ctx})});
  const arena=new SandboxArena(physics.scene,physics,createProceduralMaterials());
  arena.rebuild();ctrl.mount(true);
  const h=newHomestead(), field=new HomesteadScene(physics);
  field.sync(h);
  physics.world.updateSceneQueries();
  const feet=new V(-3.8,0,21);
  const walk=new Traversal(physics);
  for(let i=0;i<144;i++) walk.move(feet,new V(0,-1,-6),1/60,false);
  expect(feet.z).toBeCloseTo(6.6,1);
  for(let i=0;i<33;i++) walk.move(feet,new V(-6,-1,0),1/60,false);
  expect(feet.x).toBeCloseTo(-7.1,1);
  useStation(h,0,feet);
  useStation(h,0,feet);
  expect(h.stops[0].restored).toBe(true);
  const farmer=new V(silt.x,0,silt.z+2.5);
  for (const [kind,x,z] of [['plot',silt.x,silt.z],['flowers',silt.x+2.25,silt.z]] as const) {
    const {at,reason}=field.probe(h,farmer,kind,x,z,0);
    expect(reason).toBe('');
    expect(place(h,kind,at,farmer)).toBe('');
    field.sync(h);
  }
  expect(field.probe(h,new V(-3,0,10),'plot',-6,10.75,0).reason).not.toBe('');
  for (const pos of [farmer, new V(-6,0,17.1), new V(-10.75,0,21), new V(0,0,22)])
    for(let i=0;i<200;i++) arena.update(1/30,pos,noop,noop);
  expect(physics.enemyProjectiles).toHaveLength(0);
  for(let i=0;i<100;i++) arena.update(1/30,new V(-17,0,27),noop,noop);
  expect(physics.enemyProjectiles.length).toBeGreaterThan(0);
});
