import { it, expect } from 'vitest';
import { EnergyCircuit } from '../src/arts/EnergyCircuit';
import { createIrrigatedTrial, validateSnapshot, RecoveryStore } from '../src/recovery/storage/store';
import { advanceRecovery, verifyConservation } from '../src/recovery/sim/engine';
import { applyEcologyAction } from '../src/recovery/sim/ecology';
import { simmer, serve, portions, dishes, recipes, prerequisite } from '../src/recovery/sim/kitchen';
import { preset, type StudioHouse } from '../src/recovery/sim/studio';
import { homeOptions } from '../src/recovery/world/HomeActions';

function harvest() {
  const s = createIrrigatedTrial();
  for (const action of ['tapMaple', 'plant', 'water', 'compost'] as const) applyEcologyAction(s, action);
  advanceRecovery(s, 130);
  applyEcologyAction(s, 'water');
  advanceRecovery(s, 20);
  for (const action of ['harvest', 'collectHoney', 'collectSap'] as const) applyEcologyAction(s, action);
  return s;
}
it.each(dishes)('charges exactly for %s and preserves the meal, ledger and effects through export', (key) => {
  const s = harvest(),
    before = structuredClone(s.ecology!.stock);
  const first = prerequisite(key);
  if (first) {
    expect(simmer(s, key).ok).toBe(false);
    expect(simmer(s, first).ok).toBe(true);
    Object.assign(before, s.ecology!.stock);
  }
  expect(simmer(s, key).ok).toBe(true);
  for (const k of ['grain', 'sapMl', 'honey'] as const)
    expect(s.ecology!.stock[k]).toBe(before[k] - recipes[key][k]);
  const store = new RecoveryStore(null);
  const loaded = store.importJson(store.exportJson(s)).snapshot!;
  expect(portions(loaded.ecology, key)).toBe(1);
  const p = { hp: 5, maxHp: 5 as const, energy: new EnergyCircuit() };
  expect(serve(loaded, key, p).ok).toBe(false);
  p.hp = 1;
  p.energy.trySpend('thermal', 't2');
  const sp = p.energy.getSp('thermal');
  expect(serve(loaded, key, p).ok).toBe(true);
  expect(p.hp).toBe(1 + recipes[key].hp);
  expect(p.energy.getSp('thermal')).toBe(Math.min(100, sp + recipes[key].sp));
  expect(serve(loaded, key, p).ok).toBe(false);
  expect(verifyConservation(loaded).ok).toBe(true);
  expect(validateSnapshot(loaded).valid).toBe(true);
});
it('refuses a second cake atomically, detects free food and impossible servings', () => {
  const s = harvest();
  simmer(s, 'cake');
  const before = structuredClone(s);
  expect(simmer(s, 'cake').ok).toBe(false);
  expect(s).toEqual(before);
  s.ecology!.stock.honey++;
  expect(validateSnapshot(s).valid).toBe(false);
  s.ecology!.stock.honey--;
  s.ecology!.pantry!.cake!.served = 2;
  expect(validateSnapshot(s).valid).toBe(false);
});
it('requires a reachable burning stove', () => {
  const s = harvest(),
    home: StudioHouse = {
      id: 1,
      at: { x: 0, y: 0, z: 0, turn: 0 },
      design: preset(),
      items: [{ kind: 'stove', x: 0, z: 0, level: 0, turn: 0, on: false }],
    };
  const options = () => homeOptions(home, { x: 0, z: 0.9 }, 0, s).filter((o) => o.action === 'simmer');
  expect(options()).toHaveLength(0);
  home.items[0].on = true;
  expect(options()).toHaveLength(3);
  home.design.dividers = [{ a: { x: -3, z: 0.5 }, b: { x: 3, z: 0.5 }, level: 0, door: false }];
  expect(options()).toHaveLength(0);
});

import { newHomestead, transferLocker } from '../src/recovery/sim/homestead';
import { transfer } from '../src/recovery/sim/fieldTrade';
import { lockedBy } from '../src/recovery/sim/kitchen';
function stocked() {
  const s = harvest();
  const h = (s.homestead = newHomestead());
  transfer(s, 'grain');
  transfer(s, 'grain');
  expect(transferLocker(h, 'grain', false, 24)).toBe(2);
  return s;
}
it('uses field stock before the cabinet, persists recipe unlocks after dining, and rejects surplus withdrawals', () => {
  const s = stocked(),
    store = new RecoveryStore(null);
  expect(lockedBy(s.ecology, 'rice')).toBe('porridge');
  expect(simmer(s, 'porridge').ok).toBe(true);
  expect(s.homestead!.locker!.grain).toBe(1);
  expect(s.ecology!.stock.grain).toBe(0);
  expect(serve(s, 'porridge', { hp: 2, maxHp: 5, energy: new EnergyCircuit() }).ok).toBe(true);
  const b = store.importJson(store.exportJson(s)).snapshot!;
  expect(lockedBy(b.ecology, 'rice')).toBeUndefined();
  expect(simmer(b, 'rice').ok).toBe(true);
  expect(b.ecology!.ledger.lockerGrain).toBe(2);
  expect(b.homestead!.locker).toBeUndefined();
  const copy = structuredClone(b);
  expect(simmer(b, 'rice').ok).toBe(false);
  expect(b).toEqual(copy);
  expect(validateSnapshot(b).valid).toBe(true);
  expect(verifyConservation(b).ok).toBe(true);
  b.ecology!.ledger.lockerGrain = 3;
  expect(validateSnapshot(b).valid).toBe(false);
  b.ecology!.ledger.lockerGrain = 2;
  delete b.ecology!.pantry!.porridge;
  expect(validateSnapshot(b).valid).toBe(false);
});
it('allows a ration with cabinet grain but never consumes it on missing honey', () => {
  const s = stocked();
  expect(applyEcologyAction(s, 'cook').ok).toBe(true);
  expect(s.homestead!.locker!.grain).toBe(1);
  expect(validateSnapshot(s).valid).toBe(true);
  const a = structuredClone(s);
  expect(simmer(s, 'cake').ok).toBe(false);
  expect(s).toEqual(a);
});
