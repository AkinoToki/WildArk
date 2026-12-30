import { describe, expect, it, vi } from 'vitest';
import { Scene, Vector3, Mesh, ShaderMaterial } from 'three';
import { FrameWorkBudget } from '../src/core/FrameWorkBudget';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { Traversal } from '../src/player/Traversal';
import { ensureGrid } from '../src/power/PowerGridSim';
import { createRecoveryWorld } from '../src/recovery/sim/engine';
import { windowTexture } from '../src/visuals/ProceduralMaterials';
import { VillageBuilder, VILLAGE_DOORS, VILLAGE_PLOTS, inVillage, suppliedAt } from '../src/world/VillageBuilder';
import { VILLAGE_HOUSES, villageIds, villagePaths, type House } from '../src/world/VillagePlan';
import { inShaft, sampleWorldBiome } from '../src/world/WorldTerrain';

const origin={x:0,z:0};
async function fixture(budget?:FrameWorkBudget) {
  const physics=new PhysicsWorld(new Scene(),{
    onFloatingNumber:vi.fn(),onReactionLog:vi.fn(),onSound:vi.fn(),onImpact:vi.fn(),onSpRefill:vi.fn(),
  });
  await physics.init();
  physics.addStaticBox(new Vector3(0,-.5,0),new Vector3(710,.5,610),null,'地面');
  const builder=new VillageBuilder(physics,budget);
  const walk=new Traversal(physics);
  return {physics,builder,walk,dispose:()=>{builder.dispose();physics.world.free();}};
}

function separate(a:House,b:House) {
  // SAT the full roof extents, allowing arbitrary building rotations.
  const radius=(h:House,x:number,z:number)=>h.over*Math.abs(x*h.c-z*h.s)+(h.edge+.74)*Math.abs(x*h.s+z*h.c);
  return [[a.c,-a.s],[a.s,a.c],[b.c,-b.s],[b.s,b.c]].some(([x,z])=>
    Math.abs(x*(b.x-a.x)+z*(b.z-a.z))>radius(a,x,z)+radius(b,x,z));
}

