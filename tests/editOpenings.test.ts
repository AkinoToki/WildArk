import { expect, it } from 'vitest';
import {
  dividerIssue,
  doorCenter,
  entryEdge,
  hitsDivider,
  rectangle,
  wallParts,
} from '../src/recovery/sim/floorPlan';
import { frontRange, moveDoor, openingIssue, paneAt, paneEnds, panes } from '../src/recovery/sim/openings';
import { blocksDoor, nearestDoor } from '../src/recovery/sim/roomPlan';
import { preset, type StudioDesign } from '../src/recovery/sim/studio';

const base = preset('lodge');
const plan: StudioDesign = {
  ...base,
  roof: 'flat',
  outline: [...entryEdge(base), ...rectangle(base).slice(1), rectangle(base)[0]],
  dividers: [{ a: { x: -4, z: 0 }, b: { x: 4, z: 0 }, level: 0, door: true }],
};
it('moves the threshold across a collinear vertex without moving the upper floor or furniture exclusions twice', () => {
  const d = moveDoor(plan, 0, { x: -1.37, z: 2.8 })!;
  expect(d.entryX).toBe(-1.25);
  expect(d.outline).toEqual(plan.outline);
  expect(openingIssue(d)).toBe('');
  expect(frontRange(d)).toEqual({ left: -4, right: 4 });
  expect(nearestDoor(d, 0, 0)).toEqual({ x: -1.25, z: 3, side: 0 });
  expect(blocksDoor(d, 0, 2, 0.25, 0.25)).toBe(false);
  expect(blocksDoor(d, -1.25, 2, 0.25, 0.25)).toBe(true);
  expect(moveDoor(plan, 1, { x: 0, z: 3 })).toBeUndefined();
  expect(openingIssue({ ...d, entryX: -3 })).not.toBe('');
  expect(openingIssue({ ...d, entryX: 1.23 })).not.toBe('');
  expect(openingIssue({ ...base, entryX: 1 })).not.toBe('');
  expect(
    dividerIssue({
      ...d,
      dividers: [{ a: { x: -1.25, z: 3 }, b: { x: -1.25, z: 1 }, level: 0, door: false }],
    }),
  ).toContain('入户门');
});
it('moves the clear opening, its centre and the T-junction guard together', () => {
  const d = moveDoor(plan, 0, { x: 1.49, z: 0.25 })!;
  const w = d.dividers![0];
  expect(w.offset).toBe(1.5);
  expect(doorCenter(w)).toEqual({ x: 1.5, z: 0 });
  expect(wallParts(w)[0][1].x).toBe(0.75);
  expect(hitsDivider(d, 0, 1.5, 0, 0.4)).toBe(false);
  expect(hitsDivider(d, 0, 0, 0, 0.4)).toBe(true);
  expect(dividerIssue(d)).toBe('');
  expect(
    dividerIssue({
      ...d,
      dividers: [w, { a: { x: 1.5, z: -2 }, b: { x: 1.5, z: 0 }, level: 0, door: false }],
    }),
  ).toContain('内门');
  for (const offset of [3.25, 0.01, NaN, Infinity])
    expect(dividerIssue({ ...d, dividers: [{ ...w, offset }] })).not.toBe('');
  expect(dividerIssue({ ...d, dividers: [{ ...w, door: false }] })).not.toBe('');
});
it('projects to directed diagonal edges and preserves unclipped automatic windows when editing one', () => {
  const d = {
    ...plan,
    outline: [...plan.outline!.slice(0, 3), { x: -4, z: -1 }, { x: -2, z: -3 }, ...plan.outline!.slice(4)],
  };
  const p = paneAt(d, 0, { x: -3.25, z: -1.75 }, 0.75)!;
  expect(p).toEqual({ level: 0, edge: 3, at: 1, width: 0.75 });
  const [a, b] = paneEnds(d, p);
  expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeCloseTo(0.75);
  expect(a.x + a.z).toBeCloseTo(-5);
  expect(paneAt(d, 0, { x: 0, z: 0 })).toBeUndefined();
  const automatic = panes(d);
  expect(openingIssue({ ...d, windowPlan: automatic })).toBe('');
  const windowPlan = [p, ...automatic.filter((w) => w.edge !== 3)];
  expect(openingIssue({ ...d, windowPlan })).toBe('');
  expect(panes({ ...d, windowPlan: [] })).toEqual([]);
  expect(panes({ ...d, windowPlan })).toEqual(windowPlan);
});
it('rejects conflicting or malformed window layouts and leaves both levels independent', () => {
  const p = paneAt(plan, 0, { x: -2, z: 3 })!;
  expect(openingIssue({ ...plan, windowPlan: [p] })).toBe('');
  expect(openingIssue({ ...plan, entryX: -2, windowPlan: [p] })).toContain('门框');
  expect(panes({ ...plan, entryX: -2 }).some((w) => w.edge === p.edge)).toBe(false);
  expect(openingIssue({ ...plan, windowPlan: [p, p] })).toContain('相邻');
  expect(openingIssue({ ...plan, floors: 2, windowPlan: [p, { ...p, level: 1 }] })).toBe('');
  for (const prop of [
    { width: 3 },
    { width: NaN },
    { level: 1 },
    { at: 0 },
    { at: NaN },
    { edge: 8 },
    { edge: -1 },
  ]) {
    expect(openingIssue({ ...plan, windowPlan: [{ ...p, ...prop }] })).not.toBe('');
  }
});
