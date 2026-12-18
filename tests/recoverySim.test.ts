import { describe, expect, it } from 'vitest';
import {
  advanceEpochForReset,
  advanceRecovery,
  cloneSnapshot,
  collectBenchOutput,
  collectDrop,
  collectRecoveryBox,
  crankBattery,
  createRecoveryWorld,
  installPumpKits,
  observeFracture,
  queueMissingForPump,
  queueRecipe,
  relocateDropsToRecoveryBox,
  stepRecovery,
  toggleBatterySwitch,
  toggleBenchPause,
  togglePipeConnection,
  togglePumpPower,
  togglePumpValve,
  verifyConservation,
} from '../src/recovery/sim/engine';
import { addItemPartial, countInInventory } from '../src/recovery/sim/inventory';
import { fnv1a32, resolveStarterLayout } from '../src/recovery/sim/seed';
import type { AnchorCandidate, RecoverySnapshot } from '../src/recovery/sim/types';

function mineAllStarterVeins(state: RecoverySnapshot) {
  for (const vein of state.veins) {
    const drop = observeFracture(state, {
      receiptId: `r:${vein.veinId}`,
      veinId: vein.veinId,
      epoch: vein.epoch,
      fractured: true,
      silent: false,
      units: vein.originalUnits,
      position: vein.position,
      reason: 'cryo_kinetic',
    });
    expect(drop).not.toBeNull();
    const res = collectDrop(state, drop!.dropId);
    expect(res.collected).toBe(vein.originalUnits);
    expect(res.remaining).toBe(0);
  }
  expect(verifyConservation(state)).toEqual({ ok: true, errors: [] });
}

function runToKitCompletion(state: RecoverySnapshot) {
  const queued = queueMissingForPump(state);
  expect(queued).toBe(14); // 8 fe + 4 cu + 2 kit
  advanceRecovery(state, 320);
  expect(state.bench.activeJob).toBeNull();
  expect(state.bench.queue).toEqual([]);
  expect(state.bench.output.kit).toBe(2);
  const moved = collectBenchOutput(state);
  expect(moved.kit).toBe(2);
  expect(installPumpKits(state)).toBe(2);
  togglePumpPower(state, true);
  togglePumpValve(state, true);
  togglePipeConnection(state, true);
  expect(verifyConservation(state)).toEqual({ ok: true, errors: [] });
}

describe('A02: deterministic starter deposit layout', () => {
  it('places 3 unique deposits across 1,000 seeds regardless of anchor enumeration order', () => {
    const anchors: AnchorCandidate[] = 'ABCDEFGH'.split('').map((id, i) => ({
      id,
      x: 50 + i,
      y: 1,
      z: -10,
      ok: id !== 'C' && id !== 'F',
    }));
    const uniqueLayouts = new Set<string>();

    for (let seed = 0; seed < 1000; seed++) {
      const forward = resolveStarterLayout(seed, anchors, undefined, ['A', 'B', 'D']);
      const reversed = resolveStarterLayout(seed, [...anchors].reverse(), undefined, ['A', 'B', 'D']);
      expect(forward).not.toBeNull();
      expect(forward!.usedFallback).toBe(false);
      expect(forward!.placements.map((p) => [p.deposit.id, p.anchor.id])).toEqual(
        reversed!.placements.map((p) => [p.deposit.id, p.anchor.id])
      );
      const chosenIds = forward!.placements.map((p) => p.anchor.id);
      expect(new Set(chosenIds).size).toBe(3);
      expect(chosenIds.every((id) => id !== 'C' && id !== 'F')).toBe(true);
      uniqueLayouts.add(JSON.stringify(chosenIds));
    }
    expect(uniqueLayouts.size).toBeGreaterThan(10);
    expect(fnv1a32('1|0|service|a|A')).toBeGreaterThan(0);
  });

  it('falls back as a whole group when candidates are insufficient, and fails cleanly when fallback is blocked', () => {
    const anchors: AnchorCandidate[] = [
      { id: 'f1', x: 50, y: 1, z: -8, ok: true },
      { id: 'f2', x: 52, y: 1, z: -12, ok: true },
      { id: 'f3', x: 54, y: 1, z: -8, ok: false },
    ];
    expect(resolveStarterLayout(42, anchors, undefined, ['f1', 'f2', 'f3'])).toBeNull();

    anchors[2].ok = true;
    const ok = resolveStarterLayout(42, anchors, undefined, ['f1', 'f2', 'f3']);
    expect(ok).not.toBeNull();
    expect(ok!.placements).toHaveLength(3);
  });
});

