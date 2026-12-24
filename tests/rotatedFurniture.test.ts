import { expect, it } from 'vitest';
import { newHomestead } from '../src/recovery/sim/homestead';
import { reachableFurniture } from '../src/recovery/sim/appliances';
import { routeError } from '../src/recovery/sim/roomRoutes';
import { buildStudio, furnishedError, preset, type Furnishing } from '../src/recovery/sim/studio';
import { createIrrigatedTrial, RecoveryStore } from '../src/recovery/storage/store';
import { parseDraft } from '../src/recovery/view/StudioDraft';

const seat: Furnishing = {
  kind: 'sofa',
  turn: 0,
  angle: 45,
  x: 0,
  z: 0,
  level: 0,
};

it('keeps non-cardinal yaw through workshop and R8 household saves without allowing forged remainders', () => {
  const state = createIrrigatedTrial();
  const h = (state.homestead = newHomestead());
  const store = new RecoveryStore(null);
  const d = { ...preset(), depth: 8 };
  const draft = (angle: unknown) =>
    parseDraft(
      JSON.stringify({
        format: 'wildark.home.1',
        design: d,
        items: [{ ...seat, angle }],
      }),
    );
  expect(draft(45)?.items).toEqual([seat]);
  for (const angle of [null, -1, '37', 90, 0.5]) expect(draft(angle)).toBeUndefined();
  const at = { x: 35, y: 0, z: 32, turn: 0 };
  expect(buildStudio(h, d, at, { ...at, z: 38 }, [seat])).toBe('');
  expect(store.importJson(store.exportJson(state)).snapshot?.homestead).toEqual(h);
  h.studios![0].items[0].angle = -5;
  expect(store.importJson(store.exportJson(state)).snapshot).toBeUndefined();
});

it('allows offset parallel pieces and a clear diagonal partition, while rejecting actual overlaps', () => {
  const d = { ...preset(), depth: 8 };
  const parallel = { ...seat, x: 0.75, z: 0.75 };
  expect(furnishedError(d, [seat], parallel)).toBe('');
  expect(furnishedError(d, [seat], { ...parallel, turn: 1 })).toContain('已有家具');
  d.dividers = [{ a: { x: 1.5, z: 0 }, b: { x: 0, z: 1.5 }, level: 0, door: false }];
  expect(furnishedError(d, [], seat)).toBe('');
  expect(furnishedError(d, [], parallel)).toContain('隔断');
});

it('allows access to the stove across a clear diagonal corner and keeps the aisle walkable', () => {
  const design = preset();
  const stove: Furnishing = {
    kind: 'stove',
    x: 0,
    z: 1.5,
    angle: 32,
    turn: 0,
    level: 0,
  };
  const p = { x: 0.75, z: 0.75 };
  expect(reachableFurniture({ design, items: [seat, stove] }, p, 0)).toContain(stove);
  expect(
    reachableFurniture({ design, items: [{ ...seat, x: 0.25, z: 0.25, turn: 1 }, stove] }, p, 0),
  ).not.toContain(stove);
  expect(routeError(design, [seat], 0, p)).toBe('');
  expect(routeError(design, [seat], 0, { x: 0, z: 0 })).toContain('角色');
});
