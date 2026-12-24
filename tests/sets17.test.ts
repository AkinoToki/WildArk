import { expect, it } from 'vitest';
import { grouping, moveSet, roomSet, setIssue, snapSet } from '../src/recovery/sim/furnitureSets';
import { uses } from '../src/recovery/sim/roomStyles';
import { preset, validLayout, type Furnishing } from '../src/recovery/sim/studio';
import { entryEdge, rectangle } from '../src/recovery/sim/floorPlan';
import { setExit } from '../src/recovery/sim/openings';
import { fitPlan } from '../src/recovery/view/StudioPlans';
import { parseDraft } from '../src/recovery/view/StudioDraft';
const d = { ...preset(), width: 10, depth: 8 };
const chair: Furnishing = { kind: 'chair', level: 0, turn: 0, x: 0, z: 0 };
it.each(uses)('places, rotates and reloads the %s kit without losing member offsets', (key) => {
  const set = roomSet(key, 0, []);
  let current = set;
  for (let t = 0; t < 4; t++) {
    current = moveSet(current, { ...current[0], turn: (current[0].turn + 1) % 4 });
    expect(setIssue(d, [], current)).toBe('');
    expect(validLayout(d, current)).toBe(true);
    expect(
      parseDraft(JSON.stringify({ format: 'wildark.home.1', design: d, items: current }))?.items,
    ).toEqual(current);
  }
  expect(current).toEqual(set);
});
it('keeps individual oblique angles and appliance state through a rigid turn', () => {
  const loose = [
    { ...chair, angle: 31 },
    { ...chair, kind: 'lamp' as const, x: 2, angle: 53, on: true },
  ];
  const group = grouping(loose, [0, 1]);
  expect(grouping(group, [0, 1], true)).toEqual(loose);
  const moved = moveSet(group, { ...group[0], turn: 1, x: 1 });
  expect(moved[1]).toMatchObject({ angle: 53, on: true, x: 1, z: -2, turn: 1 });
  expect(validLayout(d, moved)).toBe(true);
  expect(grouping([chair, { ...chair, level: 1 }], [0, 1])[0].bundle).toBeUndefined();
  for (const bundle of [0, 25, 1.2, NaN])
    expect(
      validLayout(
        d,
        moved.map((f) => ({ ...f, bundle })),
      ),
    ).toBe(false);
  expect(validLayout(d, [group[0]])).toBe(false);
});
it('snaps to an adjacent centre or edge and never accepts penetration as alignment', () => {
  const lamp = { ...chair, kind: 'lamp' as const };
  const other = { ...lamp, x: 1 };
  expect(snapSet(d, [other], [lamp], lamp, { x: 0.32, z: 0 })).toMatchObject({ x: 0.5, z: 0, hint: '靠齐' });
  expect(snapSet(d, [], [lamp], lamp, { x: 4.57, z: 1 })).toMatchObject({ x: 4.75, hint: '贴墙' });
  expect(snapSet(d, [other], [lamp], lamp, { x: 1, z: 0 }).hint).toBe('');
  expect(snapSet(d, [], [lamp], lamp, { x: 0.9, z: 0 }).hint).toBe('');
});
it('rejects a collision on the trailing member and stores the whole set after renovation', () => {
  const poly = rectangle(d);
  const base = { ...d, outline: [...entryEdge(d), ...poly.slice(1), poly[0]] };
  const bundle = roomSet('kitchen', 0, []);
  const items = moveSet(bundle, { ...bundle[0], x: -2.5, z: 0, turn: 2 });
  expect(validLayout(base, items)).toBe(true);
  expect(setIssue(d, [{ ...chair, x: -4 }], items)).toContain('已有家具');
  const next = setExit(base, { x: -5, z: 0 })!;
  expect(setIssue(next, [], items)).toContain('入口');
  expect(fitPlan(next, { design: base, items })).toMatchObject({ error: '', removed: 2, items: [] });
});

import { setCandidates } from '../src/recovery/sim/furnitureSets';
import { routeError } from '../src/recovery/sim/roomRoutes';
it('suggests an unobstructed back-wall kitchen in a two-metre-deep room', () => {
  const base = { ...preset(), width: 7 },
    p = rectangle(base);
  const room = {
    ...base,
    outline: [...entryEdge(base), ...p.slice(1), p[0]],
    exits: [{ edge: 2, at: 1.25 }],
    dividers: [{ level: 0, a: { x: -3.5, z: -0.5 }, b: { x: 3.5, z: -0.5 }, door: true }],
  };
  const pair = roomSet('kitchen', 0, []);
  const chosen = setCandidates(room, pair[0], { x: 0, z: -1.5 })
    .filter((v) => v.z < -0.5)
    .map((v) => moveSet(pair, v))
    .filter((g) => !setIssue(room, [], g))
    .slice(0, 16)
    .find((g) => !routeError(room, g, 0, { x: 0, z: 1.7 }));
  expect(chosen?.[0].z).toBe(-2);
});
