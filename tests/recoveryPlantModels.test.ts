import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { kinds, recipes, type Structure } from '../src/recovery/sim/homestead';
import { buildHomesteadModel } from '../src/recovery/world/HomesteadModels';

function bounds(model: THREE.Object3D) {
  return new THREE.Box3().setFromObject(model, true);
}

function meshes(model: THREE.Group) {
  const parts: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>[] = [];
  model.traverse(obj => {
    if (obj instanceof THREE.Mesh) parts.push(obj);
    expect(obj).not.toBeInstanceOf(THREE.Light);
  });
  return parts;
}

describe('Player-built homestead scenery', () => {
  it.each(kinds)('grounds %s on its footprint and keeps it cheap to preview', kind => {
    const [w, d] = recipes[kind].footprint;
    const stages = ['maple', 'plot', 'cistern'].includes(kind) ? [0, 1, 2] : kind === 'lantern' ? [0, 1] : [0];
    for (const stage of stages) {
      const model = buildHomesteadModel(kind, stage), box = bounds(model);
      expect(box.min.y).toBeCloseTo(0, 5);
      expect(box.max.y).toBeGreaterThan(.05);
      const parts = meshes(model);
      expect(parts.length).toBeGreaterThan(0);
      expect(parts.length).toBeLessThanOrEqual(2);
      let triangles = 0;
      const ground = new THREE.Box3();
      for (const mesh of parts) {
        expect(mesh.material.vertexColors).toBe(true);
        expect(mesh.material.map).toBeNull();
        expect(mesh.material.transparent).toBe(false);
        const { index, attributes } = mesh.geometry;
        const count = attributes.position.count;
        expect(attributes.normal.count).toBe(count);
        expect(attributes.color.count).toBe(count);
        expect(index?.array.every(n => n < count)).toBe(true);
        triangles += index!.count / 3;
        for (const key of ['position', 'normal', 'color']) {
          expect(attributes[key].array.every(Number.isFinite)).toBe(true);
        }
        const point = new THREE.Vector3();
        for (let i = 0; i < count; i++) {
          point.fromBufferAttribute(attributes.position, i);
          // The maple crown may spread beyond its roots.
          if (kind !== 'maple' || point.y < .4) ground.expandByPoint(point);
        }
      }
      expect(triangles).toBeLessThan(10000);
      expect(Math.max(-ground.min.x, ground.max.x)).toBeLessThanOrEqual(w * .5 + .001);
      expect(Math.max(-ground.min.z, ground.max.z)).toBeLessThanOrEqual(d * .5 + .001);
      // Same operation as the placement preview on a cached prototype.
      const ghost = model.clone();
      const tint = new THREE.MeshBasicMaterial({ transparent: true, opacity: .5 });
      ghost.traverse(obj => { if (obj instanceof THREE.Mesh) obj.material = tint; });
      expect(parts.every(mesh => mesh.material.vertexColors && !mesh.material.transparent)).toBe(true);
    }
  });

  it('leaves the arrival point, entrance and overhead clearance open under the shelter roof', () => {
    const cabin = buildHomesteadModel('shelter', 0);
    cabin.updateMatrixWorld(true);
    for (const x of [-.6, 0, .6]) {
      for (const y of [.1, .65, 1.1, 1.75, 2.05]) {
        const ray = new THREE.Raycaster(new THREE.Vector3(x, y, 2), new THREE.Vector3(0, 0, -1), 0, 2.6);
        expect(ray.intersectObject(cabin, true)).toHaveLength(0);
      }
      const down = new THREE.Raycaster(new THREE.Vector3(x, 4, 0), new THREE.Vector3(0, -1, 0));
      const roof = down.intersectObject(cabin, true)[0]?.point;
      expect(roof?.y).toBeGreaterThan(2.88);
      expect(roof?.y).toBeLessThan(3.41);
    }
    const rear = new THREE.Raycaster(new THREE.Vector3(0, .68, 0), new THREE.Vector3(0, 0, -1));
    expect(rear.intersectObject(cabin, true)[0].point.z).toBeCloseTo(-1.25, 1);
  });

  it('changes plant silhouette, water level and lantern emission with simulation stages', () => {
    const heights = (kind: Structure) => [0, 1, 2].map(stage => bounds(buildHomesteadModel(kind, stage)).max.y);
    for (const kind of ['maple', 'plot'] as const) {
      const [seed, growing, ready] = heights(kind);
      expect(growing).toBeGreaterThan(seed * 1.35);
      expect(ready).toBeGreaterThan(growing * 1.35);
    }
    const levels = [0, 1, 2].map(stage => {
      const water = buildHomesteadModel('cistern', stage).getObjectByName('cistern water');
      return water ? bounds(water).max.y : 0;
    });
    expect(levels[0]).toBe(0);
    expect(levels[1]).toBeGreaterThan(.5);
    expect(levels[2]).toBeGreaterThan(levels[1] + .15);
    const glowing = (stage: number) => meshes(buildHomesteadModel('lantern', stage))
      .some(m => m.material.emissive.getHex() !== 0 && m.material.emissiveIntensity > 0);
    expect(glowing(0)).toBe(false);
    expect(glowing(1)).toBe(true);
  });

  it('joins path edges without a gap or step after a quarter turn', () => {
    const first = buildHomesteadModel('path', 0);
    const next = first.clone();
    next.rotation.y = Math.PI / 2;
    next.position.z = 2;
    const a = bounds(first), b = bounds(next);
    expect(a.max.z).toBeCloseTo(b.min.z, 6);
    expect(a.max.y).toBeCloseTo(b.max.y, 6);
    expect(a.max.y).toBeCloseTo(.08, 3);
    expect(a.min.x).toBeCloseTo(b.min.x, 6);
    expect(a.max.x).toBeCloseTo(b.max.x, 6);
  });
});
