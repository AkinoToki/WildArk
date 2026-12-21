import { Group, InstancedMesh, Matrix4, Mesh, ShaderMaterial, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { addMineBridge } from '../src/recovery/world/MineBridge';
import { buildQuartz } from '../src/recovery/world/MineQuartz';
import { addCanal, deckY, ramp } from '../src/recovery/world/MineTerrain';
import { canalMaterial, rockMaterial } from '../src/recovery/world/MineMaterials';
import { disposeYardParts } from '../src/recovery/world/YardFinish';
import { mineBulbs, mineLamps } from '../src/visuals/MineLighting';

describe('pump gallery', () => {
  it('places each work light off the walking deck and shares it with the rock and river', () => {
    const group = new Group();
    addMineBridge(group);
    const halo = group.getObjectByName('工作灯近雾') as InstancedMesh;
    expect(halo.count).toBe(mineBulbs.length);
    const m = new Matrix4();
    for (const [i, v] of mineBulbs.entries()) {
      halo.getMatrixAt(i, m);
      expect(new Vector3().setFromMatrixPosition(m).distanceTo(v)).toBeLessThan(.05);
      expect(Math.abs(v.x-ramp.center)).toBeGreaterThan(ramp.halfWidth);
      expect(v.y-deckY(v.z)).toBeGreaterThan(1.8);
    }
    const rock = rockMaterial(false), water = canalMaterial();
    const steel = group.getObjectByName('钢制暗河步道和检修桥') as Mesh;
    for (const mat of [rock, water, steel.material as ShaderMaterial]) {
      expect(mat.uniforms.minePositions).toBe(mineLamps.minePositions);
      expect(mat.uniforms.mineColors).toBe(mineLamps.mineColors);
    }
    addCanal(group,rock,water);
    const river = group.getObjectByName('翡翠暗河') as Mesh;
    const p = river.geometry.getAttribute('position');
    let gap = Infinity;
    for (let i=0; i<p.count; i++) gap = Math.min(gap,deckY(p.getZ(i))-p.getY(i));
    expect(gap).toBeGreaterThan(.5);
    expect(gap).toBeLessThan(.65);
    disposeYardParts(group);
  });

  it('constructs one opaque quartz batch with a valid axis and positive prism radius per vertex', () => {
    const quartz = buildQuartz();
    expect(quartz.material.transparent).toBe(false);
    const { growth, spine, position } = quartz.geometry.attributes;
    expect(growth.count).toBe(position.count);
    expect(spine.count).toBe(position.count);
    const axis = new Vector3();
    let min = Infinity, error = 0;
    for (let i=0; i<position.count; i++) {
      min = Math.min(min,spine.getW(i));
      error = Math.max(error,Math.abs(axis.fromBufferAttribute(growth,i).length()-1));
    }
    expect(min).toBeGreaterThan(0);
    expect(error).toBeLessThan(1e-6);
    disposeYardParts(quartz);
  });
});
