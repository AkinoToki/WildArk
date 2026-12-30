import { it, expect } from 'vitest';
import * as T from 'three';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { MAPLE_TAPS } from '../src/recovery/sim/farmEstate';
import { GROVE } from '../src/world/GrovePlan';
import { PlateauGrove } from '../src/world/PlateauGrove';
import { ValleyWorks, MILL } from '../src/world/ValleyWorks';
import { MILL_BRIDGE as bridge } from '../src/world/MillBridge';
import { RESIDENTS, greeter, VillageResidents } from '../src/world/VillageResidents';
import { VILLAGE_DOORS, VILLAGE_HOUSES, onVillagePath } from '../src/world/VillagePlan';
import { Landmarks } from '../src/world/Landmarks';
import { sampleWorldBiome, sampleWorldHeight } from '../src/world/WorldTerrain';

it('keeps tap and tree surveys on dry ground outside walls and streets',()=>{
  expect(GROVE.filter(t=>t.tap).map(({x,z})=>({x,z}))).toEqual(MAPLE_TAPS);
  expect(GROVE.filter(t=>sampleWorldBiome(t.x,t.z).waterY!==null)).toEqual([]);
  expect(GROVE.filter(t=>onVillagePath(t.x,t.z,t.radius+.27)).map(t=>[t.x,t.z])).toEqual([]);
  for(const h of VILLAGE_HOUSES){
    const inside=GROVE.filter(t=>{
      const dx=t.x-h.x,dz=t.z-h.z;
      return Math.abs(dx*h.c-dz*h.s)<h.half+t.radius && Math.abs(dx*h.s+dz*h.c)<h.edge+t.radius;
    });
    expect(inside,h.p.id).toEqual([]);
  }
});

it('assembles each grove batch at its true instance count on the initial frame and on return',()=>{
  const scene=new T.Scene(), grove=new PlateauGrove(scene,new T.Vector3(0,1,0));
  const near={x:174,z:-283}, far={x:-680,z:520};
  for(const p of [near,far,near]){
    grove.update(p,p,1/60,.9);
    let count=0;
    scene.traverseVisible(o=>{
      if(o instanceof T.InstancedMesh && o.name.startsWith('Grove ')){
        expect(o.count).toBeLessThanOrEqual(o.instanceMatrix.count);
        count+=o.count;
      }
    });
    expect(count).toEqual(GROVE.filter(t=>Math.hypot(t.x-p.x,t.z-p.z)<=195).length);
  }
});

it('shares six entrances between five occupations, with a single visible resident batch per district',()=>{
  expect(RESIDENTS).toHaveLength(6);
  expect(new Set(RESIDENTS.map(r=>r.job)).size).toBe(5);
  const scene=new T.Scene(), residents=new VillageResidents(scene);
  for(const {npc,door} of VILLAGE_DOORS){
    expect(greeter(npc)?.name).toBeTruthy();
    expect(greeter(door)).toBeUndefined();
    residents.update(npc,npc);
    expect(scene.children.filter(c=>c.visible)).toHaveLength(1);
    expect(npc.y).toBeCloseTo(sampleWorldHeight(npc.x,npc.z));
  }
});

it('hands off the old windmill only to a live one, without affecting a replay',()=>{
  const scene=new T.Scene(), skyline=new Landmarks(scene), p={x:180,z:-5};
  const mesh=scene.getObjectByName('landmark-maplevale')!;
  skyline.update(p,p,true);
  expect(mesh.visible).toBe(false);
  const copy=skyline.shotGeometry('maplevale');
  expect(copy.index!.count).toBeGreaterThan(0);
  copy.dispose();
  skyline.update(p,p,false);
  expect(mesh.visible).toBe(true);
  skyline.dispose();
});

it('repositions the real mill and bridge collision in place, then unloads all colliders',async()=>{
  const noop=()=>{};
  const p=new PhysicsWorld(new T.Scene(),{onReactionLog:noop,onFloatingNumber:noop,onSpRefill:noop,onSound:noop});
  await p.init();
  try{
    const works=new ValleyWorks(p);
    const check=(x:number,z:number,origin:{x:number;z:number})=>
      p.raycast(new T.Vector3(x-origin.x,35,z-origin.z),new T.Vector3(0,-1,0),50);
    for(const origin of [{x:0,z:0},{x:124,z:-340}]){
      works.update(MILL,origin,1/60,0);
      expect(check(bridge.x+8,bridge.z,origin)?.point.y).toBeCloseTo(bridge.deck,3);
      expect(check(MILL.x,MILL.z,origin)?.point.y).toBeGreaterThan(18);
      expect(p.world.colliders.len()).toBe(p.bodyByHandle.size);
    }
    works.update({x:-590,z:510},MILL,1/60,0);
    expect(p.world.colliders.len()).toBe(0);
    expect(p.bodyByHandle.size).toBe(0);
  }finally{p.world.free();}
});
