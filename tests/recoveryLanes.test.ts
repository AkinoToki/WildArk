import { describe, expect, it } from 'vitest';
import {
  applyBlueprint, availableLoanIds, collectFactoryOutputs, createFactoryState, deployStarterLine,
  deployTwinLines, dismantleMachine, exportBlueprint, factoryAdvice, factoryLines, isValidFactory,
  machineAt, placeMachine, replenishFactorySeam, stepFactory, toggleFactoryLine,
  verifyFactoryConservation, type FactoryState,
} from '../src/recovery/sim/factory';
import { addItemPartial, createInventory, inventoryTotals } from '../src/recovery/sim/inventory';

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));
function twin() {
  const f = createFactoryState(true);
  expect(deployTwinLines(f)).toBe(24);
  return f;
}
function advance(f: FactoryState, count: number) {
  for (let i = 0; i < count; i++) {
    stepFactory(f);
    if (f.allocatedW > f.sourceW) throw Error('Power budget exceeded');
  }
  expect(verifyFactoryConservation(f)).toEqual({ ok: true, errors: [] });
  expect(isValidFactory(clone(f), true)).toBe(true);
}
function machine(f: FactoryState, id: string) {
  return f.machines.find(m => m.id === id)!;
}

describe('Physical production lines', () => {
  it('distinguishes a healthy starting pump from a disabled one on the next line', () => {
    const f = twin();
    machine(f, 'loan2:waterPump').enabled = false;
    advance(f, 1);
    const [north, south] = factoryLines(f);
    expect(north.diagnosis.code).toBe('NOMINAL');
    expect(north.diagnosis.message).toContain('蓄水');
    expect(south.diagnosis.code).toBe('NO_WATER');
    expect(south.diagnosis.message).toContain('停机');
  });
  it.each([24000, 14000])('shares %i W fairly, with two working presses and deterministic resume', watts => {
    const f = twin();
    f.sourceW = watts;
    advance(f, 267);
    const resumed = clone(f);
    advance(f, 333);
    advance(resumed, 333);
    expect(resumed).toEqual(f);
    const lines = factoryLines(f);
    expect(lines).toHaveLength(2);
    expect(new Set(lines.flatMap(line => line.machineIds)).size).toBe(24);
    expect(lines.map(line => line.id)).toEqual(['loan:wash', 'loan2:wash']);
    for (const line of lines) {
      expect(line.buffers.fe).toBeGreaterThanOrEqual(8);
      expect(line.buffers.roadBrick).toBeGreaterThanOrEqual(2);
    }
    expect(Math.abs(lines[0].buffers.fe - lines[1].buffers.fe)).toBeLessThanOrEqual(2);
    expect(lines[0].allocatedW + lines[1].allocatedW).toBe(f.allocatedW);
    expect(lines[0].requestedW + lines[1].requestedW).toBe(f.requestedW);
    expect(lines[0].waterBufferMl + lines[1].waterBufferMl).toBe(f.waterBufferMl);
  });

  it('pauses a single line across reload, preserving every active job and collecting by line', () => {
    const f = twin();
    advance(f, 420);
    const [north, south] = factoryLines(f);
    expect(toggleFactoryLine(f, north.id)).toBe(true);
    const frozen = clone(f.machines.filter(m => north.machineIds.includes(m.id)));
    expect(frozen.some(m => m.inProgress)).toBe(true);
    const saved = clone(f);
    advance(saved, 120);
    expect(saved.machines.filter(m => north.machineIds.includes(m.id))).toEqual(frozen);
    const [still, active] = factoryLines(saved);
    expect(still).toMatchObject({ paused: true, allocatedW: 0, requestedW: 0, buffers: north.buffers });
    expect(active.buffers.fe).toBeGreaterThan(south.buffers.fe);
    const bag = createInventory(1, 2);
    expect(collectFactoryOutputs(saved, bag, 'bogus')).toEqual({ fe: 0, roadBrick: 0 });
    expect(collectFactoryOutputs(saved, bag, north.id)).toEqual({ fe: 2, roadBrick: 0 });
    expect(collectFactoryOutputs(saved, bag, north.id)).toEqual({ fe: 0, roadBrick: 0 });
    expect(factoryLines(saved)[1].buffers).toEqual(active.buffers);
    const large = createInventory();
    const moved = collectFactoryOutputs(saved, large, north.id);
    expect(moved).toEqual({ fe: north.buffers.fe - 2, roadBrick: north.buffers.roadBrick });
    expect(inventoryTotals(large)).toEqual(moved);
    expect(toggleFactoryLine(saved, north.id)).toBe(false);
    advance(saved, 150);
    expect(factoryLines(saved)[0].buffers.fe).toBeGreaterThan(0);
  });

  it('prevents a waterless line taking water, sand or concentrate from the other line', () => {
    const f = twin();
    machine(f, 'loan:waterPump').enabled = false;
    advance(f, 460);
    const [dry, wet] = factoryLines(f);
    expect(dry).toMatchObject({ waterBufferMl: 0, buffers: { fe: 0, feSand: 4, roadBrick: 0 },
      diagnosis: { code: 'NO_WATER' } });
    expect(wet.buffers.fe).toBeGreaterThan(10);
    expect(machine(f, 'loan:mill').status).toBe('OUTPUT_FULL');
    machine(f, 'loan:waterPump').enabled = true;
    advance(f, 200);
    expect(factoryLines(f)[0].buffers.fe).toBeGreaterThan(0);
  });

  it('contains a tailings jam, then drains only the repaired bin', () => {
    const f = twin();
    dismantleMachine(f, 'loan:brickPress');
    advance(f, 780);
    const [jam, clear] = factoryLines(f);
    expect(jam).toMatchObject({ buffers: { tailings: 10, roadBrick: 0, fe: 20 },
      diagnosis: { code: 'TAILINGS_FULL' } });
    expect(clear.buffers.roadBrick).toBeGreaterThan(0);
    advance(f, 120);
    expect(factoryLines(f)[0].buffers.fe).toBe(20);
    expect(factoryLines(f)[1].buffers.fe).toBeGreaterThan(clear.buffers.fe);
    placeMachine(f, 'brickPress', 7, 4, 90, { loaned: true, id: 'loan:brickPress' });
    advance(f, 170);
    expect(factoryLines(f)[0].buffers.roadBrick).toBe(2);
    expect(factoryLines(f)[0].buffers.fe).toBeGreaterThan(20);
  });

  it('freezes WIP at a blocked output and never sends it to a neighboring bin', () => {
    const f = twin();
    advance(f, 130);
    const furnace = machine(f, 'loan:furnace');
    expect(furnace.inProgress).toBe(true);
    const wip = { ticksDone: furnace.ticksDone, escrow: clone(furnace.escrow) };
    const belt = machine(f, 'loan:belt4');
    belt.rot = 0;
    advance(f, 210);
    expect(furnace).toMatchObject({ ...wip, status: 'DISCONNECTED' });
    expect(machine(f, 'loan:outBin').stock?.fe ?? 0).toBe(0);
    expect(machine(f, 'loan2:outBin').stock!.fe).toBeGreaterThan(0);
    const otherBefore = clone(machine(f, 'loan2:outBin').stock);
    toggleFactoryLine(f, 'loan2:wash');
    belt.rot = 90;
    advance(f, 100);
    expect(machine(f, 'loan:outBin').stock!.fe).toBeGreaterThan(0);
    expect(machine(f, 'loan2:outBin').stock).toEqual(otherBefore);
  });

  it('supports turning conveyors, detects loops, and blocks a port facing an inactive machine', () => {
    const f = createFactoryState(true);
    deployStarterLine(f);
    dismantleMachine(f, 'loan:belt1');
    const drill = machine(f, 'loan:drill');
    drill.rot = 0;
    placeMachine(f, 'belt', 1, 4, 90);
    const turn = placeMachine(f, 'belt', 2, 4, 90).machine!;
    placeMachine(f, 'belt', 3, 4, 180);
    advance(f, 20);
    expect(drill.ticksDone).toBe(20);
    turn.rot = 270;
    advance(f, 20);
    expect(factoryAdvice(f)).toContain('传送带成环');
    expect(drill).toMatchObject({ status: 'DISCONNECTED', ticksDone: 20, escrow: { feOre: 1 } });
    turn.rot = 90;
    machine(f, 'loan:mill').enabled = false;
    advance(f, 20);
    expect(drill.ticksDone).toBe(20);
    expect(factoryAdvice(f)).toContain('停机');
    machine(f, 'loan:mill').enabled = true;
    advance(f, 20);
    expect(machine(f, 'loan:mill').stock?.feOre).toBe(1);
    advance(f, 1);
    expect(machine(f, 'loan:mill').escrow).toEqual({ feOre: 1 });
    expect(turn.status).toBe('RUNNING');
  });

  it('parks a dismantled wash batch at its physical cell even if the same loan ID is reused', () => {
    const f = createFactoryState(true);
    deployStarterLine(f, true);
    advance(f, 95);
    const wash = machine(f, 'loan:wash');
    expect(wash).toMatchObject({ inProgress: true, batchWater: true, escrow: { feSand: 2 } });
    const before = f.waterBufferMl;
    const loan = { id: wash.id, loaned: true };
    dismantleMachine(f, wash.id);
    expect(f.buffers.feSand).toBe(2);
    expect(f.waterBufferMl).toBe(before);
    const moved = placeMachine(f, 'wash', 0, 0, 0, loan).machine!;
    advance(f, 20);
    expect(moved.stock).toBeUndefined();
    expect(moved.waterMl).toBeUndefined();
    expect(moved.batchWater).toBeUndefined();
    dismantleMachine(f, moved.id);
    const restored = placeMachine(f, 'wash', wash.gx, wash.gz, wash.rot, loan).machine!;
    expect(restored).toMatchObject({ stock: { feSand: 2 }, batchWater: true, waterMl: before });
    advance(f, 40);
    expect(f.stats.washedConc).toBe(2);
    expect(f.storage?.parked).toEqual([]);
  });

  it('gives each finished bin its own capacity and applies backpressure while the other ships', () => {
    const f = twin();
    f.seamMode = 'branch';
    const bag = createInventory(50, 20);
    for (let block = 0; block < 70 && factoryLines(f)[0].diagnosis.code !== 'OUTPUT_FULL'; block++) {
      replenishFactorySeam(f, 12);
      advance(f, 100);
      collectFactoryOutputs(f, bag, 'loan2:wash');
    }
    const [full] = factoryLines(f);
    expect(full.diagnosis.code).toBe('OUTPUT_FULL');
    expect(full.buffers.fe + full.buffers.roadBrick).toBe(f.outBinCap);
    expect(inventoryTotals(bag).fe).toBeGreaterThan(100);
    replenishFactorySeam(f, 12);
    advance(f, 160);
    expect(factoryLines(f)[0].buffers.fe).toBe(full.buffers.fe);
    expect(factoryLines(f)[1].buffers.fe).toBeGreaterThan(0);
    collectFactoryOutputs(f, bag, full.id);
    advance(f, 120);
    expect(factoryLines(f)[0].buffers.fe).toBeGreaterThan(0);
  });
});

