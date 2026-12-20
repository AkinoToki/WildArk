import { describe, expect, it } from 'vitest';
import {
  applyEcologyAction, checkEcologyAction, consumeEcologyStock, createEcologyState,
  isEcologyActive, type EcologyAction,
} from '../src/recovery/sim/ecology';
import {
  advanceRecovery, cloneSnapshot, collectBenchOutput, collectDrop, collectFactoryToBag,
  consumeIndustrialStock, createRecoveryWorld, installPumpKits, observeFracture, queueMissingForPump,
  stepRecovery, togglePumpPower, togglePumpValve, verifyConservation,
} from '../src/recovery/sim/engine';
import { deployStarterLine, dismantleMachine, placeMachine } from '../src/recovery/sim/factory';
import { transfer } from '../src/recovery/sim/fieldTrade';
import { newHomestead, place } from '../src/recovery/sim/homestead';
import { countInInventory } from '../src/recovery/sim/inventory';
import type { RecoverySnapshot } from '../src/recovery/sim/types';
import { createIrrigatedTrial, validateSnapshot } from '../src/recovery/storage/store';

function act(state: RecoverySnapshot, ...actions: EcologyAction[]) {
  for (const action of actions) {
    const preview = checkEcologyAction(state, action);
    const revision = state.header.revision;
    expect(preview.ok, preview.message).toBe(true);
    expect(applyEcologyAction(state, action)).toEqual(preview);
    expect(state.header.revision).toBe(revision + 1);
    expect(verifyConservation(state)).toEqual({ ok: true, errors: [] });
  }
}

function reject(state: RecoverySnapshot, ...actions: EcologyAction[]) {
  const before = cloneSnapshot(state);
  for (const action of actions) {
    expect(checkEcologyAction(state, action).ok, action).toBe(false);
    expect(applyEcologyAction(state, action).ok, action).toBe(false);
  }
  expect(state).toEqual(before);
}

