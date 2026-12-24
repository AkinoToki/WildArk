import { expect, it } from 'vitest';
import { preset } from '../src/recovery/sim/studio';
import { dividerIssue, entryEdge, fitsOutline, outlineIssue } from '../src/recovery/sim/floorPlan';
const base = preset();
const outline = [
  ...entryEdge(base),
  { x: -3, z: 2.5 },
  { x: -3, z: -2.5 },
  { x: -1, z: -2.5 },
  { x: 0, z: 0 },
  { x: 1, z: -2.5 },
  { x: 3, z: -2.5 },
  { x: 3, z: 2.5 },
];
it('tests the complete furnishing footprint across re-entrant and diagonal walls', () => {
  expect(outlineIssue({ ...base, outline })).toBe('');
  expect(fitsOutline(outline, -2, -1, 0.5)).toBe(true);
  expect(fitsOutline(outline, 0, -1, 1.6, 0.4)).toBe(false);
  expect(fitsOutline(outline, 0.2, -1)).toBe(false);
  expect(fitsOutline(outline, 0, 1, 0.65)).toBe(true);
});
it('rejects bow ties, degenerate segments and walls bridged across a courtyard', () => {
  const p = [...outline];
  [p[2], p[6]] = [p[6], p[2]];
  expect(outlineIssue({ ...base, outline: p })).not.toBe('');
  expect(outlineIssue({ ...base, outline: [...outline, outline.at(-1)!] })).not.toBe('');
  expect(
    dividerIssue({
      ...base,
      outline,
      dividers: [{ a: { x: -2, z: -1 }, b: { x: 2, z: -1 }, door: true, level: 0 }],
    }),
  ).toContain('外墙');
});

import {
  planIssue,
  buildStudio,
  validDesign,
  validLayout,
  arrange,
  furnishedError,
  type StudioDesign,
} from '../src/recovery/sim/studio';
import { parseDraft, makeDraft, alternatives } from '../src/recovery/view/StudioDraft';
import { validateSnapshot, createIrrigatedTrial, RecoveryStore } from '../src/recovery/storage/store';
import { newHomestead } from '../src/recovery/sim/homestead';
const split: StudioDesign = {
  ...base,
  roof: 'flat',
  floorStyle: 2,
  wallStyle: 3,
  outline: [
    ...entryEdge(base),
    { x: -3, z: 2.5 },
    { x: -3, z: -1.5 },
    { x: -2, z: -2.5 },
    { x: 3, z: -2.5 },
    { x: 3, z: 2.5 },
  ],
  dividers: [{ a: { x: -3, z: 0 }, b: { x: 3, z: 0 }, door: true, level: 0 }],
};
it('maintains construction prices and decoration across blueprints with angled walls and portals', () => {
  expect(planIssue(split)).toBe('');
  const raw = { format: 'wildark.home.1', ...makeDraft(split) };
  expect(parseDraft(JSON.stringify(raw))).toEqual({ design: split, items: raw.items });
  expect(alternatives(newHomestead(), split).every(validDesign)).toBe(true);
  expect(raw.items.length).toBeGreaterThan(0);
  const h = newHomestead(),
    before = { ...h.cargo };
  const design = structuredClone(split);
  expect(buildStudio(h, design, { x: 35, y: 0, z: 32, turn: 1 }, { x: 35, y: 0, z: 38 })).toBe('');
  design.outline![0].x = 65;
  expect(h.studios![0].design).toEqual(split);
  expect(h.cargo.wood).toBe(before.wood - 6);
});
it('rejects malformed outlines, unreachable partitions and unauthorized walls over steps', () => {
  for (const outline of [
    false,
    null,
    {},
    [null],
    Array(34).fill({ x: 0, z: 0 }),
    [...split.outline!, { x: 0, z: 9 }],
  ])
    expect(validDesign({ ...split, outline } as StudioDesign)).toBe(false);
  for (const wallStyle of [-1, 5, 1.5, NaN]) expect(validDesign({ ...split, wallStyle })).toBe(false);
  const sealed = { ...split, dividers: [{ ...split.dividers![0], door: false }] };
  expect(planIssue(sealed)).toContain('到达');
  expect(parseDraft(JSON.stringify({ format: 'wildark.home.1', design: sealed, items: [] }))).toBeUndefined();
  expect(planIssue({ ...base, floors: 2, dividers: split.dividers })).toContain('楼梯');
  expect(validDesign({ ...split, floors: 2 })).toBe(false);
});
it('keeps doorways free while permitting soft floor covering under an opening', () => {
  const f = { x: 0, z: 0, turn: 0, level: 0, kind: 'chair' as const };
  expect(furnishedError(split, [], f)).toContain('门洞');
  expect(furnishedError(split, [], { ...f, kind: 'lamp', x: -2 })).toContain('隔断');
  expect(furnishedError(split, [], { ...f, kind: 'chair', x: -2.5, z: -2 })).toContain('墙');
  expect(validLayout(split, arrange(split))).toBe(true);
  expect(validLayout(split, [f])).toBe(false);
});
it('saves working decorated homes without changing charges and rejects a blocked door in a legacy-format snapshot', () => {
  const state = createIrrigatedTrial();
  const h = (state.homestead = newHomestead());
  expect(buildStudio(h, split, { x: 35, y: 0, z: 32, turn: 1 }, { x: 35, y: 0, z: 38 })).toBe('');
  const store = new RecoveryStore(null);
  expect(validateSnapshot(state).valid).toBe(true);
  const loaded = store.importJson(store.exportJson(state)).snapshot!;
  expect(loaded.homestead!.studios).toEqual(h.studios);
  expect(loaded.homestead!.cargo).toEqual(h.cargo);
  h.studios![0].items = [{ kind: 'desk', level: 0, x: 0, z: 0, turn: 3 }];
  expect(validateSnapshot(state).valid).toBe(false);
});

import { samplePlan, fitPlan, planObstruction } from '../src/recovery/view/StudioPlans';
it('fits two- and three-room plans on every available plot, with doors usable after auto furnishing', () => {
  for (let width = 4; width <= 10; width++)
    for (let depth = 4; depth <= 8; depth++) {
      for (const k of ['suite', 'bay'] as const) {
        const d = samplePlan({ ...base, width, depth }, k);
        expect(planIssue(d), JSON.stringify([width, depth, k])).toBe('');
        const fit = fitPlan(d, makeDraft(base), undefined, true);
        expect(fit.error).toBe('');
      }
    }
});
it('prevents a remodel across a real visitor and offers a reversible furniture cleanup', () => {
  const d = samplePlan(base, 'suite');
  expect(planObstruction(d, [], { x: -1.5, z: 0, level: 0 })).toContain('角色');
  const src = { design: base, items: [{ kind: 'chair' as const, x: 0, z: 0, level: 0, turn: 0 }] };
  expect(fitPlan(d, src).removed).toBe(1);
  expect(src.items).toHaveLength(1);
});
it('reserves a bed, seating and desk in the default suite and checks the live occupant before applying', () => {
  const d = samplePlan(base, 'suite');
  const src = makeDraft(base);
  const fit = fitPlan(d, src, undefined, true);
  expect(fit.items.map((f) => f.kind)).toEqual(expect.arrayContaining(['bed', 'sofa', 'desk']));
  const guest = {
    level: 0,
    x: -1,
    z: -1.25,
    covers: (items: typeof fit.items) => items.some((f) => f.kind === 'bed'),
  };
  expect(fitPlan(d, src, guest, true).error).toContain('角色');
  expect(fitPlan(d, { design: d, items: [] }, guest, false).error).toBe('');
});
