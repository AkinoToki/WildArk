import { it, expect } from 'vitest';
import { entryFrame, entryEdge, rectangle } from '../src/recovery/sim/floorPlan';
import { moveDoor, panes, gateOffset } from '../src/recovery/sim/openings';
import { preset, validDesign, studioDoor, planIssue, type StudioDesign } from '../src/recovery/sim/studio';
import { parseDraft } from '../src/recovery/view/StudioDraft';
import { buildWalkableExterior, setDoorOpen } from '../src/recovery/world/StudioExterior';
import { routeError } from '../src/recovery/sim/roomRoutes';
function house() {
  const d: StudioDesign = { ...preset(), width: 8, depth: 6 };
  const corners = rectangle(d);
  d.outline = [...entryEdge(d), ...corners.slice(1), corners[0]];
  return d;
}
it.each([
  [4, 0, 4],
  [-4, 0, 2],
  [0, -3, 3],
  [1, 3, 0],
])('binds control point %s %s to wall %i', (x, z, edge) => {
  const d = moveDoor(house(), 0, { x, z })!;
  expect(planIssue(d)).toBe('');
  const door = entryFrame(d);
  expect(door.edge).toBe(edge);
  expect(routeError(d, [], 0)).toBe('');
  expect(gateOffset(d, 0, edge)).toBeDefined();
  if (edge) expect(gateOffset(d, 0, 0)).toBeUndefined();
  const at = { x: 14, y: 0, z: 28, turn: 1 };
  const point = door.point(0, 0.85);
  expect(studioDoor({ design: d, at })).toEqual({ x: 14 + point.z, y: 0, z: 28 - point.x });
  d.windowPlan = panes(d);
  expect(parseDraft(JSON.stringify({ format: 'wildark.home.1', design: d, items: [] }))?.design).toEqual(d);
  const group = buildWalkableExterior(d),
    leaf = group.getObjectByName('door-right')!;
  setDoorOpen(group, 1);
  const shift = door.local(leaf.position);
  expect(shift.x).toBeCloseTo(0.75);
  expect(shift.z).toBeCloseTo(-0.294);
  setDoorOpen(group, 0);
  expect(door.local(leaf.position).x).toBeCloseTo(0);
});
it('rejects stale and forged wall anchors and checks the actual staircase and partition', () => {
  const base = house();
  for (const entryWall of [
    null,
    { edge: 0, at: 1.25 },
    { edge: 4, at: 0.5 },
    { edge: 4, at: 2.33 },
    { edge: 7, at: 2 },
    { edge: -1, at: 2 },
  ]) {
    expect(validDesign({ ...base, entryWall } as StudioDesign)).toBe(false);
  }
  const d = moveDoor(base, 0, { x: 4, z: 0 })!;
  expect(validDesign({ ...d, entryX: 0 })).toBe(false);
  expect(validDesign({ ...d, outline: undefined })).toBe(false);
  expect(
    validDesign({ ...d, dividers: [{ a: { x: 4, z: 0 }, b: { x: 1, z: 0 }, door: false, level: 0 }] }),
  ).toBe(false);
  expect(planIssue({ ...d, floors: 2 })).toContain('楼梯');
  expect(validDesign({ ...d, floors: 2, stairMirror: true })).toBe(true);
});