describe('S3 · field, apiary, maple and kitchen', () => {
  it('unlocks once at the first 10 L and matches the standalone sample yard', () => {
    const state = createRecoveryWorld();
    for (const [i, vein] of state.veins.entries()) {
      const drop = observeFracture(state, {
        receiptId: `fx:${vein.veinId}:e1:s${i + 1}`, veinId: vein.veinId, epoch: vein.epoch,
        fractured: true, silent: false, units: vein.originalUnits,
        position: vein.position, reason: 'cryo_kinetic',
      });
      collectDrop(state, drop!.dropId);
    }
    queueMissingForPump(state);
    advanceRecovery(state, 320);
    collectBenchOutput(state);
    installPumpKits(state);
    togglePumpPower(state, true);
    togglePumpValve(state, true);
    advanceRecovery(state, 99);
    expect(state.ecology).toBeUndefined();
    reject(state, 'plant', 'tapMaple', 'fellMaple', 'water', 'refillWater');
    expect(stepRecovery(state).firstIrrigationTriggered).toBe(true);
    const trial = createIrrigatedTrial();
    expect(state).toMatchObject(trial);
    expect(trial.ecology).toEqual(createEcologyState());
    act(trial, 'plant', 'water');
    expect(advanceRecovery(trial, 10).every(r => !r.firstIrrigationTriggered)).toBe(true);
    expect(trial.seedbed).toMatchObject({ stage: 3, waterMl: 10000 });
    expect(trial.ledger.granted.flowerSeedBag).toBe(1);
    expect(trial.ledger.consumed.flowerSeedBag).toBe(1);
    expect(countInInventory(trial.bag, 'flowerSeedBag')).toBe(0);
    expect(trial.ecology!.stock.seed).toBe(2);
    expect(createIrrigatedTrial()).toMatchObject({ ecology: state.ecology, bag: state.bag });
  });

  it('pauses dry growth and compost, then gives exactly one wild honey and a 90 s ration', () => {
    const state = createIrrigatedTrial();
    const eco = state.ecology!;
    reject(state, 'cook', 'eat', 'harvest', 'collectHoney', 'collectSap', 'buildApiary');
    act(state, 'plant', 'compost');
    reject(state, 'plant', 'compost', 'compostWood');
    advanceRecovery(state, 80);
    expect(eco.field).toMatchObject({ growthTicks: 0, compostTicks: 120 });
    expect(isEcologyActive(eco)).toBe(false);
    act(state, 'water', 'tapMaple');
    expect(isEcologyActive(eco)).toBe(true);
    advanceRecovery(state, 45);
    expect(eco.field).toMatchObject({ stage: 'bloom', pollinationTicks: 0 });
    advanceRecovery(state, 39);
    expect(eco.apiary).toMatchObject({ honey: 0, forageTicks: 39 });
    stepRecovery(state);
    expect(eco.apiary.honey).toBe(1);
    advanceRecovery(state, 100);
    expect(eco.field).toMatchObject({
      stage: 'growing', growthTicks: 100, moistureMl: 0, compostTicks: 20, pollinationTicks: 50,
    });
    expect(eco.maple.sapMl).toBe(600);
    expect(eco.ledger.sapProducedMl).toBe(600);
    expect(isEcologyActive(eco)).toBe(false);
    act(state, 'water');
    advanceRecovery(state, 20);
    expect(eco.field.stage).toBe('mature');
    act(state, 'harvest', 'collectHoney', 'collectSap');
    expect(eco.stock).toMatchObject({ grain: 3, seed: 4, honey: 1, sapMl: 600, residue: 1 });
    expect(eco.field.moistureMl).toBe(800);
    expect(eco.ledger).toMatchObject({ thrivingHarvests: 1, pollinatedHarvests: 0, waterUsedMl: 1200 });
    act(state, 'cook', 'eat');
    expect(eco.stock).toMatchObject({ grain: 1, sapMl: 400, honey: 0, ration: 0 });
    expect(eco.buffTicks).toBe(900);
    reject(state, 'eat', 'cook', 'harvest');
    const before = cloneSnapshot(state);
    advanceRecovery(state, 40, { paused: true });
    expect(state).toEqual(before);
    advanceRecovery(state, 899);
    expect(eco.buffTicks).toBe(1);
    stepRecovery(state);
    expect(eco.buffTicks).toBe(0);
    expect(validateSnapshot(state)).toEqual({ valid: true });
  });

  it('uses collected S2 materials for a single apiary, preserving machine deposits and pollination yield', () => {
    const state = createIrrigatedTrial();
    const factory = state.factory!;
    const eco = state.ecology!;
    deployStarterLine(factory, true);
    advanceRecovery(state, 480);
    const { fe, roadBrick } = collectFactoryToBag(state);
    expect(fe).toBeGreaterThanOrEqual(3);
    expect(roadBrick).toBeGreaterThanOrEqual(1);
    const belt = placeMachine(factory, 'belt', 11, 11, 0, { bag: state.bag });
    expect(belt.ok).toBe(true);
    expect(validateSnapshot(state)).toEqual({ valid: true });
    expect(dismantleMachine(factory, belt.machine!.id, state.bag).ok).toBe(true);
    act(state, 'buildApiary', 'plant', 'water', 'water', 'compost');
    reject(state, 'buildApiary', 'water');
    expect(countInInventory(state.bag, 'fe')).toBe(fe - 2);
    expect(countInInventory(state.bag, 'roadBrick')).toBe(roadBrick - 1);
    advanceRecovery(state, 120);
    expect(eco.field.pollinationTicks).toBe(100);
    expect(eco.apiary.honey).toBe(3);
    act(state, 'harvest', 'collectHoney');
    expect(eco.stock).toMatchObject({ grain: 5, honey: 3 });
    expect(eco.ledger.pollinatedHarvests).toBe(1);
    expect(validateSnapshot(state)).toEqual({ valid: true });
  });

  it('empties the bucket only once on felling, regrows from one seed, and uses wood across two crops', () => {
    const state = createIrrigatedTrial();
    const eco = state.ecology!;
    act(state, 'tapMaple');
    advanceRecovery(state, 20);
    act(state, 'fellMaple');
    expect(eco.stock).toMatchObject({ wood: 3, sapMl: 200, mapleSeed: 1 });
    expect(eco.maple).toMatchObject({ stage: 'felled', tapped: false, sapMl: 0 });
    reject(state, 'fellMaple', 'collectSap', 'tapMaple');
    act(state, 'replantMaple', 'compostWood', 'plant', 'water', 'water');
    advanceRecovery(state, 120);
    act(state, 'harvest', 'plant', 'water');
    expect(eco.field.compostTicks).toBe(120);
    advanceRecovery(state, 59);
    reject(state, 'tapMaple', 'fellMaple', 'replantMaple');
    stepRecovery(state);
    expect(eco.maple).toMatchObject({ stage: 'mature', growthTicks: 0, tapped: false });
    act(state, 'tapMaple');
    advanceRecovery(state, 60);
    act(state, 'harvest', 'collectSap');
    expect(eco.stock).toMatchObject({ wood: 2, mapleSeed: 0, sapMl: 800, grain: 6 });
    expect(eco.ledger).toMatchObject({ thrivingHarvests: 2, woodComposted: 1, seedBagsOpened: 1 });
    expect(validateSnapshot(state)).toEqual({ valid: true });
  });

  it('runs the spring for 30 unpaused ticks, books 3 L on completion and reserves tank headroom', () => {
    const state = createIrrigatedTrial();
    const eco = state.ecology!;
    act(state, 'refillWater');
    reject(state, 'refillWater');
    advanceRecovery(state, 29);
    advanceRecovery(state, 50, { paused: true });
    expect(state.tank.waterMl).toBe(20000);
    expect(eco.refillTicks).toBe(1);
    expect(eco.ledger.springRefilledMl).toBe(0);
    stepRecovery(state);
    expect(state.tank.waterMl).toBe(23000);
    expect(eco.ledger.springRefilledMl).toBe(3000);
    for (let i = 0; i < 2; i++) {
      act(state, 'refillWater');
      advanceRecovery(state, 30);
    }
    reject(state, 'refillWater');
    expect(state.tank.waterMl).toBe(29000);
    act(state, 'water', 'water');
    expect(state.seedbed).toMatchObject({ stage: 2, waterMl: 8000 });
    advanceRecovery(state, 20);
    act(state, 'refillWater');
    advanceRecovery(state, 30);
    expect(state.tank.waterMl).toBe(30000);
    expect(eco.ledger.springRefilledMl).toBe(12000);
    expect(validateSnapshot(state)).toEqual({ valid: true });
  });

  it('keeps the yard and a rainy outlying plot on one clock with distinct water and stock ledgers', () => {
    const state = createIrrigatedTrial();
    const camp = state.homestead = newHomestead();
    const feet = { x: 61, y: 0, z: 28 };
    expect(place(camp, 'plot', { ...feet, x: 63, turn: 0 }, feet)).toBe('');
    deployStarterLine(state.factory!, true);
    act(state, 'plant', 'fellMaple');
    advanceRecovery(state, 120, { raining: true });
    expect(camp.pieces[0].growth).toBe(120);
    expect(camp.ledger.consumedMl).toBe(600);
    expect(state.ecology!.field.growthTicks).toBe(0);
    act(state, 'water', 'water');
    advanceRecovery(state, 360);
    act(state, 'harvest');
    collectFactoryToBag(state);
    for (const item of ['wood', 'grain', 'fe', 'roadBrick'] as const) {
      transfer(state, item);
      expect(camp.ledger.transfers[item]).toBe(1);
      expect(validateSnapshot(state)).toEqual({ valid: true });
    }
    act(state, 'buildApiary');
    expect(validateSnapshot(state)).toEqual({ valid: true });
    camp.ledger.transfers.wood++;
    expect(validateSnapshot(state).valid).toBe(false);
  });

  it('counts external stock transfers once without fabricating compost, meal or hive actions', () => {
    const state = createIrrigatedTrial();
    const eco = state.ecology!;
    deployStarterLine(state.factory!, true);
    act(state, 'plant', 'water', 'water', 'tapMaple');
    advanceRecovery(state, 480);
    act(state, 'harvest', 'fellMaple', 'collectHoney', 'cook');
    const moved = collectFactoryToBag(state);
    const before = cloneSnapshot(state);
    for (const qty of [0, -1, 0.5, Infinity, Number.NaN, 1e6]) {
      expect(consumeEcologyStock(state, 'wood', qty)).toBe(false);
      expect(consumeIndustrialStock(state, 'fe', qty)).toBe(false);
    }
    expect(state).toEqual(before);
    expect(consumeEcologyStock(state, 'wood', 2)).toBe(true);
    expect(consumeEcologyStock(state, 'residue')).toBe(true);
    expect(consumeEcologyStock(state, 'ration')).toBe(true);
    expect(consumeIndustrialStock(state, 'fe')).toBe(true);
    expect(consumeIndustrialStock(state, 'roadBrick')).toBe(true);
    expect(eco.ledger.transferred).toEqual({ wood: 2, residue: 1, ration: 1 });
    expect(eco.ledger).toMatchObject({ rationsUsed: 0, woodComposted: 0, composted: 0 });
    expect(state.ledger.transferred).toEqual({ fe: 1, roadBrick: 1 });
    expect(eco.apiary.built).toBe(false);
    expect(countInInventory(state.bag, 'fe')).toBe(moved.fe - 1);
    expect(countInInventory(state.bag, 'roadBrick')).toBe(moved.roadBrick - 1);
    expect(verifyConservation(state)).toEqual({ ok: true, errors: [] });
    eco.ledger.transferred!.wood = 1;
    expect(verifyConservation(state).ok).toBe(false);
  });
});
