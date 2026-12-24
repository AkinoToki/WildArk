import { expect, it } from 'vitest';
import { entryEdge, fitsOutline } from '../src/recovery/sim/floorPlan';
import { newHomestead } from '../src/recovery/sim/homestead';
import { routeError } from '../src/recovery/sim/roomRoutes';
import {
  buildStudio,
  dismantle,
  fitPlanStairs,
  furnishedError,
  planIssue,
  preset,
  study,
  validDesign,
  validLayout,
  type StudioDesign,
} from '../src/recovery/sim/studio';
import { stairPath, stairsFitOutline } from '../src/recovery/sim/studioStairs';
import { createIrrigatedTrial, RecoveryStore, validateSnapshot } from '../src/recovery/storage/store';
import { makeDraft, parseDraft } from '../src/recovery/view/StudioDraft';

function poly(corners: number[][]): StudioDesign {
  const base = preset();
  return {
    ...base,
    floors: 2,
    roof: 'flat',
    outline: [...entryEdge(base), ...corners.map(([x, z]) => ({ x, z }))],
  };
}
const bay = poly([
  [-3, 2.5],
  [-3, -1.5],
  [-2, -2.5],
  [2, -2.5],
  [3, -1.5],
  [3, 2.5],
]);
const recessed = poly([
  [-3, 2.5],
  [-3, -2.5],
  [3, -2.5],
  [3, 1.5],
  [2, 1.5],
  [2, 2.5],
]);
const pack = (design: StudioDesign) => JSON.stringify({ format: 'wildark.home.1', ...makeDraft(design) });

it('reflects a stair away from a cut-out landing and preserves a manually chosen safe placement', () => {
  expect(planIssue(recessed)).toContain('楼梯');
  const reflected = fitPlanStairs(recessed)!;
  expect(reflected).toMatchObject({ stairMirror: true, stairForward: 0, stairInset: 0 });
  expect(recessed.stairMirror).toBeUndefined();
  const manual = { ...reflected, stairForward: 0.25 };
  expect(fitPlanStairs(manual)).toEqual(manual);
  for (const p of stairPath(manual)) expect(fitsOutline(manual.outline!, p.x, p.z, 0.5)).toBe(true);
});

it('rejects a narrow concavity crossing the flight even with all three waypoints clear', () => {
  const d = poly([
    [-3, 2.5],
    [-3, -2.5],
    [3, -2.5],
    [3, 0.25],
    [1.5, 0.25],
    [1.5, 1],
    [3, 1],
    [3, 2.5],
  ]);
  for (const p of stairPath(d)) expect(fitsOutline(d.outline!, p.x, p.z, 0.5)).toBe(true);
  expect(stairsFitOutline(d)).toBe(false);
  expect(validDesign(d)).toBe(false);
  expect(fitPlanStairs(d)?.stairMirror).toBe(true);
});

it('repositions both runs around chamfers, furnishes the bedroom and keeps both approaches clear', () => {
  const d = fitPlanStairs(bay)!;
  expect(d).toMatchObject({ stairForward: 0.75, stairInset: 0.25 });
  const draft = makeDraft(d);
  expect(validLayout(d, draft.items)).toBe(true);
  expect(draft.items.some((f) => f.level === 1 && f.kind === 'bed')).toBe(true);
  for (const level of [0, 1]) {
    expect(routeError(d, draft.items, level)).toBe('');
    expect(furnishedError(d, [], { kind: 'chair', level, x: 2, z: 0, turn: 1 })).toContain('楼梯');
  }
  expect(parseDraft(pack(d))).toEqual(draft);
  expect(parseDraft(pack({ ...bay, floors: 1 }))).toEqual(makeDraft({ ...bay, floors: 1 }));
  expect(parseDraft(JSON.stringify({ format: 'wildark.home.1', design: bay, items: [] }))).toBeUndefined();
});

it('does not remove a partition or spend materials to force an impossible second storey', () => {
  const d = fitPlanStairs(bay)!;
  const divided = { ...d, dividers: [{ level: 1, door: true, a: { x: -3, z: 0 }, b: { x: 3, z: 0 } }] };
  expect(planIssue(divided)).toContain('隔断');
  expect(fitPlanStairs(divided)).toBeUndefined();
  expect(divided.dividers).toHaveLength(1);
  const h = newHomestead();
  study(h, 'upper');
  const before = structuredClone(h);
  expect(buildStudio(h, divided, { x: 35, y: 0, z: 32, turn: 0 }, { x: 35, y: 0, z: 38 })).not.toBe('');
  expect(h).toEqual(before);
});

it('charges the normal upper permit, saves the polygon and stair flags and refunds exactly once', () => {
  const state = createIrrigatedTrial();
  const h = (state.homestead = newHomestead()),
    store = new RecoveryStore(null);
  const feet = { x: 35, y: 0, z: 38 },
    site = { x: 35, y: 0, z: 32, turn: 1 },
    d = fitPlanStairs(bay)!;
  expect(buildStudio(h, d, site, feet)).toContain('解锁');
  expect(study(h, 'upper')).toBe(true);
  const before = { ...h.cargo };
  expect(buildStudio(h, d, site, feet)).toBe('');
  const house = h.studios![0];
  expect(house.stairs).toBe(1);
  expect(store.importJson(store.exportJson(state)).snapshot!.homestead).toEqual(h);
  house.design.stairInset = 0;
  expect(validateSnapshot(state).valid).toBe(false);
  house.design.stairInset = d.stairInset;
  expect(dismantle(h, house.id, feet)).toBe(true);
  expect(dismantle(h, house.id, feet)).toBe(false);
  expect(h.cargo).toEqual(before);
});
