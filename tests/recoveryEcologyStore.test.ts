import { describe, expect, it } from 'vitest';
import { applyEcologyAction, createEcologyState } from '../src/recovery/sim/ecology';
import { advanceRecovery, createRecoveryWorld, stepRecovery, verifyConservation } from '../src/recovery/sim/engine';
import type { RecoverySnapshot } from '../src/recovery/sim/types';
import {
  createIrrigatedTrial, RecoveryStore, validateSnapshot, type StorageBackend,
} from '../src/recovery/storage/store';

function memoryBackend(): StorageBackend {
  const data = new Map<string, string>();
  return {
    setItem: (key, value) => { data.set(key, value); },
    getItem: (key) => data.get(key) ?? null,
    removeItem: (key) => { data.delete(key); },
  };
}

describe('S3 · v1 migration and conservation checks', () => {
  it('adds ecology on legacy slot read and import, without replaying irrigation or changing the seed bag', () => {
    const backend = memoryBackend();
    const store = new RecoveryStore(backend);
    const legacy = createIrrigatedTrial();
    delete legacy.ecology;
    const previous = store.exportJson(legacy);
    expect(store.save(legacy).ok).toBe(true);
    const loaded = new RecoveryStore(backend).load();
    expect(loaded.status).toBe('loaded');
    const imported = store.importJson(previous);
    expect(imported.ok).toBe(true);
    for (const state of [loaded.snapshot, imported.snapshot!]) {
      expect(state.ecology).toEqual(createEcologyState());
      expect(state.rewards).toEqual(legacy.rewards);
      expect(state.bag).toEqual(legacy.bag);
      expect(state.ledger).toEqual(legacy.ledger);
      expect(stepRecovery(state).firstIrrigationTriggered).toBe(false);
      expect(applyEcologyAction(state, 'plant').ok).toBe(true);
      expect(state.ecology!.ledger.seedBagsOpened).toBe(1);
      expect(verifyConservation(state).ok).toBe(true);
    }
    const locked = createRecoveryWorld();
    expect(store.importJson(store.exportJson(locked)).snapshot!.ecology).toBeUndefined();
  });

  it('round-trips a dry season, flowering, spring collection and a partly spent buff', () => {
    const backend = memoryBackend();
    const store = new RecoveryStore(backend);
    const state = createIrrigatedTrial();
    for (const action of ['tapMaple', 'plant', 'water', 'compost'] as const) {
      expect(applyEcologyAction(state, action).ok).toBe(true);
    }
    advanceRecovery(state, 53);
    expect(applyEcologyAction(state, 'refillWater').ok).toBe(true);
    advanceRecovery(state, 15);
    expect(state.ecology?.field.stage).toBe('bloom');
    expect(store.save(state).ok).toBe(true);
    const restored = new RecoveryStore(backend).load().snapshot;
    expect(restored).toEqual(state);
    for (const world of [state, restored]) {
      advanceRecovery(world, 62);
      expect(world.ecology?.field.growthTicks).toBe(100);
      expect(applyEcologyAction(world, 'water').ok).toBe(true);
      advanceRecovery(world, 20);
      for (const action of ['harvest', 'collectHoney', 'collectSap', 'cook', 'eat'] as const) {
        expect(applyEcologyAction(world, action).ok).toBe(true);
      }
      advanceRecovery(world, 316);
    }
    expect(restored).toEqual(state);
    const imported = store.importJson(store.exportJson(restored)).snapshot!;
    expect(imported.ecology).toEqual(state.ecology);
    expect(imported.ecology?.buffTicks).toBe(584);
    advanceRecovery(imported, 584);
    expect(imported.ecology?.buffTicks).toBe(0);
    expect(validateSnapshot(imported)).toEqual({ valid: true });
  });

  it('rejects missing planting records, future versions and corrupt ecology without replacing good slots', () => {
    const backend = memoryBackend();
    const store = new RecoveryStore(backend);
    const state = createIrrigatedTrial();
    expect(applyEcologyAction(state, 'plant').ok).toBe(true);
    expect(store.save(state).ok).toBe(true);
    const bad = structuredClone(state);
    delete bad.ecology;
    const missingLedger = { ...state, ecology: { ...state.ecology, ledger: null } };
    const unknownVersion = { ...state, ecology: { ...state.ecology, version: 2 } };
    for (const damaged of [bad, missingLedger, unknownVersion]) {
      expect(validateSnapshot(damaged).valid).toBe(false);
      expect(store.importJson(JSON.stringify(damaged), state).ok).toBe(false);
    }
    expect(new RecoveryStore(backend).load().snapshot).toEqual(state);
  });

  const invalid: [string, (world: RecoverySnapshot) => void][] = [
    ['first irrigation tick', s => { s.rewards.firstIrrigationTick = s.header.tick + 1; }],
    ['seedbed stage', s => { s.seedbed.stage = 0; }],
    ['pump rate', s => { s.pump.rateMlPerTick = 0; }],
    ['tank capacity', s => { s.tank.capacityMl++; }],
    ['water balance', s => { s.tank.waterMl -= 100; }],
    ['spring time', s => { s.tank.waterMl += 3000; s.ecology!.ledger.springRefilledMl = 3000; }],
    ['partial doses', s => { s.seedbed.waterMl -= 100; s.seedbed.stage = 2; s.ecology!.field.moistureMl = 100; }],
    ['overflowing soil', s => { s.ecology!.field.moistureMl = 2100; }],
    ['crop stage', s => { s.ecology!.field.stage = 'mature'; }],
    ['unsupported pollination', s => { s.ecology!.field.pollinationTicks = 1; }],
    ['honey before flowering', s => { s.ecology!.apiary.honey = 1; s.ecology!.ledger.honeyMade = 1; }],
    ['maple stage', s => { s.ecology!.maple.stage = 'growing'; }],
    ['sap production time', s => { s.ecology!.stock.sapMl = 10; s.ecology!.ledger.sapProducedMl = 10; }],
    ['free ration buff', s => { s.ecology!.buffTicks = 1; }],
    ['negative grain', s => { s.ecology!.stock.grain = -1; }],
    ['fractional wood', s => { s.ecology!.stock.wood = 0.25; }],
    ['invented stock', s => { s.ecology!.stock.grain = 2; }],
    ['unpaid apiary', s => { s.ecology!.apiary.built = true; }],
    ['double-spent kit iron', s => {
      s.ecology!.apiary.built = true;
      s.ledger.granted.roadBrick = s.ledger.consumed.roadBrick = 1;
    }],
    ['invented factory collection', s => {
      s.bag.slots[1] = { itemId: 'roadBrick', qty: 1 };
      s.ledger.produced.roadBrick = 1;
    }],
    ['invalid transfer', s => { s.ecology!.ledger.transferred = { wood: -1 }; }],
    ['forged bag consumption', s => { s.ledger.consumed.roadBrick = -1; }],
  ];
  it.each(invalid)('rejects an invalid %s before loading', (_, corrupt) => {
    const state = createIrrigatedTrial();
    corrupt(state);
    expect(validateSnapshot(state).valid).toBe(false);
  });
});
