import * as T from 'three';
import { describe, expect, it } from 'vitest';
import { preset } from '../src/recovery/sim/studio';
import {
  buildExterior,
  buildWalkableExterior,
  exteriorSolids,
  setDoorOpen,
  walkableDoor,
  walkableSolids,
} from '../src/recovery/world/StudioExterior';

describe('Workshop front doors', () => {
  it.each(['cabin', 'atelier', 'lodge'] as const)('really cuts a clear opening through %s trim', (kind) => {
    for (const width of [4, 7, 10]) {
      const d = { ...preset(kind), width, floors: 2 as const, windows: 3, lamps: width !== 4, awning: true };
      const root = buildWalkableExterior(d);
      const ray = new T.Raycaster(new T.Vector3(), new T.Vector3(0, 0, -1), 0, 2);
      const blocked = (x: number, y: number) => {
        ray.ray.origin.set(x, y, d.depth / 2 + 1);
        return ray.intersectObject(root, true).length > 0;
      };
      root.updateMatrixWorld();
      for (const x of [-0.74, -0.1, 0.1, 0.74]) expect(blocked(x, 1)).toBe(true);
      setDoorOpen(root, 0.5);
      root.updateMatrixWorld();
      expect(blocked(0.25, 0.5)).toBe(false);
      expect(blocked(-0.4, 0.5)).toBe(true);
      setDoorOpen(root, 1.01);
      root.updateMatrixWorld();
      for (const x of [-0.745, -0.65, -0.3, 0, 0.3, 0.65, 0.745])
        for (const y of [0.05, 0.16, 0.23, 0.39, 0.65, 0.83, 1.2, 2.37, 2.54])
          expect(blocked(x, y), 'x=' + x + ', y=' + y).toBe(false);
      for (const x of [-0.78, 0, 0.78]) expect(blocked(x, 2.6)).toBe(true);
      expect(blocked(0.8, 1.2)).toBe(true);
      expect(blocked(0, 4)).toBe(true);
      setDoorOpen(root, -0.2);
      root.updateMatrixWorld();
      expect(blocked(0.1, 1.2)).toBe(true);
      // Reopening does not drift, change the roof, or allocate new geometry.
      const leaf = root.getObjectByName('door-right');
      setDoorOpen(root, 1);
      setDoorOpen(root, 1);
      expect(leaf?.position.x).toBe(0.75);
      expect(root.getObjectByName('door-right')).toBe(leaf);
      expect(root.getObjectByName('door-left')?.position.x).toBe(-0.75);
    }
  });

  it('leaves the interior hollow but seals the perimeter and both floors', () => {
    for (const floors of [1, 2] as const) {
      const d = { ...preset('lodge'), floors };
      const solids = walkableSolids(d);
      const door = walkableDoor(d);
      expect(door).toEqual({ x: 0, y: 1.275, z: d.depth / 2 - 0.17, w: 1.5, h: 2.55, d: 0.18 });
      const solid = (x: number, y: number, z: number) =>
        solids.some((s) => !s.roll && Math.abs(x - s.x) < s.w / 2 + 1e-6 &&
          Math.abs(y - s.y) < s.h / 2 + 1e-6 && Math.abs(z - s.z) < s.d / 2 + 1e-6);
      for (let level = 0; level < floors; level++) {
        const y = level * 3 + 1;
        expect(solid(0, y, 0)).toBe(false);
        expect(solid(0, y + 1.99, 0)).toBe(true);
        expect(solid(0, y, -door.z)).toBe(true);
        expect(solid(-d.width / 2 + 0.17, y, 0)).toBe(true);
        expect(solid(d.width / 2 - 0.17, y, 0)).toBe(true);
        expect(solid(1, y, door.z)).toBe(true);
        expect(solid(-1, y, door.z)).toBe(true);
        expect(solid(0, y, door.z)).toBe(level > 0);
      }
      expect(solid(0, 2.54, door.z)).toBe(false);
      expect(solid(0, 2.56, door.z)).toBe(true);
    }
  });

  it.each(['gallery', 'fence'] as const)('keeps open %s paths unchanged', (kind) => {
    const d = preset(kind);
    const group = buildWalkableExterior(d);
    setDoorOpen(group, 1);
    expect(group.getObjectByName('door-left')).toBeUndefined();
    expect(walkableSolids(d)).toEqual(exteriorSolids(d));
    expect(new T.Box3().setFromObject(group)).toEqual(new T.Box3().setFromObject(buildExterior(d)));
  });
});