describe('A04: vein ledger, idempotency, full bag, and shared reserve', () => {
  it('only pays once on real non-silent fracture matching active epoch', () => {
    const state = createRecoveryWorld({ seed: 7 });
    const vein = state.veins[0];

    // Rejected cases: not fractured, silent removal, unregistered wall, wrong epoch
    expect(
      observeFracture(state, {
        receiptId: 'bad1',
        veinId: vein.veinId,
        epoch: vein.epoch,
        fractured: false,
        silent: false,
        units: 4,
        position: vein.position,
        reason: 'brittle',
      })
    ).toBeNull();
    expect(
      observeFracture(state, {
        receiptId: 'bad2',
        veinId: vein.veinId,
        epoch: vein.epoch,
        fractured: true,
        silent: true,
        units: 4,
        position: vein.position,
        reason: 'brittle',
      })
    ).toBeNull();
    expect(
      observeFracture(state, {
        receiptId: 'bad3',
        veinId: 'rift.wall',
        epoch: 1,
        fractured: true,
        silent: false,
        units: 4,
        position: { x: 0, y: 1.9, z: -27 },
        reason: 'explosion',
      })
    ).toBeNull();
    expect(
      observeFracture(state, {
        receiptId: 'bad4',
        veinId: vein.veinId,
        epoch: vein.epoch + 1,
        fractured: true,
        silent: false,
        units: 4,
        position: vein.position,
        reason: 'impact',
      })
    ).toBeNull();

    // Valid first fracture
    const drop = observeFracture(state, {
      receiptId: 'ok1',
      veinId: vein.veinId,
      epoch: vein.epoch,
      fractured: true,
      silent: false,
      units: 4,
      position: vein.position,
      reason: 'cryo_kinetic',
    });
    expect(drop?.qty).toBe(4);
    expect(vein.remainingUnits).toBe(0);

    // Duplicate receipt or second fracture after reload/reset pays nothing
    expect(
      observeFracture(state, {
        receiptId: 'ok1',
        veinId: vein.veinId,
        epoch: vein.epoch,
        fractured: true,
        silent: false,
        units: 4,
        position: vein.position,
        reason: 'cryo_kinetic',
      })
    ).toBeNull();

    advanceEpochForReset(state);
    expect(vein.remainingUnits).toBe(0);
    expect(
      observeFracture(state, {
        receiptId: 'ok2',
        veinId: vein.veinId,
        epoch: vein.epoch,
        fractured: true,
        silent: false,
        units: 4,
        position: vein.position,
        reason: 'impact',
      })
    ).toBeNull();
    expect(verifyConservation(state)).toEqual({ ok: true, errors: [] });
  });

  it('enforces shared reserve across terrain cuts and cave fracture, and recovers full-bag drops', () => {
    const state = createRecoveryWorld({ seed: 11, bagSlots: 1, bagStackMax: 2 });
    const copper = state.veins.find((v) => v.itemId === 'cuOre')!;

    // Terrain cut claims cell 0 (1 unit)
    const cut1 = observeFracture(state, {
      receiptId: 'cut1',
      veinId: copper.veinId,
      epoch: copper.epoch,
      fractured: true,
      silent: false,
      units: 1,
      position: copper.position,
      reason: 'terrain_cut',
      cellIds: [0],
    });
    expect(cut1?.qty).toBe(1);
    expect(copper.remainingUnits).toBe(3);

    // Switching to cave mode can extract at most the remaining 3 units
    const cave = observeFracture(state, {
      receiptId: 'cave1',
      veinId: copper.veinId,
      epoch: copper.epoch,
      fractured: true,
      silent: false,
      units: 4,
      position: copper.position,
      reason: 'cryo_kinetic',
    });
    expect(cave?.qty).toBe(3);
    expect(copper.remainingUnits).toBe(0);

    // Collect into tiny 2-unit bag -> 2 collected, 2 still pending
    expect(collectDrop(state, cut1!.dropId)).toEqual({ collected: 1, remaining: 0, itemId: 'cuOre' });
    expect(collectDrop(state, cave!.dropId)).toEqual({ collected: 1, remaining: 2, itemId: 'cuOre' });
    expect(countInInventory(state.bag, 'cuOre')).toBe(2);
    expect(state.pendingDrops).toHaveLength(1);
    expect(state.pendingDrops[0].qty).toBe(2);

    // Relocate remaining unreachable drop to recovery box and reclaim after freeing space
    expect(relocateDropsToRecoveryBox(state)).toBe(1);
    expect(state.pendingDrops[0].inRecoveryBox).toBe(true);
    state.bag.maxSlots = 4;
    state.bag.slots.push(null, null, null);
    expect(collectRecoveryBox(state)).toBe(2);
    expect(countInInventory(state.bag, 'cuOre')).toBe(4);
    expect(state.pendingDrops).toHaveLength(0);
    expect(verifyConservation(state)).toEqual({ ok: true, errors: [] });
  });
});

