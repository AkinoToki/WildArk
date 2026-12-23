import { describe, expect, it } from 'vitest';
import * as T from 'three';
import { furniture, preset, type FurnitureKind } from '../src/recovery/sim/studio';
import { buildInterior, buildFurniture } from '../src/recovery/world/StudioInterior';

function inspect(root: T.Group) {
  let calls = 0, triangles = 0;
  root.traverse((o) => {
    expect(o).not.toBeInstanceOf(T.Light);
    if (!(o instanceof T.Mesh)) return;
    calls++;
    expect(o.material.map).toBeNull();
    const geometry: T.BufferGeometry = o.geometry;
    for (const attr of Object.values(geometry.attributes)) expect(attr.array.every(Number.isFinite)).toBe(true);
    triangles += geometry.index!.count / 3;
  });
  return { calls, triangles };
}

describe('Studio room diorama', () => {
  it.each(Object.keys(furniture) as FurnitureKind[])('keeps %s within its own placement footprint', (kind) => {
    const model = buildFurniture(kind);
    const { calls, triangles } = inspect(model);
    expect(calls).toBeLessThanOrEqual(3);
    expect(triangles).toBeLessThan(7500);
    const { w, d } = furniture[kind];
    model.getObjectByName('contact')?.removeFromParent();
    const bounds = new T.Box3().setFromObject(model, true);
    expect(Math.max(-bounds.min.x, bounds.max.x)).toBeLessThanOrEqual(w / 2 + .00001);
    expect(Math.max(-bounds.min.z, bounds.max.z)).toBeLessThanOrEqual(d / 2 + .00001);
    expect(bounds.min.y).toBeCloseTo(0, 5);
    expect(bounds.max.y).toBeGreaterThan(.04);
    expect(bounds.max.y).toBeLessThan(2.8);
  });

  it.each(['cabin','atelier','lodge'] as const)('keeps %s walls independently removable at all angles', (kind) => {
    const d = preset(kind);
    const room = buildInterior(d, 0);
    const walls = room.children.filter((o) => o.userData.wall != null);
    expect(walls.map((o) => o.userData.wall)).toEqual([0, 1, 2, 3]);
    for (let i = 0; i < walls.length; i++) {
      const wall = walls[i], distance = (i % 2 ? d.width : d.depth) / 2;
      expect(wall.position.x).toBeCloseTo(Math.sin(i * Math.PI / 2) * distance);
      expect(wall.position.z).toBeCloseTo(Math.cos(i * Math.PI / 2) * distance);
      expect(new T.Box3().setFromObject(wall, true).max.y).toBeCloseTo(2.8);
      wall.visible = false;
    }
    const floor = room.getObjectByName('floor')!;
    expect(new T.Box3().setFromObject(floor, true).max.y).toBeCloseTo(0, 5);
    expect(floor.visible).toBe(true);
    const { calls, triangles } = inspect(room);
    expect(calls).toBeLessThanOrEqual(9);
    expect(triangles).toBeLessThan(45000);
  });

  it('regenerates the same planks from a saved design, with a different stain upstairs', () => {
    const d = { ...preset(), floors: 2 as const, lamps: false, awning: false };
    const floor = (l: number) => (buildInterior(d, l).getObjectByName('floor') as T.Mesh).geometry.attributes.color.array;
    expect(floor(0)).toEqual(floor(0));
    expect(floor(1)).not.toEqual(floor(0));
  });
});

describe('Walk-through interior', () => {
  it('clears the door leaf, panels, skirting and sill but retains the frame and upper-storey wall', () => {
    const d = { ...preset(), floors: 2 as const };
    function hits(open: boolean, level = 0) {
      const front = buildInterior(d, level, open).getObjectByName('wall-0')!;
      front.updateMatrixWorld(true);
      return (x: number, y: number) => new T.Raycaster(new T.Vector3(x, y, 0), new T.Vector3(0, 0, 1))
        .intersectObject(front).length > 0;
    }
    const through = hits(true);
    for (const x of [-.74, 0, .74])
      for (const y of [.018, .16, .43, .75, 1.0, 1.5, 2.23, 2.54]) expect(through(x, y)).toBe(false);
    expect(through(-.8, .94)).toBe(true);
    expect(through(.8, .94)).toBe(true);
    expect(through(.43, 2.67)).toBe(true);
    expect(hits(false)(0, 1.5)).toBe(true);
    expect(hits(true, 1)(0, 1.5)).toBe(true);
  });
});