describe('Layout, delivery and persistence', () => {
  it('upgrades the original starter in place, but never overwrites occupied or edited plots', () => {
    const f = createFactoryState(true);
    deployStarterLine(f);
    advance(f, 90);
    const active = clone(f.machines);
    expect(deployTwinLines(f)).toBe(13);
    expect(f.machines.slice(0, 11)).toEqual(active);
    const copy = clone(f);
    expect(deployTwinLines(f)).toBe(0);
    expect(deployStarterLine(f)).toBe(0);
    expect(f).toEqual(copy);
    advance(f, 460);
    expect(factoryLines(f).every(l => l.buffers.roadBrick > 0)).toBe(true);
    const edited = createFactoryState(true);
    deployStarterLine(edited);
    machineAt(edited, 2, 5)!.rot = 270;
    const unchanged = clone(edited);
    expect(deployTwinLines(edited)).toBe(0);
    expect(edited).toEqual(unchanged);
  });

  it('validates before debit, lends two sets and routes independently pasted blueprints', () => {
    const f = createFactoryState(true);
    const source = createFactoryState(true);
    deployStarterLine(source, true);
    advance(source, 173);
    const bp = exportBlueprint(source);
    const bag = createInventory();
    addItemPartial(bag, 'fe', 4);
    expect(applyBlueprint(f, bp, 0, 0, bag, true).placed).toBe(12);
    expect(applyBlueprint(f, bp, 1, 6, bag, true).placed).toBe(12);
    expect(availableLoanIds(f, 'belt')).toEqual([]);
    expect(inventoryTotals(bag)).toEqual({ fe: 4 });
    expect(f.buffers.fe).toBe(0);
    advance(f, 350);
    expect(factoryLines(f).every(l => l.buffers.fe > 0)).toBe(true);

    const before = clone(f);
    const e = { dx: 0, dz: 0, rot: 0, kind: 'drill' };
    for (const entry of [null, { ...e, dx: -1 }, { ...e, rot: 45 }, { ...e, kind: '__proto__' },
      { ...e, kind: 'constructor' }, { ...e, escrow: { fe: 9 } }, { ...e, dz: 12 }]) {
      expect(applyBlueprint(f, { ...bp, entries: [e, entry] }, 0, 5, bag, true).ok).toBe(false);
    }
    expect(applyBlueprint(f, { ...bp, entries: [e, { ...e, dx: 1 }] }, 0, 5, bag, true).ok).toBe(false);
    expect(inventoryTotals(bag)).toEqual({ fe: 4 });
    expect(f).toEqual(before);
    expect(applyBlueprint(f, { ...bp, entries: [e] }, 0, 5, bag, true).ok).toBe(true);
    expect(inventoryTotals(bag)).toEqual({});
    const drill = machineAt(f, 0, 5)!;
    expect(drill.loaned).toBe(false);
    const full = createInventory(1, 2);
    addItemPartial(full, 'cu', 2);
    const keep = clone(f);
    expect(dismantleMachine(f, drill.id, full).ok).toBe(false);
    expect(f).toEqual(keep);
    expect(dismantleMachine(f, drill.id, bag).ok).toBe(true);
    expect(inventoryTotals(bag)).toEqual({ fe: 4 });
  });

  it('assigns a legacy pooled snapshot exactly once and resumes old wash escrow', () => {
    const f = createFactoryState(true);
    deployStarterLine(f, true);
    advance(f, 214);
    const original = clone(f);
    delete f.storage;
    delete f.stats.replenishedOre;
    for (const m of f.machines) {
      delete m.stock;
      delete m.waterMl;
      delete m.batchWater;
    }
    expect(isValidFactory(f, true)).toBe(true);
    expect(factoryLines(f)[0].buffers).toEqual(original.buffers);
    expect(f.storage).toBeUndefined();
    expect(machine(f, 'loan:wash').inProgress).toBe(true);
    advance(original, 125);
    advance(f, 125);
    expect(f.buffers).toEqual(original.buffers);
    expect(f.waterBufferMl).toBe(original.waterBufferMl);
    expect(f.storage).toEqual(original.storage);
    expect(deployTwinLines(f)).toBe(12);
    expect(factoryLines(f)[1].buffers.fe).toBe(0);
    expect(factoryLines(f)[1].waterBufferMl).toBe(0);
  });

  it('preserves legacy tailings refunded over the cap until their press is rebuilt', () => {
    const f = createFactoryState(true);
    deployStarterLine(f);
    // S3 returned press escrow into the global bin even when already full.
    f.tick = 900;
    f.sampleSeamRemaining = 18;
    Object.assign(f.stats, { extractedOre: 12, crushedSand: 24, washedConc: 24,
      washedTailings: 12, smeltedIngots: 24 });
    Object.assign(f.buffers, { fe: 24, tailings: 12 });
    expect(isValidFactory(f, true)).toBe(true);
    advance(f, 1);
    expect(f.buffers.tailings).toBe(12);
    expect(machine(f, 'loan:tailBin').stock?.tailings).toBe(10);
    placeMachine(f, 'brickPress', 7, 7, 90, { loaned: true, id: 'loan:brickPress' });
    advance(f, 81);
    expect(f.stats.pressedBricks).toBe(1);
    expect(f.buffers.tailings).toBe(8);
  });

  it('cannot turn drill dismantling into instant mined ore or repeat the seam charge', () => {
    const f = createFactoryState(true);
    deployStarterLine(f);
    advance(f, 1);
    const id = 'loan:drill';
    for (let i = 0; i < 3; i++) {
      dismantleMachine(f, id);
      expect(machine(f, 'loan:mill').stock?.feOre ?? 0).toBe(0);
      placeMachine(f, 'drill', 1, 5, 90, { loaned: true, id });
      advance(f, 1);
      expect(f.stats.extractedOre).toBe(1);
      expect(f.sampleSeamRemaining).toBe(29);
    }
    advance(f, 39);
    expect(machine(f, 'loan:mill').stock?.feOre).toBe(1);
  });

  it('caps resupply, charges the final shared unit only once, and rejects forged stock and WIP', () => {
    const f = twin();
    f.seamMode = 'branch';
    expect(replenishFactorySeam(f, 4)).toBe(0);
    advance(f, 600);
    expect(f.branchIronRemaining).toBe(0);
    for (const bad of [-4, Infinity, 1.5, NaN]) expect(replenishFactorySeam(f, bad)).toBe(0);
    expect(replenishFactorySeam(f, 1)).toBe(1);
    advance(f, 1);
    expect(f.branchIronRemaining).toBe(0);
    expect(f.stats.extractedOre).toBe(13);
    expect(replenishFactorySeam(f, 99)).toBe(12);
    expect(f.stats.replenishedOre).toBe(13);
    expect(isValidFactory(f, true)).toBe(true);
    expect(isValidFactory(f, false)).toBe(false);
    const invalid: ((bad: FactoryState) => void)[] = [
      b => { b.machines[1].id = b.machines[0].id; },
      b => { b.machines[0].gx = b.machines[1].gx; },
      b => { b.storage!.pumpedMl++; },
      b => { b.machines.find(m => m.inProgress)!.escrow.feOre = 2; },
      b => { b.machines[0].stock = { fe: 1 }; },
      b => { b.stats.replenishedOre = 0; },
      b => { b.storage!.parked.push({ kind: 'wash', gx: 5, gz: 2, stock: { feSand: 2 } }); },
      b => { b.buffers.tailings = 0.5; },
      b => { b.storage!.version = 2 as 1; },
      b => { delete b.storage; },
    ];
    for (const mutate of invalid) {
      const bad = clone(f);
      mutate(bad);
      expect(isValidFactory(bad, true)).toBe(false);
    }
  });
});