describe('A05: exact 320-tick crafting + 100-tick irrigation budget', () => {
  it('hits 9.9 L at step 419 (not done) and 10.0 L at step 420 with 16,000 J left and single reward', () => {
    const state = createRecoveryWorld({ seed: 202607 });
    mineAllStarterVeins(state);
    expect(countInInventory(state.bag, 'feOre')).toBe(8);
    expect(countInInventory(state.bag, 'cuOre')).toBe(4);

    runToKitCompletion(state);
    expect(state.header.tick).toBe(320);
    expect(state.battery.energyJ).toBe(180000 - 144000);

    advanceRecovery(state, 99);
    expect(state.header.tick).toBe(419);
    expect(state.seedbed.waterMl).toBe(9900);
    expect(state.rewards.firstIrrigation).toBe(false);
    expect(state.rewards.unlocks).toEqual([]);

    const finalStep = stepRecovery(state);
    expect(state.header.tick).toBe(420);
    expect(finalStep.firstIrrigationTriggered).toBe(true);
    expect(state.seedbed.waterMl).toBe(10000);
    expect(state.tank.waterMl).toBe(20000);
    expect(state.battery.energyJ).toBe(16000);
    expect(state.battery.totalSpentJ).toBe(164000);
    expect(state.rewards.firstIrrigation).toBe(true);
    expect(state.rewards.unlocks).toContain('seeding_blueprint');
    expect(countInInventory(state.bag, 'flowerSeedBag')).toBe(1);

    // Extra ticks after full do not drain battery or double-grant rewards
    const extra = advanceRecovery(state, 50);
    expect(extra.every((r) => r.pumpedMl === 0 && r.energySpentJ === 0 && !r.firstIrrigationTriggered)).toBe(true);
    expect(state.battery.energyJ).toBe(16000);
    expect(countInInventory(state.bag, 'flowerSeedBag')).toBe(1);
    expect(verifyConservation(state)).toEqual({ ok: true, errors: [] });
  });

  it('reproduces identical final state across all 421 single-snapshot reload boundaries', () => {
    const golden = createRecoveryWorld({ seed: 202607 });
    mineAllStarterVeins(golden);
    runToKitCompletion(golden);
    advanceRecovery(golden, 100);

    for (let cut = 0; cut <= 420; cut++) {
      const s = createRecoveryWorld({ seed: 202607 });
      mineAllStarterVeins(s);
      queueMissingForPump(s);

      if (cut <= 320) {
        advanceRecovery(s, cut);
        const reloaded = cloneSnapshot(s);
        advanceRecovery(reloaded, 320 - cut);
        collectBenchOutput(reloaded);
        installPumpKits(reloaded);
        togglePumpPower(reloaded, true);
        togglePumpValve(reloaded, true);
        togglePipeConnection(reloaded, true);
        advanceRecovery(reloaded, 100);
        expect(reloaded.seedbed.waterMl).toBe(golden.seedbed.waterMl);
        expect(reloaded.battery.energyJ).toBe(golden.battery.energyJ);
        expect(reloaded.rewards.firstIrrigation).toBe(true);
        expect(verifyConservation(reloaded)).toEqual({ ok: true, errors: [] });
      } else {
        advanceRecovery(s, 320);
        collectBenchOutput(s);
        installPumpKits(s);
        togglePumpPower(s, true);
        togglePumpValve(s, true);
        togglePipeConnection(s, true);
        advanceRecovery(s, cut - 320);
        const reloaded = cloneSnapshot(s);
        advanceRecovery(reloaded, 420 - cut);
        expect(reloaded.seedbed.waterMl).toBe(golden.seedbed.waterMl);
        expect(reloaded.battery.energyJ).toBe(golden.battery.energyJ);
        expect(reloaded.rewards.firstIrrigation).toBe(true);
        expect(verifyConservation(reloaded)).toEqual({ ok: true, errors: [] });
      }
    }
  });
});

