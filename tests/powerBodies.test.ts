import RAPIER from '@dimforge/rapier3d-compat';
import { Scene, Vector3 } from 'three';
import { describe, expect, it, vi } from 'vitest';
import type { InputSnapshot } from '../src/core/InputManager';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { PowerBodies, buildableGround } from '../src/power/PowerBodies';
import { WireButtons } from '../src/power/PowerField';
import { ensureGrid, placeGrid, removeGrid, type Point3 } from '../src/power/PowerGridSim';
import { CORE_POS } from '../src/power/PowerSites';
import { createRecoveryWorld } from '../src/recovery/sim/engine';
import { sampleWorldHeight, riverX } from '../src/world/WorldTerrain';

const site=(x:number,z:number):Point3=>[x,sampleWorldHeight(x,z),z];
describe('power field integration',()=>{
  it('checks the footprint and exact foundation datum, including river and shaft edges',()=>{
    expect(buildableGround(site(-55,-266),'relayTower')).toBe(true);
    expect(buildableGround(site(59,-267.8),'relayTower')).toBe(true);
    for(const invalid of [site(riverX(-266),-266),site(-119,-276),site(-115.7,-275),
      site(699,0),[NaN,0,0] as Point3,[-55,6,-266] as Point3]) {
      expect(buildableGround(invalid,'relayTower')).toBe(false);
    }
  });

  it('moves the whole Rapier tower across a seam, rebuilds on reset and retires both colliders',async()=>{
    const physics=new PhysicsWorld(new Scene(),{ onFloatingNumber:vi.fn(), onReactionLog:vi.fn(),
      onSound:vi.fn(), onSpRefill:vi.fn(),onImpact:vi.fn() });
    await physics.init();
    try {
      const g=ensureGrid(createRecoveryWorld()), bodies=new PowerBodies(physics);
      const west={x:-172,z:-266},east={x:124,z:-340};
      const at=site(-55,-266);
      const height=(x:number,z:number)=>{
        const hit=physics.world.castRay(new RAPIER.Ray({x,y:20,z},{x:0,y:-1,z:0}),25,true);
        return hit ? 20-hit.timeOfImpact : null;
      };
      bodies.sync(g,west,at);
      expect(height(61,-3.6)).toBeCloseTo(CORE_POS[1]+12);
      expect(bodies.validSite(at,'relayTower')).toBe(true);
      physics.addStaticBox(new Vector3(130,1,0),new Vector3(1,1,1),null,'existing structure');
      physics.world.updateSceneQueries();
      expect(bodies.validSite(site(-42,-266),'relayTower')).toBe(false);
      const node=placeGrid(g,'core','relayTower',at)!;
      bodies.sync(g,west,at);
      const total=physics.bodyByHandle.size;
      expect(height(117,0)).toBeCloseTo(at[1]+8.5);
      expect(height(117.7,0)).toBeCloseTo(at[1]+.72);
      expect(bodies.validSite(at,'relayTower')).toBe(false);
      bodies.sync(g,east,at);
      expect(physics.bodyByHandle.size).toBe(total);
      expect(height(117,0)).toBeNull();
      expect(height(-179,74)).toBeCloseTo(at[1]+8.5);
      physics.clearDynamicWorld();
      bodies.sync(g,east,at);
      expect(height(-179,74)).toBeCloseTo(at[1]+8.5);
      expect(removeGrid(g,node.id)).toBe(true);
      bodies.sync(g,east,at);
      expect(height(-179,74)).toBeNull();
      expect(bodies.validSite(at,'subPylon')).toBe(true);
      bodies.sync(undefined,east,at);
      expect(physics.bodyByHandle.size).toBe(0);
    } finally {physics.world.free();}
  });

  it('consumes the entire click through release without losing movement or the next attack',()=>{
    const buttons=new WireButtons();
    const click=()=>({lmbHeld:true,lmbPressed:true,lmbHoldDuration:.2,cyclePhasePressed:true,
      interactPressed:true,cancelTool:false,aimHeld:false,jumpPressed:true,rollPressed:true} as InputSnapshot);
    const first=click();
    buttons.route(first,true);
    expect(first).toMatchObject({cyclePhasePressed:false,interactPressed:false,lmbHeld:false,
      lmbPressed:false,jumpPressed:true,rollPressed:true});
    const held=click();
    buttons.route(held,false);
    expect(held.lmbHeld).toBe(false);
    const up={...click(),lmbHeld:false,lmbReleased:true};
    buttons.route(up,false);
    expect(up.lmbReleased).toBe(false);
    const attack=click();
    buttons.route(attack,false);
    expect(attack.lmbPressed).toBe(true);
  });
});
