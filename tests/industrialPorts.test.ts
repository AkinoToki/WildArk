import { describe, expect, it } from 'vitest';
import { moveStock, saveRoute } from '../src/recovery/sim/distribution';
import { advanceRecovery, collectFactoryToBag, verifyConservation } from '../src/recovery/sim/engine';
import {
  deployStarterLine,
  deployTwinLines,
  dismantleMachine,
  machineAt,
  placeMachine,
  toggleFactoryLine,
  verifyFactoryConservation,
} from '../src/recovery/sim/factory';
import { deliverOre, transfer } from '../src/recovery/sim/fieldTrade';
import { newHomestead, stations, useStation } from '../src/recovery/sim/homestead';
import { feedMill, industrialPorts, takeOutput } from '../src/recovery/sim/industrialPorts';
import type { RecoverySnapshot } from '../src/recovery/sim/types';
import { createIrrigatedTrial, RecoveryStore, validateSnapshot } from '../src/recovery/storage/store';

const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value));

function yard(ticks = 0, single = false) {
  const s = createIrrigatedTrial();
  s.homestead = newHomestead();
  if (single) deployStarterLine(s.factory!, true);
  else deployTwinLines(s.factory!);
  advanceRecovery(s, ticks);
  return s;
}

function check(s: RecoverySnapshot) {
  expect(verifyFactoryConservation(s.factory!)).toEqual({ ok: true, errors: [] });
  expect(verifyConservation(s)).toEqual({ ok: true, errors: [] });
  expect(validateSnapshot(s).valid).toBe(true);
}

function reload(s: RecoverySnapshot) {
  check(s);
  const store = new RecoveryStore(null);
  const read = store.importJson(store.exportJson(s));
  expect(read.ok).toBe(true);
  return read.snapshot!;
}

const port = (s: RecoverySnapshot, id: string) => industrialPorts(s).find((p) => p.id === id)!;

// Model the shipment straight into the field pack. Only ore accepted by a
// hopper leaves the pack, so both sides of each transfer can be audited.
function receive(s: RecoverySnapshot, id: string, item: 'metal' | 'brick', amount: number) {
  const prior = copy(s.homestead!.cargo);
  expect(takeOutput(s, id, item, amount)).toBe(true);
  expect(s.homestead!.cargo).toEqual(prior);
  s.homestead!.cargo[item] += amount;
  check(s);
}

function deliver(s: RecoverySnapshot, id: string, amount: number) {
  const prior = copy(s.homestead!.cargo);
  expect(prior.ore).toBeGreaterThanOrEqual(amount);
  const accepted = feedMill(s, id, amount);
  expect(s.homestead!.cargo).toEqual(prior);
  s.homestead!.cargo.ore -= accepted;
  check(s);
  return accepted;
}

function legacy(ticks: number) {
  const s = yard(ticks, true);
  const f = s.factory!;
  // Preserve all actual historical quantities and escrow, omitting only the
  // post-S3 location data and replenishment field.
  delete f.storage;
  delete f.stats.replenishedOre;
  for (const m of f.machines) {
    delete m.stock;
    delete m.waterMl;
    delete m.batchWater;
  }
  check(s);
  expect(deployTwinLines(f)).toBe(12);
  return s;
}