describe('A06 & A07: faults, mid-job reload at step 17, hand-crank from zero, dry/cut pipe', () => {
  it('preserves WIP at step 17 across pause, power loss, blocked output, and reload without duplicating inputs', () => {
    const state = createRecoveryWorld({ seed: 202607 });
    mineAllStarterVeins(state);
    queueMissingForPump(state);

    advanceRecovery(state, 17);
    const snap17 = cloneSnapshot(state);
    expect(snap17.bench.activeJob?.ticksDone).toBe(17);

    // Paused frames do not advance tick or state
    advanceRecovery(state, 100, { paused: true });
    expect(state.header.tick).toBe(17);
    expect(state.bench.activeJob?.ticksDone).toBe(17);

    // Power off and blocked output advance clock but spend 0 J and keep exact WIP
    toggleBatterySwitch(state, false);
    advanceRecovery(state, 50);
    expect(state.bench.lastReason).toBe('POWER_OFF');
    expect(state.battery.energyJ).toBe(snap17.battery.energyJ);

    toggleBatterySwitch(state, true);
    advanceRecovery(state, 50, { blocked: true });
    expect(state.bench.lastReason).toBe('BLOCKED');
    expect(state.battery.energyJ).toBe(snap17.battery.energyJ);

    // Bench pause
    toggleBenchPause(state, true);
    advanceRecovery(state, 20);
    expect(state.bench.lastReason).toBe('PAUSED');
    toggleBenchPause(state, false);

    // Reload mid-job and finish remaining 303 crafting ticks
    const reloaded = cloneSnapshot(state);
    advanceRecovery(reloaded, 303);
    expect(reloaded.bench.activeJob).toBeNull();
    expect(reloaded.bench.output.kit).toBe(2);
    expect(reloaded.battery.energyJ).toBe(180000 - 144000);
    expect(verifyConservation(reloaded)).toEqual({ ok: true, errors: [] });
  });

  it('blocks new batch when bench output tray is full without consuming input or energy', () => {
    const state = createRecoveryWorld({ seed: 202607, benchOutputCap: 2 });
    mineAllStarterVeins(state);
    queueRecipe(state, 'fe', 3);

    advanceRecovery(state, 40); // finishes 2 fe -> output 2/2
    expect(state.bench.output.fe).toBe(2);
    const energyAtFull = state.battery.energyJ;
    const oreAtFull = countInInventory(state.bag, 'feOre');

    advanceRecovery(state, 30);
    expect(state.bench.lastReason).toBe('OUTPUT_FULL');
    expect(state.battery.energyJ).toBe(energyAtFull);
    expect(countInInventory(state.bag, 'feOre')).toBe(oreAtFull);
    expect(state.bench.activeJob).toBeNull();

    // Collect output -> 3rd batch resumes and completes
    collectBenchOutput(state);
    advanceRecovery(state, 20);
    expect(state.bench.output.fe).toBe(1);
    expect(verifyConservation(state)).toEqual({ ok: true, errors: [] });
  });

  it('can finish from 0 J via hand-crank without new ore', () => {
    const state = createRecoveryWorld({ seed: 202607 });
    mineAllStarterVeins(state);
    // Drain initial energy cleanly in ledger for test
    state.battery.totalSpentJ += state.battery.energyJ;
    state.battery.energyJ = 0;

    queueMissingForPump(state);
    advanceRecovery(state, 20);
    expect(state.bench.activeJob).toBeNull();
    expect(state.bench.lastReason).toBe('NO_ENERGY');

    const neededTicks = Math.ceil(164000 / 300); // 547 ticks of 0.1s = 164,100 J
    const added = crankBattery(state, neededTicks);
    expect(added).toBe(164100);

    advanceRecovery(state, 320);
    collectBenchOutput(state);
    installPumpKits(state);
    togglePumpPower(state, true);
    togglePumpValve(state, true);
    advanceRecovery(state, 100);

    expect(state.rewards.firstIrrigation).toBe(true);
    expect(state.battery.energyJ).toBe(100);
    expect(verifyConservation(state)).toEqual({ ok: true, errors: [] });
  });

  it('freezes flow and energy on cut pipe or dry tank and resumes cleanly', () => {
    const state = createRecoveryWorld({ seed: 202607 });
    mineAllStarterVeins(state);
    runToKitCompletion(state);

    // Pump 42 ticks -> 4,200 mL
    advanceRecovery(state, 42);
    expect(state.seedbed.waterMl).toBe(4200);
    const jBeforeCut = state.battery.energyJ;

    // Disconnect pipe
    togglePipeConnection(state, false);
    advanceRecovery(state, 120);
    expect(state.pump.lastReason).toBe('PIPE_DISCONNECTED');
    expect(state.seedbed.waterMl).toBe(4200);
    expect(state.battery.energyJ).toBe(jBeforeCut);

    // Reconnect pipe, but empty tank
    togglePipeConnection(state, true);
    const savedTank = state.tank.waterMl;
    state.tank.waterMl = 0;
    advanceRecovery(state, 80);
    expect(state.pump.lastReason).toBe('SOURCE_DRY');
    expect(state.seedbed.waterMl).toBe(4200);
    expect(state.battery.energyJ).toBe(jBeforeCut);

    // Restore tank and pump remaining 58 ticks
    state.tank.waterMl = savedTank;
    advanceRecovery(state, 58);
    expect(state.seedbed.waterMl).toBe(10000);
    expect(state.rewards.firstIrrigation).toBe(true);
    expect(state.battery.energyJ).toBe(16000);
    expect(verifyConservation(state)).toEqual({ ok: true, errors: [] });
  });

  it('sends first-irrigation seed bag reward to recovery box if player bag is completely full', () => {
    const s2 = createRecoveryWorld({ seed: 202607 });
    mineAllStarterVeins(s2);
    runToKitCompletion(s2);
    advanceRecovery(s2, 99);
    // Fill every slot of bag to test reward safety
    s2.bag.maxSlots = 1;
    s2.bag.slots = [null];
    addItemPartial(s2.bag, 'fe', 20);
    s2.ledger.granted.fe = 20;

    stepRecovery(s2);
    expect(s2.rewards.firstIrrigation).toBe(true);
    expect(s2.pendingDrops.some((d) => d.itemId === 'flowerSeedBag' && d.inRecoveryBox)).toBe(true);
    expect(verifyConservation(s2)).toEqual({ ok: true, errors: [] });
  });
});
