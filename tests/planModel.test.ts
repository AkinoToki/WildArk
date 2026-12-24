import * as T from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { describe, expect, it } from 'vitest';
import { setDoorOpen } from '../src/recovery/world/StudioExterior';
import { preset, type StudioDesign } from '../src/recovery/sim/studio';
import { addDividers, dividerSolids, polygonExterior, polygonInterior, polygonSolids } from '../src/recovery/world/PlanModel';

const d: StudioDesign = {
  ...preset(), roof: 'flat',
  outline: [
    [1.25, 2.5], [-1.25, 2.5], [-3, 2.5], [-3, -1], [-1.5, -2.5],
    [3, -2.5], [3, 0], [1.75, 0], [1.75, 2.5],
  ].map(([x,z]) => ({ x, z })),
  dividers: [{ a: { x: -2, z: 1 }, b: { x: 2, z: -1 }, door: true, level: 0 }],
};

describe('Free-plan collision', () => {
  it('casts through both cutouts after rotation and preserves a real opening in the facade', async () => {
    await RAPIER.init();
    const physics = new RAPIER.World({ x: 0, y: -22, z: 0 });
    const up = new T.Vector3(0, 1, 0), turn = Math.PI / 2;
    try {
      for (const { x, y, z, w, h, d: depth, yaw = 0, convex } of polygonSolids(d)) {
        const c = convex
          ? RAPIER.ColliderDesc.convexHull(new Float32Array(convex))!
          : RAPIER.ColliderDesc.cuboid(w / 2, h / 2, depth / 2);
        const at = new T.Vector3(x, y, z).applyAxisAngle(up, turn);
        physics.createCollider(c.setTranslation(at.x, at.y, at.z).setRotation(new T.Quaternion().setFromAxisAngle(up, yaw + turn)));
      }
      physics.updateSceneQueries();
      function cast(x: number, y: number, z: number, down = true) {
        const start = new T.Vector3(x, y, z).applyAxisAngle(up, turn);
        const dir = down ? new T.Vector3(0, -1, 0) : new T.Vector3(0, 0, -1).applyAxisAngle(up, turn);
        return physics.castRay(new RAPIER.Ray(start, dir), 4, true)?.timeOfImpact;
      }
      expect(cast(-2.75, 4, -2.25)).toBeUndefined();
      expect(cast(2.75, 4, 1)).toBeUndefined();
      expect(cast(0, 4, 0)).toBeCloseTo(1);
      expect(cast(0, 1, 0)).toBeCloseTo(0.89);
      expect(cast(-0.74, 2.5, 3, false)).toBeUndefined();
      expect(cast(0.76, 1, 3, false)).toBeCloseTo(0.41);
      expect(cast(0, 2.6, 3, false)).toBeCloseTo(0.41);
    } finally {
      physics.free();
    }
  });

  it('fits the clear width and lintel to slanted interior doorways on each floor', () => {
    const wall = d.dividers![0];
    const [left, right, head, plain] = dividerSolids({
      ...d, floors: 2, dividers: [wall, { ...wall, door: false, level: 1 }],
    });
    expect(Math.hypot(right.x - left.x, right.z - left.z) - left.w).toBeCloseTo(1.5);
    expect(head.y - head.h / 2).toBeCloseTo(2.32 + 0.11);
    expect(left.yaw).toBeCloseTo(Math.atan2(-2, -4));
    expect(plain.w).toBeCloseTo(Math.sqrt(20));
    expect(plain.y - plain.h / 2).toBeCloseTo(3);
  });
});

