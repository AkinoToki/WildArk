import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { buildKitPart, kitSolids, type KitPart } from '../src/recovery/world/KitArchitecture';

const parts: [KitPart, number, number][] = [
  ['base', 0, .16],
  ['wall', .16, 2.66],
  ['door', .16, 2.66],
  ['window', .16, 2.66],
  ['roof', 2.66, 3.82],
  ['terrace', 2.66, 2.8],
];
const up = new THREE.Vector3(0, 1, 0), localX = new THREE.Vector3(1, 0, 0);

beforeAll(async () => { await RAPIER.init(); });

describe('Field house kit', () => {
  it.each(parts)('keeps %s inside one cell with independent, replaceable painted meshes', (part, low, high) => {
    const group = buildKitPart(part, 0);
    const bbox = new THREE.Box3().setFromObject(group, true);
    expect(bbox.min.y).toBeCloseTo(low, 5);
    expect(bbox.max.y).toBeCloseTo(high, 5);
    expect(bbox.min.x).toBeCloseTo(-1.75, 5);
    expect(bbox.max.x).toBeCloseTo(1.75, 5);
    expect(bbox.max.z).toBeCloseTo(1.75, 5);
    expect(bbox.min.z).toBeCloseTo(low === .16 ? 1.61 : -1.75, 5);

    let triangles = 0, meshes = 0;
    group.traverse(obj => {
      expect(obj).not.toBeInstanceOf(THREE.Light);
      if (!(obj instanceof THREE.Mesh)) return;
      meshes++;
      const geometry: THREE.BufferGeometry = obj.geometry;
      expect(obj.material.vertexColors).toBe(true);
      expect(obj.material.map).toBeNull();
      for (const name of ['position', 'normal', 'color']) {
        const attr = geometry.attributes[name];
        expect(attr.count).toBe(geometry.attributes.position.count);
        expect(attr.array.every(Number.isFinite)).toBe(true);
      }
      expect(geometry.index!.array.every(i => i < geometry.attributes.position.count)).toBe(true);
      triangles += geometry.index!.count / 3;
    });
    expect(meshes).toBeGreaterThan(0);
    expect(meshes).toBeLessThanOrEqual(2);
    expect(triangles).toBeLessThan(3000);
    const tint = new THREE.MeshBasicMaterial({ transparent: true, opacity: .4 });
    group.clone().traverse(o => { if (o instanceof THREE.Mesh) o.material = tint; });
    group.traverse(o => { if (o instanceof THREE.Mesh) expect(o.material).not.toBe(tint); });
    tint.dispose();
  });

  it('uses translucent panes and a fixed emissive grille without a point light', () => {
    const glass = buildKitPart('window', 0).getObjectByName('window glass') as THREE.Mesh;
    const lamps = buildKitPart('door', 0).getObjectByName('door lanterns') as THREE.Mesh;
    expect(glass.material).toMatchObject({ transparent: true, depthWrite: false });
    expect((glass.material as THREE.MeshStandardMaterial).opacity).toBeLessThan(.6);
    expect((lamps.material as THREE.MeshStandardMaterial).emissive.getHex()).not.toBe(0);
  });

  it.each([0, 1, 2, 3])('rotates visuals and local collision boxes together for turn %i', turn => {
    const world = new RAPIER.World({ x: 0, y: -22, z: 0 });
    const scene = new THREE.Group();
    const yaw = turn * Math.PI / 2;
    function mount(part: KitPart, facing: number) {
      const group = buildKitPart(part, facing);
      expect(group.rotation.y).toBeCloseTo(facing * Math.PI / 2);
      scene.add(group);
      const boxes = kitSolids(part, facing);
      expect(boxes).toEqual(kitSolids(part, 0));
      for (const { x, y, z, w, h, d, roll } of boxes) {
        const p = new THREE.Vector3(x, y, z).applyQuaternion(group.quaternion);
        const q = group.quaternion.clone().multiply(new THREE.Quaternion().setFromAxisAngle(localX, roll));
        world.createCollider(RAPIER.ColliderDesc.cuboid(w / 2, h / 2, d / 2)
          .setTranslation(p.x, p.y, p.z).setRotation(q));
      }
    }
    function ray(origin: number[], direction: number[], distance: number) {
      const p = new THREE.Vector3().fromArray(origin).applyAxisAngle(up, yaw);
      const v = new THREE.Vector3().fromArray(direction).applyAxisAngle(up, yaw);
      const hit = world.castRay(new RAPIER.Ray(p, v), distance, true);
      const visible = new THREE.Raycaster(p, v, 0, distance).intersectObject(scene, true)[0];
      return { collision: hit?.timeOfImpact, visual: visible?.distance };
    }
    try {
      mount('base', turn);
      mount('door', turn);
      mount('wall', (turn + 1) % 4);
      mount('window', (turn + 3) % 4);
      mount('roof', turn);
      scene.updateMatrixWorld(true);
      world.updateSceneQueries();
      for (const x of [-.819, 0, .819]) for (const y of [.18, 1.18, 2.403]) {
        expect(ray([x, y, 0], [0, 0, 1], 2)).toEqual({ collision: undefined, visual: undefined });
      }
      for (const x of [-1.18, 1.18]) {
        const hit = ray([x, 1.35, 0], [0, 0, 1], 2);
        expect(hit.collision).toBeCloseTo(1.61);
        expect(hit.visual).toBeCloseTo(1.61, 1);
      }
      expect(ray([0, 2.46, 0], [0, 0, 1], 2).collision).toBeCloseTo(1.61);
      expect(ray([0, 1.5, 0], [1, 0, 0], 2).collision).toBeCloseTo(1.61);
      expect(ray([0, 1.5, 0], [-1, 0, 0], 2).collision).toBeCloseTo(1.61);
      expect(ray([0, 1.5, 0], [0, 0, -1], 2).collision).toBeUndefined();
      expect(ray([0, 1.5, 0], [0, -1, 0], 2).collision).toBeCloseTo(1.34);
      for (const z of [-1.56, -.68, 0, .68, 1.56]) {
        const hit = ray([0, 5, z], [0, -1, 0], 3);
        expect(hit.visual).toBeCloseTo(hit.collision!, 1);
        if (!z) expect(hit.visual).toBeCloseTo(1.50);
      }
      const cap = ray([1.07, 5, -.75], [0, -1, 0], 3);
      expect(cap.collision).toBeCloseTo(1.18);
      expect(cap.visual).toBeCloseTo(cap.collision!);
    } finally {
      world.free();
    }
  });

  it('keeps adjoining ground and rooftop decks level across a rotated seam', () => {
    for (const part of ['base', 'terrace'] as const) {
      const left = buildKitPart(part, 0), right = buildKitPart(part, 1);
      right.position.x = 3.5;
      const a = new THREE.Box3().setFromObject(left, true);
      const b = new THREE.Box3().setFromObject(right, true);
      const [solid] = kitSolids(part, 1);
      expect(a.max.x).toBeCloseTo(b.min.x, 6);
      expect(a.max.y).toBeCloseTo(b.max.y, 6);
      expect(a.max.y).toBeCloseTo(solid.y + solid.h / 2, 6);
      expect(solid.w).toBe(3.5);
      expect(solid.d).toBe(3.5);
    }
  });

  it('batches the eighteen treads and rails around their single continuous walking surface', () => {
    const stairs = buildKitPart('stairs', 0);
    const bounds = new THREE.Box3().setFromObject(stairs, true);
    expect(bounds.min.z).toBeCloseTo(1.75);
    expect(bounds.max.z).toBeCloseTo(6.9, 1);
    expect(bounds.min.y).toBeCloseTo(0);
    expect(stairs.children).toHaveLength(1);
    const [landing, slope] = kitSolids('stairs', 0);
    expect(landing.y + landing.h / 2).toBeCloseTo(2.8);
    expect(slope.roll).toBeCloseTo(Math.atan2(2.8, 4.5));
    for (let step = 0; step < 18; step++) {
      const z = 2.4 + (step + .5) * .25;
      const down = new THREE.Raycaster(new THREE.Vector3(0, 5, z), new THREE.Vector3(0, -1, 0));
      const visible = down.intersectObject(stairs, true)[0].point.y;
      const supported = slope.y + slope.h / (2 * Math.cos(slope.roll)) - (z - slope.z) * Math.tan(slope.roll);
      expect(visible).toBeCloseTo(supported, 4);
    }
  });
});
