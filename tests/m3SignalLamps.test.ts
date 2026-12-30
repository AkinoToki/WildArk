import * as T from 'three';
import { describe, expect, it } from 'vitest';
import { createRecoveryWorld } from '../src/recovery/sim/engine';
import { ensureGrid, placeGrid, removeGrid } from '../src/power/PowerGridSim';
import { CORE_POS } from '../src/power/PowerSites';
import { PowerVisuals } from '../src/power/PowerVisuals';
import { WirePullController } from '../src/power/WirePullController';
import { signalLamps } from '../src/power/SignalLamps';

describe('sub-pixel relay beacons',()=>{
  it('batches fallback quads with the existing status lamps through a rebase and disconnection',()=>{
    const view=new PowerVisuals(new T.Scene());
    const grid=ensureGrid(createRecoveryWorld()),state=new WirePullController().state;
    const draw=(x:number)=>view.update(grid,state,CORE_POS,CORE_POS,{x,z:0},.1);
    const relay=placeGrid(grid,'core','relayTower',[CORE_POS[0]+55,CORE_POS[1],CORE_POS[2]])!;
    draw(0);
    const lamps=view.root.getObjectByName('Power signals') as T.InstancedMesh;
    const geometry=lamps.geometry;
    const flags=geometry.getAttribute('billboard').array;
    expect(Array.from(flags).filter(Boolean)).toHaveLength(4);
    expect(geometry.index!.count).toBe(36+6);
    const i=lamps.count-1;
    const lens=new T.Matrix4(),tint=new T.Color();
    lamps.getMatrixAt(i,lens);
    lamps.getColorAt(i,tint);
    expect(lens.elements[12]).toBeCloseTo(relay.pos[0]);
    expect(lens.elements[13]).toBeCloseTo(relay.pos[1]+8.226);
    expect(tint.g).toBeGreaterThan(tint.r);
    draw(200);
    expect(view.root.position.x).toBe(-200);
    const moved=new T.Matrix4();
    lamps.getMatrixAt(i,moved);
    expect(moved.equals(lens)).toBe(true);
    expect(lamps.geometry).toBe(geometry);
    removeGrid(grid,relay.id);
    draw(200);
    expect(lamps.count).toBe(i);
  });

  it('refreshes the shader’s screen footprint from the active framebuffer instead of CSS pixels',()=>{
    const lamps=signalLamps(8);
    const area=new T.Vector4(0,0,1920,1080);
    const renderer={getCurrentViewport:(v:T.Vector4)=>v.copy(area)} as T.WebGLRenderer;
    const update=()=>lamps.onBeforeRender(renderer,new T.Scene(),new T.PerspectiveCamera(),
      lamps.geometry,lamps.material,new T.Group());
    update();
    const screen=lamps.material.uniforms.uViewport.value;
    expect(screen.equals(area)).toBe(true);
    area.set(37,29,600,280);
    update();
    expect(screen.equals(area)).toBe(true);
    expect(lamps.material.depthTest).toBe(true);
    expect(lamps.material.depthWrite).toBe(false);
    expect(lamps.material.vertexShader).toContain('log2(');
    expect(lamps.material.vertexShader).toContain('projectionMatrix[1][1]');
  });
});