describe('M3 surveyed villages',()=>{
  it('places distinct, dry, non-overlapping roofs on all four sites and three tiers',()=>{
    expect(villageIds.map(id=>VILLAGE_PLOTS.filter(p=>p.regionId===id).length)).toEqual([7,6,5,20]);
    expect(new Set(VILLAGE_PLOTS.map(p=>p.id)).size).toBe(VILLAGE_PLOTS.length);
    expect(new Set(VILLAGE_PLOTS.filter(p=>p.regionId==='whitecove').map(p=>p.pos[1])).size).toBe(3);
    expect(new Set(VILLAGE_DOORS.map(d=>d.regionId)).size).toBe(4);
    expect(VILLAGE_DOORS).toHaveLength(6);
    for(const [i,h] of VILLAGE_HOUSES.entries()){
      expect(inVillage(h.x,h.z)).toBe(true);
      for(const u of [-h.over,h.over])for(const v of [-h.edge,h.edge]){
        const {x,z}=h.point(u,v);
        expect(inShaft(x,z),h.p.id).toBe(false);
        expect(sampleWorldBiome(x,z).waterY,h.p.id).toBeNull();
      }
      for(const other of VILLAGE_HOUSES.slice(i+1))expect(separate(h,other),h.p.id+' / '+other.p.id).toBe(true);
    }
  });
  it('keeps dry footpaths clear for village entrances, terraces and the farm crossing',()=>{
    for(const [x1,x2,z1,z2] of Object.values(villagePaths).flat()) {
      for(const x of [x1,x2])for(const z of [z1,z2]) {
        expect(inVillage(x,z)).toBe(true);
        const site=sampleWorldBiome(x,z);
        expect(site.waterY).toBeNull();
        expect(site.height, String([x,z])).toBeLessThan(.028);
        expect(inShaft(x,z)).toBe(false);
      }
    }
    expect(inVillage(174.6,-330.34)).toBe(true);
    expect(inVillage(324,286)).toBe(true);
    expect(inVillage(161,-314)).toBe(false);
  });
  it.each([24,60])('walks into each open door, exits and climbs both quays at %i Hz',async hz=>{
    const {builder,walk,dispose}=await fixture();
    const feet=new Vector3(),velocity=new Vector3();
    const move=(x:number,z:number,seconds:number)=>{
      for(let i=0;i<seconds*hz;i++)walk.move(feet,velocity.set(x,-1,z),1/hz,false);
    };
    try {
      for(const {id,door,yaw} of VILLAGE_DOORS){
        const s=Math.sin(yaw),c=Math.cos(yaw);
        builder.update(door,origin,1,1);
        feet.set(door.x+3*s,0,door.z+3*c);
        move(-5*s,-5*c,1);
        expect(feet.y,id).toBeCloseTo(door.y,2);
        expect((feet.x-door.x)*s+(feet.z-door.z)*c,id).toBeCloseTo(-2,2);
        expect(walk.canStand(feet),id).toBe(true);
        move(5*s,5*c,1);
        expect(feet.y,id).toBeCloseTo(0,2);
        expect((feet.x-door.x)*s+(feet.z-door.z)*c,id).toBeCloseTo(3,2);
      }
      feet.set(324,0,310);
      builder.update(feet,origin,1,1);
      move(0,5.85,4);
      expect(feet.z).toBeCloseTo(333.4,1);
      expect(feet.y).toBeCloseTo(5.24,2);
      move(0,-5.85,4);
      expect(feet.z).toBeCloseTo(310,1);
      expect(feet.y).toBeCloseTo(0,2);
    } finally { dispose(); }
  });
  it('maintains the same fixed solids through rebasing, evicts them for mid LOD and releases them on disposal',async()=>{
    const {physics,builder,walk,dispose}=await fixture();
    const bay={x:324,z:275};
    const state=()=>builder.stats().find(d=>d.regionId==='whitecove')!;
    const vertices=()=>(builder.root.getObjectByName('whitecove · village shells') as Mesh).geometry.attributes.position.count;
    try {
      builder.update(bay,origin,1,0);
      const count=physics.bodyByHandle.size;
      expect(state().level).toBe('near');
      expect(state().calls).toBeLessThanOrEqual(4);
      const near=vertices();
      const wall=new Vector3(281,0,304.25);
      expect(walk.canStand(wall)).toBe(false);
      builder.update(bay,bay,1,0);
      expect(physics.bodyByHandle.size).toBe(count);
      expect(walk.canStand(wall)).toBe(true);
      wall.sub(new Vector3(bay.x,0,bay.z));
      expect(walk.canStand(wall)).toBe(false);
      builder.update({x:324,z:-80},bay,1,0);
      expect(state().level).toBe('mid');
      expect(vertices()).toBeLessThan(near*.55);
      expect(walk.canStand(wall)).toBe(true);
      builder.update({x:-680,z:-400},origin,1,0);
      expect(state().level).toBe('far');
      builder.dispose();
      expect(physics.bodyByHandle.size).toBe(1);
      expect(builder.root.parent).toBeNull();
    } finally { dispose(); }
  });
  it('retains identical pane and room assignments at both LODs in all four villages',async()=>{
    const {builder,dispose}=await fixture();
    try {
      for(const id of villageIds) {
        const h=VILLAGE_HOUSES.find(h=>h.p.regionId===id)!;
        const state=()=>builder.stats().find(d=>d.regionId===id)!;
        const glass=()=>builder.root.getObjectByName('Village · '+id)!
          .getObjectByName('Terrace mullions · room glass') as Mesh;
        builder.update(h,origin,1,0);
        expect(state()).toMatchObject({level:'near',calls:4});
        const rooms=glass().geometry.attributes.aRoom.array;
        const xyz=glass().geometry.attributes.position.array;
        builder.update({x:h.x,z:h.z+Math.sign(-h.z)*410},origin,1,0);
        expect(state()).toMatchObject({level:'mid',calls:3});
        expect(glass().geometry.attributes.aRoom.array).toEqual(rooms);
        expect(glass().geometry.attributes.position.array).toEqual(xyz);
      }
    } finally { dispose(); }
  });
  it('yields across frames without exposing partially assembled geometry',async()=>{
    let t=0;
    const budget=new FrameWorkBudget(2,1,()=>++t);
    const {builder,dispose}=await fixture(budget);
    try {
      const update=()=>{budget.beginFrame();builder.update({x:324,z:232},origin,1/60,1);};
      update();
      expect(builder.root.children).toHaveLength(0);
      for(let i=0;i<15;i++)update();
      expect(builder.root.getObjectByName('whitecove · village shells')).toBeDefined();
      for(const d of builder.stats())expect(d.calls).toBeLessThanOrEqual(4);
    } finally { dispose(); }
  });
  it('supplies warm rooms from the real station grid and dims them smoothly on overload',async()=>{
    const grid=ensureGrid(createRecoveryWorld());
    const {builder,dispose}=await fixture();
    const yard={x:-120,z:-260};
    const state=()=>builder.stats().find(d=>d.regionId==='outpost07')!;
    try {
      expect(suppliedAt(-109,-298,grid)).toBe(true);
      expect(suppliedAt(161,-346,grid)).toBe(false);
      builder.update(yard,origin,1,1,grid);
      const glass=builder.root.getObjectByName('Terrace mullions · room glass') as Mesh;
      const uniforms=(glass.material as ShaderMaterial).uniforms;
      expect(state().lights).toBeGreaterThan(0);
      expect(uniforms.uDusk.value).toBe(0);
      grid.overloaded=true;
      builder.update(yard,origin,.03,0,grid,1);
      expect(uniforms.uDusk.value).toBe(1);
      expect(uniforms.uWetness.value).toBe(1);
      expect(state().lights).toBeGreaterThan(0);
      builder.update(yard,origin,1,0,grid);
      expect(state().lights).toBe(0);
    } finally { dispose(); }
  });
  it('encodes sixteen deterministic shutter, lamp and curtain textures in one atlas',()=>{
    const a=windowTexture(),b=windowTexture();
    const bytes=new Uint8Array(a.image.data.buffer),other=new Uint8Array(b.image.data.buffer);
    expect(a.isDataTexture).toBe(true);
    expect(new Set(bytes.filter((_,i)=>i%4===3)).size).toBe(16);
    expect(new Set(bytes.filter((_,i)=>i%4===0)).size).toBeGreaterThan(32);
    expect(bytes.every((v,i)=>v===other[i])).toBe(true);
    a.dispose();b.dispose();
  });
});
