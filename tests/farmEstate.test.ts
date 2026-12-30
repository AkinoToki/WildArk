import { describe, expect, it } from 'vitest';
import * as T from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { scratchStore } from '../src/core/Playtest';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { Traversal } from '../src/player/Traversal';
import { connectGrid, ensureGrid, placeGrid, removeGrid } from '../src/power/PowerGridSim';
import { LINE_MARKERS } from '../src/power/PowerSites';
import { applyEcologyAction } from '../src/recovery/sim/ecology';
import { advanceRecovery, createRecoveryWorld, stepRecovery, verifyConservation } from '../src/recovery/sim/engine';
import {
  canGather, cropStage, ensureEstate, FARM_PLOTS, FIELD_NODES, gatherPlant,
  GRANARY_SIGN, GROW_BACK, MAPLE_TAPS, tendPlot, TERRACES,
} from '../src/recovery/sim/farmEstate';
import { createIrrigatedTrial, RecoveryStore, validateSnapshot } from '../src/recovery/storage/store';
import { FarmEstate } from '../src/world/FarmEstate';
import { sampleWorldHeight } from '../src/world/WorldTerrain';

function wired(state=createRecoveryWorld()) {
  const f=ensureEstate(state), grid=ensureGrid(state);
  let last='core';
  for (const site of LINE_MARKERS) last=placeGrid(grid,last,'relayTower',site)!.id;
  expect(connectGrid(grid,last,'pump')).toBe(true);
  return {state,f,grid,last};
}