describe('Industrial distribution ports', () => {
  it('projects per-cell stock at the physical machine centers without exposing live objects', () => {
    const s = yard(600);
    const before = copy(s);
    const ports = industrialPorts(s);
    expect(ports).toHaveLength(4);
    expect(ports.map((p) => p.id).sort()).toEqual(['mill:3:2', 'mill:3:8', 'out:9:2', 'out:9:8']);
    expect(port(s, 'out:9:2')).toMatchObject({
      kind: 'output',
      name: expect.stringMatching(/北线.*X10 Z3/),
      at: { x: 47.5, y: 0, z: -9.5 },
      stock: { metal: 28, brick: 3 },
    });
    expect(port(s, 'mill:3:8')).toMatchObject({
      kind: 'mill',
      name: expect.stringMatching(/南线.*X4 Z9/),
      at: { x: 41.5, y: 0, z: -3.5 },
      stock: { ore: machineAt(s.factory!, 3, 8)!.stock?.feOre ?? 0 },
    });
    ports[0].at.x = -500;
    ports[0].stock.ore = 77;
    expect(s).toEqual(before);
    check(s);
  });

  it('matches manual bin pickup and conversion while leaving the bag and other line untouched', () => {
    const s = yard(600);
    const manual = copy(s);
    const bag = copy(s.bag);
    const south = port(s, 'out:9:8');
    const moved = collectFactoryToBag(manual, 'loan:wash');
    for (let i = 0; i < moved.fe; i++) transfer(manual, 'fe');
    for (let i = 0; i < moved.roadBrick; i++) transfer(manual, 'roadBrick');
    check(manual);
    receive(s, 'out:9:2', 'metal', 2 * moved.fe);
    receive(s, 'out:9:2', 'brick', moved.roadBrick);
    expect(s.bag).toEqual(bag);
    expect(s.ledger).toEqual(manual.ledger);
    expect(s.homestead).toEqual(manual.homestead);
    expect(s.factory!.stats).toEqual(manual.factory!.stats);
    expect(s.factory!.buffers).toEqual(manual.factory!.buffers);
    expect(port(s, 'out:9:8')).toEqual(south);
    expect(port(s, 'out:9:2').stock).toEqual({ metal: 0, brick: 0 });
    const restored = reload(s);
    expect(takeOutput(restored, 'out:9:2', 'metal', 2)).toBe(false);
    receive(restored, 'out:9:8', 'metal', 2);
    expect(port(restored, 'out:9:8').stock.metal).toBe(south.stock.metal! - 2);
  });

  it('refuses malformed, overdrawn or mismatched shipments as a single no-op', () => {
    const s = yard(600);
    const before = copy(s);
    for (const quantity of [0, -2, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
      expect(takeOutput(s, 'out:9:2', 'brick', quantity)).toBe(false);
      expect(feedMill(s, 'mill:3:2', quantity)).toBe(0);
    }
    expect(takeOutput(s, 'out:9:2', 'metal', 3)).toBe(false);
    expect(takeOutput(s, 'out:9:2', 'metal', 30)).toBe(false);
    expect(takeOutput(s, 'out:9:2', 'brick', 4)).toBe(false);
    expect(takeOutput(s, 'out:9:2', 'ore', 1)).toBe(false);
    expect(takeOutput(s, 'mill:3:2', 'metal', 2)).toBe(false);
    expect(takeOutput(s, 'out:09:2', 'metal', 2)).toBe(false);
    expect(feedMill(s, 'out:9:2', 1)).toBe(0);
    expect(feedMill(s, 'mill:3:2:other', 1)).toBe(0);
    expect(s).toEqual(before);
  });

  it('feeds only the selected hopper and converts delivered ore into real products without a seam draw', () => {
    const s = yard();
    const f = s.factory!;
    const h = s.homestead!;
    for (const m of f.machines) if (m.kind === 'drill') m.enabled = false;
    useStation(h, 2, stations[2]);
    expect(h.cargo.ore).toBe(8);
    expect(deliver(s, 'mill:3:8', 8)).toBe(2);
    expect(deliver(s, 'mill:3:8', 6)).toBe(0);
    expect(port(s, 'mill:3:2').stock.ore).toBe(0);
    expect(port(s, 'mill:3:8').stock.ore).toBe(2);
    advanceRecovery(s, 1);
    expect(machineAt(f, 3, 8)!.escrow).toEqual({ feOre: 1 });
    expect(deliver(s, 'mill:3:8', 6)).toBe(1);
    expect(machineAt(f, 3, 8)!.escrow).toEqual({ feOre: 1 });
    expect(h.cargo.ore).toBe(5);
    expect(h.ledger.sentOre).toBe(3);
    expect(f.stats).toMatchObject({ extractedOre: 3, replenishedOre: 3 });
    const restored = reload(s);
    advanceRecovery(restored, 240);
    expect(port(restored, 'out:9:8').stock).toEqual({ metal: 12, brick: 1 });
    expect(port(restored, 'out:9:2').stock).toEqual({ metal: 0, brick: 0 });
    expect(restored.factory).toMatchObject({
      sampleSeamRemaining: 30,
      branchIronRemaining: 12,
      seamMode: 'sample',
      stats: { extractedOre: 3, washedTailings: 3 },
    });
    receive(restored, 'out:9:8', 'metal', 4);
    receive(restored, 'out:9:8', 'brick', 1);
    expect(restored.homestead!.ledger.transfers).toMatchObject({ fe: 2, roadBrick: 1 });
  });

  it('unloads a real regional flight only when the selected line resumes and exports its first ingot', () => {
    const s = yard();
    const h = s.homestead!;
    for (const m of s.factory!.machines) if (m.kind === 'drill') m.enabled = false;
    useStation(h, 2, stations[2]);
    expect(moveStock(s, stations[2], 'post:cloud', 'ore', 6, true).ok).toBe(true);
    const single = { via: [], repeat: false, reserve: 0 };
    expect(
      saveRoute(s, { ...single, from: 'post:cloud', to: 'mill:3:8', item: 'ore', batch: 6, target: 6 }).ok,
    ).toBe(true);
    expect(
      saveRoute(s, { ...single, from: 'out:9:8', to: 'depot', item: 'metal', batch: 2, target: 2 }).ok,
    ).toBe(true);
    advanceRecovery(s, 1);
    const inbound = h.distribution!.routes[0].flight!;
    expect(inbound.amount).toBe(6);
    toggleFactoryLine(s.factory!, 'loan2:wash');
    advanceRecovery(s, inbound.duration);
    expect(h.distribution!.stores['mill:3:8']).toEqual({ ore: 6 });
    expect(port(s, 'mill:3:8').stock.ore).toBe(0);
    const restored = reload(s);
    toggleFactoryLine(restored.factory!, 'loan2:wash');
    advanceRecovery(restored, 1);
    const net = restored.homestead!.distribution!;
    expect(net.stores['mill:3:8']).toEqual({ ore: 4 });
    expect(port(restored, 'mill:3:8').stock.ore).toBe(2);
    advanceRecovery(restored, 500);
    expect(net.stores['mill:3:8']).toBeUndefined();
    expect(net.stores.depot).toEqual({ metal: 2 });
    expect(port(restored, 'out:9:8').stock.metal).toBe(22);
    expect(port(restored, 'out:9:2').stock.metal).toBe(0);
    expect(restored.homestead!.ledger).toMatchObject({ sentOre: 6, transfers: { fe: 1 } });
    check(restored);
    expect(moveStock(restored, { x: 53.48, y: 0, z: 1.32 }, 'depot', 'metal', 2, false).ok).toBe(true);
    expect(restored.homestead!.cargo.metal).toBe(5);
    check(restored);
  });

  it('keeps previous branch deliveries and drill escrow intact when topping up one hopper', () => {
    const s = yard();
    const f = s.factory!,
      h = s.homestead!;
    f.seamMode = 'branch';
    advanceRecovery(s, 1);
    useStation(h, 2, stations[2]);
    deliverOre(s, { x: 53, y: 0, z: 1 });
    expect(f.branchIronRemaining).toBe(12);
    expect(h.ledger.sentOre).toBe(2);
    expect(deliver(s, 'mill:3:2', 6)).toBe(2);
    expect(f.seamMode).toBe('branch');
    expect(f.branchIronRemaining).toBe(12);
    expect(f.stats).toMatchObject({ replenishedOre: 4, extractedOre: 4 });
    expect(h.ledger.sentOre).toBe(4);
    expect(machineAt(f, 1, 2)!.escrow).toEqual({ feOre: 1 });
    expect(port(s, 'mill:3:8').stock.ore).toBe(0);
    const restored = reload(s);
    advanceRecovery(restored, 80);
    check(restored);
  });

  it('blocks paused, disabled and locked endpoints, including a device newly joined to a paused line', () => {
    const s = yard(450);
    const f = s.factory!;
    const refuse = (state: RecoverySnapshot) => {
      const before = copy(state);
      expect(takeOutput(state, 'out:9:2', 'metal', 2)).toBe(false);
      expect(feedMill(state, 'mill:3:2', 1)).toBe(0);
      expect(state).toEqual(before);
    };
    toggleFactoryLine(f, 'loan:wash');
    expect(port(s, 'out:9:2').blocked).toContain('暂停');
    expect(port(s, 'mill:3:2').blocked).toContain('暂停');
    expect(port(s, 'mill:3:8').blocked).toBeUndefined();
    refuse(s);
    receive(s, 'out:9:8', 'metal', 2);
    const rebuilt = copy(s);
    dismantleMachine(rebuilt.factory!, 'loan:outBin');
    placeMachine(rebuilt.factory!, 'outBin', 9, 2, 90, { loaned: true, id: 'loan:outBin' });
    expect(port(rebuilt, 'out:9:2').blocked).toContain('暂停');
    refuse(rebuilt);
    toggleFactoryLine(f, 'loan:wash');
    machineAt(f, 3, 2)!.enabled = machineAt(f, 9, 2)!.enabled = false;
    expect(port(s, 'mill:3:2').blocked).toContain('停机');
    refuse(s);
    f.unlocked = false;
    expect(port(s, 'out:9:2').blocked).toContain('通水');
    refuse(s);
    delete s.factory;
    expect(industrialPorts(s)).toEqual([]);
    refuse(s);
  });

  it('does not expose parked stock or redirect a missing endpoint to a reused machine ID', () => {
    const s = yard(400);
    const f = s.factory!;
    const stock = port(s, 'out:9:2').stock;
    expect(stock.metal).toBeGreaterThan(0);
    dismantleMachine(f, 'loan:outBin');
    dismantleMachine(f, 'loan:mill');
    expect(port(s, 'out:9:2')).toBeUndefined();
    expect(port(s, 'mill:3:2')).toBeUndefined();
    expect(takeOutput(s, 'out:9:2', 'metal', 2)).toBe(false);
    expect(feedMill(s, 'mill:3:2', 1)).toBe(0);
    placeMachine(f, 'outBin', 11, 11, 90, { loaned: true, id: 'loan:outBin' });
    expect(port(s, 'out:11:11').stock).toEqual({ metal: 0, brick: 0 });
    expect(takeOutput(s, 'out:11:11', 'brick', 1)).toBe(false);
    dismantleMachine(f, 'loan:outBin');
    placeMachine(f, 'outBin', 9, 2, 90, { loaned: true, id: 'loan:outBin' });
    expect(port(s, 'out:9:2').stock).toEqual(stock);
    receive(s, 'out:9:2', 'metal', 2);
  });

  it('previews S3 pooled stock once, migrates only on success and cannot borrow from the oldest bin', () => {
    const s = legacy(380);
    const before = copy(s);
    const stock = port(s, 'out:9:5').stock;
    expect(stock.metal).toBeGreaterThan(0);
    expect(stock.metal).toBe(s.factory!.buffers.fe * 2);
    expect(port(s, 'out:9:10').stock.metal).toBe(0);
    expect(takeOutput(s, 'out:9:10', 'metal', 2)).toBe(false);
    expect(s).toEqual(before);
    receive(s, 'out:9:5', 'metal', 2);
    expect(s.factory!.storage).toBeDefined();
    const restored = reload(s);
    expect(port(restored, 'out:9:5').stock.metal).toBe(stock.metal! - 2);
    expect(port(restored, 'out:9:10').stock.metal).toBe(0);
  });

  it('respects a legacy mill input already waiting when the first shipment arrives', () => {
    const s = legacy(40);
    useStation(s.homestead!, 1, stations[1]);
    expect(port(s, 'mill:3:5').stock.ore).toBe(1);
    expect(port(s, 'mill:3:10').stock.ore).toBe(0);
    expect(s.factory!.storage).toBeUndefined();
    expect(deliver(s, 'mill:3:5', 4)).toBe(1);
    expect(deliver(s, 'mill:3:10', 3)).toBe(2);
    expect(s.factory!.buffers.feOre).toBe(4);
    expect(s.homestead!.cargo.ore).toBe(1);
    const restored = reload(s);
    expect(port(restored, 'mill:3:5').stock.ore).toBe(2);
    expect(port(restored, 'mill:3:10').stock.ore).toBe(2);
  });
});
