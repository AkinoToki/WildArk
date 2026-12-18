import { describe, expect, it } from 'vitest';
import {
  applyBlueprint,
  collectFactoryOutputs,
  createFactoryState,
  deployStarterLine,
  dismantleMachine,
  exportBlueprint,
  placeMachine,
  selectRoundRobinBranch,
  stepFactory,
  verifyFactoryConservation,
} from '../src/recovery/sim/factory';
import { addItemPartial, countInInventory, createInventory } from '../src/recovery/sim/inventory';

describe('S2 / A11: automated washing line, 40s tailings jam, brownout load-shedding, blueprints, and conservation', () => {
  it('jams at exact 40s (400 wash ticks) when tailings bin hits 10/10 without brick press, then clears when brick press is added', () => {
    const fac = createFactoryState(true);
    deployStarterLine(fac, false); // no brick press
    // Pre-fill buffers so washer starts immediately at tick 1
    fac.waterBufferMl = 10000;
    fac.buffers.feSand = 24;
    fac.stats.extractedOre = 12;
    fac.stats.crushedSand = 24;

    // 10 wash cycles * 40 ticks = 400 ticks -> fills tailBin to 10/10
    for (let i = 0; i < 400; i++) stepFactory(fac);
    expect(fac.buffers.tailings).toBe(10);
    expect(fac.stats.washedTailings).toBe(10);

    // Next tick: batch 11 MUST block with TAILINGS_FULL and never silently delete tailings
    stepFactory(fac);
    const wash = fac.machines.find((m) => m.kind === 'wash')!;
    expect(wash.status).toBe('TAILINGS_FULL');
    expect(fac.diagnosis.code).toBe('TAILINGS_FULL');
    expect(fac.diagnosis.message).toContain('尾料箱已满');
    expect(fac.buffers.tailings).toBe(10);

    // Extra 100 ticks stay cleanly jammed without losing tailings
    for (let i = 0; i < 100; i++) stepFactory(fac);
    expect(fac.buffers.tailings).toBe(10);
    expect(fac.stats.washedTailings).toBe(10);

    // Attach brick press (3 kW, 80 ticks: 2 tailings -> 1 roadBrick) -> relieves jam and produces bricks!
    const res = placeMachine(fac, 'brickPress', 7, 7, 90, { loaned: true, id: 'loan:brickPress' });
    expect(res.ok).toBe(true);
    for (let i = 0; i < 160; i++) stepFactory(fac);
    expect(fac.stats.pressedBricks).toBeGreaterThanOrEqual(2);
    expect(fac.stats.washedTailings).toBeGreaterThan(10);
    expect(verifyFactoryConservation(fac)).toEqual({ ok: true, errors: [] });
  });

  it('sustains 30 fe ingots/min steady-state on 24 kW debug power with brick press attached', () => {
    const fac = createFactoryState(true);
    deployStarterLine(fac, true);
    // Warm up pipeline for 120 ticks (12s) so all stages have steady input
    for (let i = 0; i < 120; i++) stepFactory(fac);

    const startIngots = fac.stats.smeltedIngots;
    const startBricks = fac.stats.pressedBricks;
    // Measure 600 ticks (exact 60 seconds = 1 minute)
    for (let i = 0; i < 600; i++) stepFactory(fac);

    const ingotsPerMin = fac.stats.smeltedIngots - startIngots;
    const bricksPerMin = fac.stats.pressedBricks - startBricks;
    expect(ingotsPerMin).toBe(30);
    expect(bricksPerMin).toBeGreaterThanOrEqual(7);
    expect(fac.diagnosis.code).toBe('NOMINAL');
    expect(verifyFactoryConservation(fac)).toEqual({ ok: true, errors: [] });
  });

  it('protects waterPump and furnace under 14 kW brownout and reports readable power deficit', () => {
    const fac = createFactoryState(true);
    deployStarterLine(fac, false);
    fac.sourceW = 14000;
    // Give every machine live input so all 5 machines request 18 kW simultaneously
    fac.waterBufferMl = 5000;
    fac.buffers.feOre = 5;
    fac.buffers.feSand = 10;
    fac.buffers.feConc = 10;
    fac.stats.extractedOre = 15;
    fac.stats.crushedSand = 20;
    fac.stats.washedConc = 10;
    fac.stats.washedTailings = 5;
    fac.buffers.tailings = 5;

    stepFactory(fac);
    expect(fac.requestedW).toBe(18000);
    expect(fac.allocatedW).toBeLessThanOrEqual(14000);

    const pump = fac.machines.find((m) => m.kind === 'waterPump')!;
    const furnace = fac.machines.find((m) => m.kind === 'furnace')!;
    const drill = fac.machines.find((m) => m.kind === 'drill')!;
    expect(pump.status).toBe('RUNNING');
    expect(furnace.status).toBe('RUNNING');
    expect(drill.status).toBe('POWER_SHED');
    expect(fac.diagnosis.code).toBe('POWER_DEFICIT');
    expect(fac.diagnosis.message).toContain('缺电');
    expect(verifyFactoryConservation(fac)).toEqual({ ok: true, errors: [] });
  });

  it('rejects overlapping or out-of-bounds blueprints with zero cost deduction, and refunds exact assets on dismantle', () => {
    const fac = createFactoryState(true);
    const bag = createInventory(8, 20);
    addItemPartial(bag, 'fe', 10);
    addItemPartial(bag, 'cu', 4);

    // Place a furnace paid from bag (cost: 3 fe)
    const p1 = placeMachine(fac, 'furnace', 2, 2, 0, { bag });
    expect(p1.ok).toBe(true);
    expect(countInInventory(bag, 'fe')).toBe(7);

    // Overlapping placement must fail with ZERO deduction
    const overlap = placeMachine(fac, 'mill', 2, 2, 0, { bag });
    expect(overlap.ok).toBe(false);
    expect(countInInventory(bag, 'fe')).toBe(7);

    // Export blueprint and attempt overlapping paste -> zero deduction
    const bp = exportBlueprint(fac, '单炉蓝图');
    expect(bp.entries).toHaveLength(1);
    expect(applyBlueprint(fac, bp, 2, 2, bag).ok).toBe(false);
    expect(countInInventory(bag, 'fe')).toBe(7);

    // Out-of-bounds paste -> zero deduction
    expect(applyBlueprint(fac, bp, 12, 0, bag).ok).toBe(false);
    expect(countInInventory(bag, 'fe')).toBe(7);

    // Valid paste at (4, 2) -> deducts 3 fe
    expect(applyBlueprint(fac, bp, 4, 2, bag)).toEqual({ ok: true, placed: 1 });
    expect(countInInventory(bag, 'fe')).toBe(4);

    // Put 1 feConc into escrow mid-job (consistent with 1 extracted -> 2 sand -> 2 washed conc, 1 remaining in buffer),
    // dismantle -> returns escrow to buffer AND refunds exact 3 fe to bag
    p1.machine!.inProgress = true;
    p1.machine!.escrow = { feConc: 1 };
    fac.stats.extractedOre = 1;
    fac.stats.crushedSand = 2;
    fac.stats.washedConc = 2;
    fac.stats.washedTailings = 1;
    fac.buffers.feConc = 1;
    fac.buffers.tailings = 1;
    expect(dismantleMachine(fac, p1.machine!.id, bag).ok).toBe(true);
    expect(countInInventory(bag, 'fe')).toBe(7);
    expect(fac.buffers.feConc).toBe(2);
    expect(verifyFactoryConservation(fac)).toEqual({ ok: true, errors: [] });
  });

  it('merges multiple input branches fairly via persistent round-robin pointer and collects outputs cleanly', () => {
    const fac = createFactoryState(true);
    const branches = [
      { id: 'north', available: 2 },
      { id: 'south', available: 2 },
    ];
    const picks = [
      selectRoundRobinBranch(fac, branches),
      selectRoundRobinBranch(fac, branches),
      selectRoundRobinBranch(fac, branches),
      selectRoundRobinBranch(fac, branches),
    ];
    expect(picks).toEqual([0, 1, 0, 1]);

    // Output collection moves finished ingots & bricks into player bag accurately
    fac.stats.extractedOre = 4;
    fac.stats.crushedSand = 8;
    fac.stats.washedConc = 8;
    fac.stats.washedTailings = 4;
    fac.buffers.feConc = 5;
    fac.buffers.fe = 3;
    fac.buffers.roadBrick = 2;
    fac.stats.smeltedIngots = 3;
    fac.stats.pressedBricks = 2;
    const bag = createInventory(8, 20);
    const moved = collectFactoryOutputs(fac, bag);
    expect(moved).toEqual({ fe: 3, roadBrick: 2 });
    expect(countInInventory(bag, 'fe')).toBe(3);
    expect(countInInventory(bag, 'roadBrick')).toBe(2);
    expect(verifyFactoryConservation(fac)).toEqual({ ok: true, errors: [] });
  });
});