describe('Maplevale gravity-fed terraces',()=>{
  it('sends only whole paid doses to the gates and keeps the old seedbed ahead of the estate',()=>{
    const {state,f,grid,last}=wired(createIrrigatedTrial());
    expect(applyEcologyAction(state,'plant').ok).toBe(true);
    advanceRecovery(state,10);
    expect(state.ecology!.field.moistureMl).toBe(1000);
    expect(f.irrigatedMl).toBe(0);
    advanceRecovery(state,220);
    expect(f.irrigatedMl).toBeGreaterThan(0);
    expect(f.irrigatedMl%1000).toBe(0);
    expect(grid.irrigatedMl).toBe(f.irrigatedMl+state.ecology!.ledger.waterUsedMl+state.ecology!.field.moistureMl);
    expect(grid.pumpedMl).toBe(grid.irrigatedMl+grid.returnedMl+grid.channelMl);
    expect(verifyConservation(state)).toEqual({ok:true,errors:[]});
    const before=structuredClone(f);
    stepRecovery(state,{paused:true});
    expect(f).toEqual(before);
    expect(removeGrid(grid,last)).toBe(true);
    advanceRecovery(state,300);
    expect(f).toEqual(before);
    expect(validateSnapshot(state)).toEqual({valid:true});
  });

  it('cycles through four stages, deposits once per harvest and rejects forged sacks or water',()=>{
    const {state,f,grid}=wired();
    expect(cropStage(f,0)).toBe(3);
    advanceRecovery(state,20);
    expect(grid).toMatchObject({pumpedMl:2000,irrigatedMl:1000,channelMl:1000});
    expect(f.store.wheat).toBe(FARM_PLOTS[0].units);
    expect(cropStage(f,0)).toBe(0);
    expect(tendPlot(state,0,true,true)).toContain('已催长');
    expect(tendPlot(state,0,true,true)).toContain('灌溉中');
    expect(f.care[0].boost).toBe(1);
    const stages=new Set<number>();
    for(let i=0;i<9;i++) {
      stages.add(cropStage(f,0));
      advanceRecovery(state,FARM_PLOTS.length*10);
    }
    expect([...stages]).toEqual([0,1,2,3]);
    expect(verifyConservation(state)).toEqual({ok:true,errors:[]});
    for(const corrupt of [(x:typeof f)=>x.store.wheat++, (x:typeof f)=>x.irrigatedMl--,
      (x:typeof f)=>x.care[0].boost+=100,(x:typeof f)=>x.forage[0].count++]) {
      const copy=structuredClone(state);
      corrupt(copy.farmEstate!);
      expect(validateSnapshot(copy).valid).toBe(false);
    }
    const memory=scratchStore();
    expect(new RecoveryStore(memory).save(state).ok).toBe(true);
    const loaded=new RecoveryStore(memory).load().snapshot;
    expect(loaded.farmEstate).toEqual(f);
    advanceRecovery(state,40);
    advanceRecovery(loaded,40);
    expect(loaded.farmEstate).toEqual(f);
    expect(loaded.grid).toEqual(grid);
  });

  it('allows all six species and tapped maple sap to be picked once per simulation cooldown',()=>{
    const state=createRecoveryWorld();
    expect(new Set(FIELD_NODES.map(n=>n.kind)).size).toBe(7);
    expect(gatherPlant(state,0,false)).toContain('F ');
    expect(state.farmEstate).toBeUndefined();
    const f=ensureEstate(state);
    FIELD_NODES.forEach(({kind},i)=>{
      expect(gatherPlant(state,i,true)).toContain(kind==='sap'?'200 mL':'× 1');
      expect(gatherPlant(state,i,true)).toContain('秒后可采');
      expect(f.forage[i].count).toBe(1);
    });
    advanceRecovery(state,GROW_BACK-1);
    const back=new RecoveryStore(null).importJson(JSON.stringify(state)).snapshot!;
    expect(back.farmEstate).toEqual(f);
    expect(canGather(back.farmEstate!,0,back.header.tick)).toBe(false);
    stepRecovery(back);
    expect(gatherPlant(back,0,true)).toContain('× 1');
    expect(back.farmEstate!.forage[0].count).toBe(2);
    expect(validateSnapshot(back)).toEqual({valid:true});
  });

  it('walks up 4m beds, shifts compound colliders with the origin, and drives actor and companion wind without CPU restamping',async()=>{
    const state=createRecoveryWorld();
    const physics=new PhysicsWorld(new T.Scene(),{
      onFloatingNumber(){},onReactionLog(){},onSound(){},onSpRefill(){},onImpact(){},
    });
    await physics.init();
    physics.addStaticBox(new T.Vector3(0,-1,0),new T.Vector3(100,1,100),null,'ground');
    const oldSize=physics.bodyByHandle.size;
    const farm=new FarmEstate(physics), origin={x:159,z:-305}, dt=1/60;
    const actor=new T.Vector3(169,.15,-287), friend=new T.Vector3(164,.15,-288);
    farm.update(state,{x:0,y:0,z:-200},origin,dt);
    expect(state.farmEstate).toBeUndefined();
    farm.update(state,actor,origin,dt,friend);
    expect(farm.stats()).toMatchObject({plots:54,draws:3,stages:[3,9,9,33],colliders:7,collected:0});
    const elevation=(x:number,z:number)=>{
      const ray=new RAPIER.Ray({x,y:2,z},{x:0,y:-1,z:0});
      return 2-physics.world.castRay(ray,5,true)!.timeOfImpact;
    };
    const traversal=new Traversal(physics);
    for(const {y,z} of TERRACES) {
      const feet=new T.Vector3(16,0,z-origin.z);
      expect(elevation(0,feet.z)).toBeCloseTo(y);
      for(let i=0;i<80;i++) traversal.move(feet,new T.Vector3(-6,-1,0),dt,false);
      expect(feet.x).toBeCloseTo(8);
      expect(feet.y).toBeCloseTo(y);
    }
    const grain=farm.root.getObjectByProperty('isInstancedMesh',true) as T.InstancedMesh;
    const v=grain.instanceMatrix.version;
    const shader={uniforms:{} as Record<string,{value:T.Vector3}>,vertexShader:'#include <begin_vertex>',fragmentShader:''};
    (grain.material as T.Material).onBeforeCompile(shader as never,null as never);
    actor.x-=.2;
    farm.update(state,actor,origin,dt,friend);
    expect(grain.instanceMatrix.version).toBe(v);
    expect(shader.vertexShader).toContain('bendField(uActorPos,root)');
    expect(shader.uniforms.uActorPos.value).toEqual(actor);
    expect(shader.uniforms.uTrail.value.x).toBeGreaterThan(actor.x);
    expect(shader.uniforms.uCompanion.value).toEqual(friend);
    expect(farm.prompt(state,new T.Vector3(159,.15,-289))).toContain('F 收割');
    expect(farm.prompt(state,actor)).toContain('F 收割');
    expect(farm.interact(state,actor)).toContain('已入仓');
    expect(farm.interact(state,actor)).toContain('水泵');
    expect(farm.interact(state,{...GRANARY_SIGN,y:0})).toContain('灰芦麦 4');
    const tap=MAPLE_TAPS[0];
    expect(farm.interact(state,{...tap,y:sampleWorldHeight(tap.x,tap.z)})).toContain('200 mL');
    farm.update(state,actor,{x:209,z:-305},dt);
    expect(grain.instanceMatrix.version).toBeGreaterThan(v);
    expect(elevation(0,0)).toBeCloseTo(0);
    expect(elevation(-50,0)).toBeCloseTo(.34);
    expect(farm.stats()).toMatchObject({colliders:7,harvested:4,collected:1});
    expect(validateSnapshot(state)).toEqual({valid:true});
    const memory=scratchStore();
    expect(new RecoveryStore(memory).save(state).ok).toBe(true);
    const reloaded=new RecoveryStore(memory).load().snapshot;
    expect(farm.interact(reloaded,{...GRANARY_SIGN,y:0})).toContain('灰芦麦 4');
    expect(farm.interact(reloaded,actor)).toContain('水泵');
    farm.update(state,{x:589,y:0,z:-305},origin,dt);
    expect(physics.bodyByHandle.size).toBe(oldSize);
    expect(farm.stats().colliders).toBe(0);
    farm.update(state,actor,origin,dt);
    physics.clearDynamicWorld();
    farm.update(state,actor,origin,dt);
    expect(elevation(0,0)).toBeCloseTo(.34);
    farm.dispose();
    expect(physics.bodyByHandle.size).toBe(0);
    physics.world.free();
  });
});