describe('Free-plan diorama', () => {
  it('cuts floor boards and standing seams to the same diagonal and re-entrant edges as collision', () => {
    for (const mesh of [
      polygonInterior(d, true).getObjectByName('floor')!,
      polygonExterior(d, true).getObjectByName('painted structure')!,
    ]) {
      const heights = (x: number, z: number) =>
        new T.Raycaster(new T.Vector3(x, 6, z), new T.Vector3(0, -1, 0))
          .intersectObject(mesh)
          .map((h) => h.point.y);
      expect(heights(-2.75, -2.25)).toHaveLength(0);
      expect(heights(2.5, 1.8)).toHaveLength(0);
      expect(heights(-1.25, -.91)[0]).toBeCloseTo(mesh.name === 'floor' ? 0 : 3.004);
      expect(heights(.25, 1.55)[0]).toBeCloseTo(mesh.name === 'floor' ? 0 : 3.004);
    }
  });

  it('opens the pair of exterior doors, trim and interior together without phantom jambs', () => {
    const outside = polygonExterior(d, true), room = polygonInterior(d, true);
    function hit(mesh: T.Object3D, x: number, y: number) {
      mesh.updateMatrixWorld(true);
      return new T.Raycaster(new T.Vector3(x, y, 3.56), new T.Vector3(0, 0, -1), 0, 2)
        .intersectObject(mesh, true).length > 0;
    }
    expect(hit(outside, .33, 1.4)).toBe(true);
    setDoorOpen(outside, 1);
    for (const g of [outside, room]) {
      for (const x of [-.74, 0, .74]) {
        for (const y of [.21, 1.5, 2.49]) expect(hit(g, x, y)).toBe(false);
      }
      expect(hit(g, .81, .46)).toBe(true);
      expect(hit(g, 0, 2.67)).toBe(true);
    }
  });

  it('retains wall-normal cutaways and independent stains, with no runtime lights or texture dependencies', () => {
    const floor = (r: T.Group) => (r.getObjectByName('floor') as T.Mesh).geometry.attributes.color.array;
    const room = polygonInterior(d, false);
    const alt = polygonInterior({ ...d, floorStyle: 3, wallStyle: 1 }, false);
    expect(floor(room)).not.toEqual(floor(alt));
    const walls = room.children.filter((o) => o.userData.wall !== undefined);
    expect(walls.length).toEqual(d.outline!.length);
    const yaw = walls[3].userData.wall * Math.PI / 2;
    // This chamfer faces -X, -Z.
    expect(Math.sin(yaw)).toBeCloseTo(-Math.SQRT1_2);
    expect(Math.cos(yaw)).toBeCloseTo(-Math.SQRT1_2);
    for (const g of [room, alt, polygonExterior(d, true)]) {
      let meshes = 0;
      g.traverse((part) => {
        expect(part).not.toBeInstanceOf(T.Light);
        if (!(part instanceof T.Mesh)) return;
        meshes++;
        expect(part.material.map).toBeNull();
        const geo: T.BufferGeometry = part.geometry;
        for (const attr of Object.values(geo.attributes)) expect(attr.array.every(Number.isFinite)).toBe(true);
      });
      expect(meshes).toBeLessThanOrEqual(g === room || g === alt ? walls.length * 2 + 1 : 4);
    }
  });

  it('separates storeys and keeps frame and fittings outside the divider opening', () => {
    const g = new T.Group();
    addDividers(g, d, 1);
    expect(g.children).toHaveLength(0);
    addDividers(g, d, 0);
    expect(g.children.length).toBeLessThanOrEqual(2);
    const tangent = new T.Vector3(2, 0, -1).normalize();
    const normal = new T.Vector3(1, 0, 2).normalize();
    function hit(x: number, y: number) {
      const from = tangent.clone().multiplyScalar(x).sub(normal).setY(y);
      return new T.Raycaster(from, normal, 0, 2).intersectObject(g).length > 0;
    }
    for (const x of [-.74, 0, .74])
      for (const y of [.015, .449, 1.28, 2.3]) expect(hit(x, y)).toBe(false);
    expect(hit(-.78, .54)).toBe(true);
    expect(hit(.78, .54)).toBe(true);
    expect(hit(0, 2.36)).toBe(true);
  });
});
