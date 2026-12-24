import { expect, it } from 'vitest';
import { available, craft, projectKeys, craftShortage } from '../src/recovery/sim/crafts';
import { newHomestead } from '../src/recovery/sim/homestead';
import { buildStudio, preset, dismantle, type Furnishing } from '../src/recovery/sim/studio';
import { createIrrigatedTrial, validateSnapshot, RecoveryStore } from '../src/recovery/storage/store';
import { homeOptions, diningTable } from '../src/recovery/world/HomeActions';

const feet = { x: 35, y: 0, z: 38 },
  site = { x: 35, z: 32, turn: 0, y: 0 };
const bench: Furnishing = { kind: 'bench', x: -1, z: 0, level: 0, turn: 0 };
it('unlocks only after payment, stores all three recipes and charges repeated builds', () => {
  const s = createIrrigatedTrial(),
    h = (s.homestead = newHomestead()),
    store = new RecoveryStore(null);
  expect(craft(h, 'console')).toBe(false);
  expect(h.crafted).toBeUndefined();
  for (const key of projectKeys) expect(craft(h, key)).toBe(true);
  expect(h.cargo).toMatchObject({ wood: 6, seed: 5, metal: 1 });
  expect(craft(h, 'hutch')).toBe(true);
  const copy = structuredClone(h);
  expect(craft(h, 'hutch')).toBe(false);
  expect(h).toEqual(copy);
  expect(available(h, 'hutch')).toBe(2);
  expect(store.importJson(store.exportJson(s)).snapshot?.homestead).toEqual(h);
  h.cargo.wood++;
  expect(validateSnapshot(s).valid).toBe(false);
});
it('cannot install blueprints for free, reuse an occupied bench or lose it on dismantling', () => {
  const s = createIrrigatedTrial(),
    h = (s.homestead = newHomestead());
  expect(buildStudio(h, preset(), site, feet, [bench])).toContain('手作');
  expect(craft(h, 'bench')).toBe(true);
  const before = { ...h.cargo };
  expect(buildStudio(h, preset(), site, feet, [bench])).toBe('');
  const home = h.studios![0];
  expect(available(h, 'bench')).toBe(0);
  expect(craftShortage(h, [bench])).toBeTruthy();
  expect(craftShortage(h, [bench], home.id)).toBe('');
  expect(validateSnapshot(s).valid).toBe(true);
  home.items.push({ ...bench, x: 1 });
  expect(validateSnapshot(s).valid).toBe(false);
  home.items.pop();
  expect(dismantle(h, home.id, feet)).toBe(true);
  expect(available(h, 'bench')).toBe(1);
  expect(h.cargo).toEqual(before);
  expect(validateSnapshot(s).valid).toBe(true);
});
it('blocks falsified project keys and missing prerequisites even at balanced material totals', () => {
  const s = createIrrigatedTrial(),
    h = (s.homestead = newHomestead());
  h.crafted = { console: 1 };
  h.cargo.wood--;
  h.cargo.metal--;
  expect(validateSnapshot(s).valid).toBe(false);
  craft(h, 'bench');
  expect(validateSnapshot(s).valid).toBe(true);
  Object.assign(h.crafted, { other: 1 });
  expect(validateSnapshot(s).valid).toBe(false);
});
it('exposes seat and locker actions near their crafted equivalents', () => {
  const s = createIrrigatedTrial(),
    home = { id: 1, at: site, design: preset(), items: [bench, { ...bench, kind: 'hutch' as const, x: 1 }] };
  const actions = homeOptions(home, { x: 0, z: 0 }, 0, s).map((o) => o.action);
  const table = { ...bench, kind: 'table' as const, z: 1.25 };
  expect(diningTable({ ...home, items: [bench, table] }, bench)).toBe(table);
  expect(actions).toEqual(expect.arrayContaining(['seat', 'locker']));
});
