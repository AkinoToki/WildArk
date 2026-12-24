import { Raycaster, Vector3, type Object3D } from 'three';
import { expect, it } from 'vitest';
import { artBays } from '../src/recovery/sim/decor';
import { paneAt } from '../src/recovery/sim/openings';
import { planIssue, preset } from '../src/recovery/sim/studio';
import { deckDoors } from '../src/recovery/sim/upperPlan';
import { independent } from '../src/recovery/view/StudioPlans';
import { polygonExterior, polygonInterior, polygonSolids } from '../src/recovery/world/PlanModel';
import { setDoorOpen, walkableDoor } from '../src/recovery/world/StudioExterior';

const alongZ = (root: Object3D, x: number, y: number, z: number, dir = -1) => {
  root.updateMatrixWorld(true);
  return (
    new Raycaster(new Vector3(x, y, z), new Vector3(0, 0, dir), 0, 2).intersectObject(root, true).length > 0
  );
};

it.each([-1.25, 2.5])('opens both room and street trim at x=%s without leaving the old centre open', (x) => {
  const d = independent({ ...preset('lodge'), entryX: x });
  const shell = polygonExterior(d, true),
    room = polygonInterior(d, true);
  expect(planIssue(d)).toBe('');
  expect(walkableDoor(d).x).toBe(x);
  expect(alongZ(shell, x + 0.2, 1.2, 4)).toBe(true);
  setDoorOpen(shell, 1);
  for (const g of [shell, room]) {
    for (const dx of [-0.74, 0, 0.74]) {
      for (const y of [0.2, 1.28, 2.45]) expect(alongZ(g, x + dx, y, 4)).toBe(false);
    }
    expect(alongZ(g, 0, 1.2, 4)).toBe(true);
    expect(alongZ(g, x + 0.81, 1.2, 4)).toBe(true);
    expect(alongZ(g, x, 2.67, 4)).toBe(true);
  }
  setDoorOpen(shell, 0);
  expect(alongZ(shell, x - 0.3, 1.2, 4)).toBe(true);
});

it('keeps asymmetric glazing, interior lighting and the picture slot on the same side', () => {
  const d = independent(preset('lodge'));
  d.windowPlan = [paneAt(d, 0, { x: -1.75, z: -3 })!, paneAt(d, 1, { x: 1.75, z: -3 })!];
  expect(planIssue(d)).toBe('');
  const shell = polygonExterior(d, true);
  shell.updateMatrixWorld(true);
  for (const level of [0, 1]) {
    const x = level ? 1.75 : -1.75;
    const slots = artBays(d, level);
    expect(slots).toEqual([{ x, z: -3, edge: 3, index: 0 }]);
    const room = polygonInterior(d, true, level);
    room.updateMatrixWorld(true);
    const exterior = shell.getObjectByName('warm glazing')!;
    const interior = room.getObjectByName('wall-' + (3 + level * 6))!.getObjectByName('window light')!;
    expect(alongZ(exterior, x, 1.53 + 3 * level, -4, 1)).toBe(true);
    expect(alongZ(exterior, -x, 1.53 + 3 * level, -4, 1)).toBe(false);
    expect(alongZ(interior, x, 1.53, -2)).toBe(true);
    expect(alongZ(interior, -x, 1.53, -2)).toBe(false);
  }
});

it('cuts an off-centre side exit, a front exit and multiple voids into the actual upper slabs', () => {
  const d = independent({
    ...preset(),
    width: 10,
    depth: 8,
    balcony: 1.5,
    entryX: -1.25,
    sideDecks: [{ side: 3, offset: 1, depth: 1.5 }],
    atrium: { x: -2, z: 0.5, w: 1.5, d: 1.5 },
    extraVoids: [{ x: 1.5, z: 0.5, w: 1.5, d: 1.5 }],
  });
  expect(planIssue(d)).toBe('');
  const shell = polygonExterior(d, true),
    room = polygonInterior(d, true, 1);
  for (const [root, base] of [
    [shell, 3],
    [room, 0],
  ] as const) {
    root.updateMatrixWorld(true);
    for (const { center, side } of deckDoors(d)) {
      const direction = side ? new Vector3(1, 0, 0) : new Vector3(0, 0, -1);
      const origin = new Vector3(center.x, base + 1.2, center.z).sub(direction);
      const blocked = (p: Vector3) =>
        new Raycaster(p, direction, 0, 2).intersectObject(root, true).length > 0;
      expect(blocked(origin)).toBe(false);
      expect(blocked(origin.add(side ? new Vector3(0, 0, 1) : new Vector3(1, 0, 0)))).toBe(true);
    }
    const down = (x: number) =>
      new Raycaster(new Vector3(x, base + 1, 0.5), new Vector3(0, -1, 0), 0, 1.5).intersectObject(root, true);
    expect(down(-2)).toHaveLength(0);
    expect(down(1.5)).toHaveLength(0);
    expect(down(0).length).toBeGreaterThan(0);
  }
  const walls = polygonSolids(d).filter((s) => !s.convex && s.y - s.h / 2 <= 3.1 && s.y + s.h / 2 >= 4);
  const sideWall = (z: number) => walls.some((s) => s.x === -5 && Math.abs(z - s.z) < s.w / 2);
  expect(sideWall(1)).toBe(false);
  expect(sideWall(0)).toBe(true);
});

it('retracts a door at the last available snap without projecting through the corner', () => {
  const d = independent({ ...preset('lodge'), entryX: 2.75 });
  const shell = polygonExterior(d, true);
  expect(planIssue(d)).toBe('');
  const leaf = shell.getObjectByName('door-right')!;
  for (const t of [0, 0.5, 0.8, 1, 0.8, 0]) {
    setDoorOpen(shell, t);
    expect(leaf.position.x + 0.75 * leaf.scale.x).toBeLessThan(d.width / 2);
  }
  expect(leaf.scale.x).toBe(1);
  expect(leaf.position.x).toBe(d.entryX);
});
