import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { meadowHeight, roadX } from '../src/physics/MeadowReactions';
import { insideFooting } from '../src/sandbox/TransitPlan';
import { insideSpur } from '../src/sandbox/SpurPlan';
import { addRouteVerge } from '../src/visuals/RouteVerge';
import { SurfacePaint } from '../src/visuals/Weathering';

function build() {
  const scene = new THREE.Scene();
  const concretePanel = new THREE.MeshStandardMaterial();
  const verge = addRouteVerge(scene,{concretePanel});
  const batches = verge.children as THREE.InstancedMesh[];
  return { scene, verge, batches, concretePanel };
}

function footprints(batches: THREE.InstancedMesh[]) {
  const blocks: THREE.Box3[] = [];
  const matrix = new THREE.Matrix4();
  for (const mesh of batches) {
    const p = mesh.geometry.getAttribute('position');
    for (let i=0;i<mesh.count;i++) {
      mesh.getMatrixAt(i,matrix);
      const block = new THREE.Box3();
      for (let j=0;j<p.count;j++) {
        const v = new THREE.Vector3().fromBufferAttribute(p,j).applyMatrix4(matrix);
        v.y -= meadowHeight(v.x,v.z);
        block.expandByPoint(v);
      }
      blocks.push(block);
    }
  }
  return blocks;
}

describe('Line 07 shoulder remnants', () => {
  it('reuses the rain-ready steel, enamel and concrete surfaces in two opaque draws', () => {
    const {scene,verge,batches,concretePanel} = build();
    expect(scene.children).toEqual([verge]);
    expect(batches).toHaveLength(2);
    let triangles = 0;
    for (const mesh of batches) {
      expect(mesh).toBeInstanceOf(THREE.InstancedMesh);
      expect(mesh.count).toBeGreaterThan(1);
      expect(mesh.castShadow && mesh.receiveShadow).toBe(true);
      expect(mesh.material).toMatchObject({transparent:false});
      triangles += mesh.count*(mesh.geometry.index?.count ?? mesh.geometry.attributes.position.count)/3;
    }
    expect(triangles).toBeLessThan(1200);
    const paint = batches[0].geometry.attributes.surfacePaint.array;
    expect(new Set(paint)).toEqual(new Set([SurfacePaint.Concrete,SurfacePaint.Steel,SurfacePaint.Enamel]));
    expect(batches[1].material).toBe(concretePanel);
    expect(concretePanel.vertexColors).toBe(false);
  });

  it('sinks each piece into the meadow and keeps the spawn road and lamp strip open', () => {
    const pieces = footprints(build().batches);
    for (const [i,box] of pieces.entries()) {
      const {min,max} = box;
      expect(pieces.slice(i+1).some(other => box.intersectsBox(other))).toBe(false);
      expect(min.y).toBeLessThan(0);
      expect(max.y).toBeGreaterThan(.045);
      expect(max.y).toBeLessThan(.75);
      if (min.z > 18 || max.z < -9) continue;
      let margin = Infinity;
      for (let z=min.z;z<=max.z+.02;z+=.02) {
        margin = Math.min(margin,Math.max(min.x-roadX(z),roadX(z)-max.x));
      }
      expect(margin).toBeGreaterThan(2.48);
    }
  });

  it('keeps the causeway, the tower approach, the fight and the physical walls clear', () => {
    const open = [
      [-40,-12,-18,14], [-28,-21,14,18], [4,14,7.7,12],
      [20,34,-38,-30], [29,36,-27.6,-25.6],
    ];
    for (const box of footprints(build().batches)) {
      const {min,max} = box;
      for (const [left,right,near,far] of open) {
        expect(max.x<left || min.x>right || max.z<near || min.z>far).toBe(true);
      }
      if (max.z>=16) expect(box.distanceToPoint(new THREE.Vector3(-20,0,24))).toBeGreaterThan(18);
      for (const x of [min.x,max.x]) for (const z of [min.z,max.z]) {
        expect(insideFooting(x,z) || insideSpur(x,z)).toBe(false);
      }
    }
  });
});
