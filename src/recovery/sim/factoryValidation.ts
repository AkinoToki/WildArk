import {validIndustry} from './intertieLedger';
import config from '../../../data/recovery/factory.json';
import type { FactoryState, MachineKind, PlacedMachine } from './factory';
import { isCellInBounds } from './factoryNetwork';
import { factoryItems, summarizeStock, type ParkedStock } from './factoryStock';

/**
 * Exact conservation check for the S2 factory pipeline (ore, sand, conc, tailings, ingots, bricks).
 */
export function verifyFactoryConservation(factory: FactoryState): { ok: boolean; errors: string[] } {
  const errors: string[] = [];
  if (factory.storage) {
    const totals = summarizeStock([...factory.machines, ...factory.storage.parked]);
    for (const item of factoryItems) {
      if (totals.buffers[item] !== factory.buffers[item]) errors.push(`Local stock mismatch: ${item}`);
    }
    const usedMl = (factory.stats.washedTailings + totals.chambers) * config.machines.wash.waterNeedMl;
    if (totals.waterBufferMl !== factory.waterBufferMl ||
        totals.waterBufferMl + usedMl !== factory.storage.pumpedMl + (factory.intertie?.inMl ?? 0)) errors.push('Water conservation mismatch');
  }
  if (factory.stats.washedTailings * 2 !== factory.stats.washedConc) {
    errors.push('Wash co-product mismatch');
  }
  let escrowOre = 0;
  let escrowSand = 0;
  let escrowConc = 0;
  let escrowTail = 0;
  for (const m of factory.machines) {
    escrowOre += m.escrow.feOre ?? 0;
    escrowSand += m.escrow.feSand ?? 0;
    escrowConc += m.escrow.feConc ?? 0;
    escrowTail += m.escrow.tailings ?? 0;
  }

  // Extracted ore = buffer ore + escrow ore + crushed batches (crushedSand / 2)
  const expectedOre = factory.buffers.feOre + escrowOre + factory.stats.crushedSand / 2;
  if (expectedOre !== factory.stats.extractedOre) {
    errors.push(`Ore conservation mismatch: extracted=${factory.stats.extractedOre}, accounted=${expectedOre}`);
  }

  // Crushed sand = buffer sand + escrow sand + washed batches * 2 (washedConc)
  const expectedSand = factory.buffers.feSand + escrowSand + factory.stats.washedConc;
  if (expectedSand !== factory.stats.crushedSand) {
    errors.push(`Sand conservation mismatch: crushed=${factory.stats.crushedSand}, accounted=${expectedSand}`);
  }

  // Washed conc = buffer conc + escrow conc + smelted ingots
  const expectedConc = factory.buffers.feConc + escrowConc + factory.stats.smeltedIngots;
  if (expectedConc !== factory.stats.washedConc) {
    errors.push(`Conc conservation mismatch: washed=${factory.stats.washedConc}, accounted=${expectedConc}`);
  }

  // Washed tailings = buffer tailings + escrow tailings + pressed bricks * 2
  const expectedTail = factory.buffers.tailings + escrowTail + factory.stats.pressedBricks * 2;
  if (expectedTail !== factory.stats.washedTailings) {
    errors.push(`Tailings conservation mismatch: washed=${factory.stats.washedTailings}, accounted=${expectedTail}`);
  }

  // Smelted ingots = buffer ingots + collected ingots
  if (factory.buffers.fe + factory.stats.collectedIngots !== factory.stats.smeltedIngots) {
    errors.push(`Ingot conservation mismatch`);
  }

  // Pressed bricks = buffer bricks + collected bricks
  if (factory.buffers.roadBrick + factory.stats.collectedBricks !== factory.stats.pressedBricks) {
    errors.push(`Brick conservation mismatch`);
  }

  return { ok: errors.length === 0, errors };
}

const nonnegative = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
const record = (value: unknown) => !!value && typeof value === 'object' && !Array.isArray(value);
const knownKind = (kind: unknown): kind is MachineKind =>
  typeof kind === 'string' && Object.hasOwn(config.machines, kind);
const statuses = ['IDLE', 'RUNNING', 'STARVED', 'POWER_SHED', 'TAILINGS_FULL', 'NO_WATER',
  'OUTPUT_FULL', 'SEAM_DEPLETED', 'DISCONNECTED', 'DISABLED'];
const diagnoses = ['NOMINAL', 'DISCONNECTED', 'OUTPUT_FULL', 'TAILINGS_FULL',
  'POWER_DEFICIT', 'SEAM_DEPLETED', 'NO_WATER', 'IDLE'];
const stats = ['extractedOre', 'crushedSand', 'washedConc', 'washedTailings', 'smeltedIngots',
  'pressedBricks', 'collectedIngots', 'collectedBricks'] as const;

const accepted: Record<MachineKind, readonly string[]> = {
  mill: ['feOre'], wash: ['feSand'], furnace: ['feConc'], tailBin: ['tailings'],
  outBin: ['fe', 'roadBrick'], drill: ['feOre'], brickPress: ['tailings'], belt: [], waterPump: [],
};

// Before the branch could be refilled, at most this much stock could have
// been pooled. A legacy receiver may initially hold more than two batches.
const legacyOre = config.sampleSeamUnits + config.branchIronUnits;
const recoveredTails = legacyOre - config.tailBinCap;

function validStock(m: ParkedStock) {
  if (m.stock !== undefined) {
    if (!record(m.stock) || Object.entries(m.stock).some(([key, qty]) =>
      !accepted[m.kind].includes(key) || !nonnegative(qty))) return false;
    if ((m.stock.fe ?? 0) + (m.stock.roadBrick ?? 0) > config.outBinCap ||
        (m.stock.tailings ?? 0) > (m.kind === 'brickPress' ? recoveredTails : config.tailBinCap) ||
        (m.kind === 'drill' && (m.stock.feOre ?? 0) > 1) ||
        (m.stock.feOre ?? 0) > legacyOre || (m.stock.feSand ?? 0) > legacyOre * 2 ||
        (m.stock.feConc ?? 0) > legacyOre * 2 || (m.stock.feSand ?? 0) % 2 !== 0) return false;
  }
  if (m.waterMl !== undefined && (m.kind !== 'wash' || !nonnegative(m.waterMl) ||
      m.waterMl > config.waterBufferCapMl || m.waterMl % config.machines.waterPump.waterOutMlPerTick)) return false;
  if (m.batchWater !== undefined && (m.kind !== 'wash' || typeof m.batchWater !== 'boolean')) return false;
  return true;
}

function validMachine(m: PlacedMachine, located: boolean) {
  if (!record(m) || !knownKind(m.kind) || typeof m.id !== 'string' || !m.id || m.id.length > 128 ||
      !isCellInBounds(m.gx, m.gz) || ![0, 90, 180, 270].includes(m.rot) ||
      typeof m.enabled !== 'boolean' || typeof m.loaned !== 'boolean' ||
      (m.linePaused !== undefined && typeof m.linePaused !== 'boolean') ||
      !statuses.includes(m.status) || typeof m.detail !== 'string' || !nonnegative(m.ticksDone) ||
      typeof m.inProgress !== 'boolean' || !record(m.escrow) || !validStock(m)) return false;
  if (!located && (m.stock !== undefined || m.waterMl !== undefined || m.batchWater !== undefined)) return false;
  if (!m.inProgress) return m.ticksDone === 0 && !Object.keys(m.escrow).length &&
    (!m.batchWater || (m.stock?.feSand ?? 0) >= 2);
  if ((m.kind === 'drill' && m.stock?.feOre) ||
      (m.kind === 'brickPress' && (m.stock?.tailings ?? 0) > recoveredTails - 2)) return false;
  const def = config.machines[m.kind];
  const input = m.kind === 'drill' ? { feOre: 1 } : 'input' in def ? def.input : undefined;
  return !!input && m.ticksDone > 0 && m.ticksDone < def.cycleTicks &&
    (!located || m.kind !== 'wash' || m.batchWater === true) &&
    Object.keys(m.escrow).length === Object.keys(input).length &&
    Object.entries(input).every(([key, quantity]) => m.escrow[key] === quantity);
}

/** Validate both the S2/S3 pooled shape and new physically located stock before migration. */
export function isValidFactory(value: unknown, unlocked: boolean): value is FactoryState {
  if (!record(value)) return false;
  const f = value as FactoryState;
  const maxCells = config.gridWidth * config.gridHeight;
  if (!validIndustry(f) || f.unlocked !== unlocked || !Array.isArray(f.machines) || f.machines.length > maxCells ||
      !record(f.buffers) || !record(f.stats) || !record(f.diagnosis) ||
      typeof f.diagnosis.message !== 'string' || !diagnoses.includes(f.diagnosis.code) ||
      (f.diagnosis.targetMachineId !== undefined && typeof f.diagnosis.targetMachineId !== 'string') ||
      !['sample', 'branch'].includes(f.seamMode) || ![config.debugSourceW, config.brownoutTestW].includes(f.sourceW) ||
      f.waterBufferCapMl !== config.waterBufferCapMl || f.outBinCap !== config.outBinCap ||
      f.tailBinCap !== config.tailBinCap || f.sampleSeamRemaining > config.sampleSeamUnits ||
      f.branchIronRemaining > config.branchIronUnits || f.branchCopperRemaining !== config.branchCopperUnits ||
      ![f.waterBufferMl, f.requestedW, f.allocatedW, f.tick, f.nextMachineSeq, f.mergerPointer,
        f.sampleSeamRemaining, f.branchIronRemaining].every(nonnegative) ||
      f.nextMachineSeq < 1 || f.nextMachineSeq > Number.MAX_SAFE_INTEGER - maxCells ||
      f.allocatedW > f.requestedW || f.allocatedW > config.debugSourceW ||
      f.requestedW > maxCells * config.machines.drill.watts) return false;

  const s = f.stats;
  if (!stats.every(key => nonnegative(s[key])) ||
      (s.replenishedOre !== undefined && !nonnegative(s.replenishedOre)) ||
      Object.keys(s).length !== stats.length + Number(s.replenishedOre !== undefined) ||
      Object.keys(f.buffers).length !== factoryItems.length ||
      !factoryItems.every(key => nonnegative(f.buffers[key])) ||
      (s.replenishedOre ?? 0) > config.maxReplenishedOre ||
      s.extractedOre !== config.sampleSeamUnits + config.branchIronUnits + (s.replenishedOre ?? 0) -
        f.sampleSeamRemaining - f.branchIronRemaining ||
      s.washedTailings * 2 !== s.washedConc || s.crushedSand % 2 ||
      (!unlocked && (f.machines.length || s.extractedOre || f.waterBufferMl || f.tick))) return false;

  const ids = new Set<string>();
  const cells = new Set<number>();
  const loans = new Map<MachineKind, number>();
  const sockets = new Set<string>();
  for (const m of f.machines) {
    if (!validMachine(m, f.storage !== undefined)) return false;
    const cell = m.gx + m.gz * config.gridWidth;
    if (ids.has(m.id) || cells.has(cell)) return false;
    ids.add(m.id);
    cells.add(cell);
    sockets.add(`${m.gx},${m.gz},${m.kind}`);
    if (m.loaned) {
      const count = (loans.get(m.kind) ?? 0) + 1;
      if (count > (m.kind === 'belt' ? 8 : 2)) return false;
      loans.set(m.kind, count);
    }
  }

  if (f.storage === undefined) {
    if (s.replenishedOre || f.waterBufferMl > f.waterBufferCapMl || f.waterBufferMl % config.machines.waterPump.waterOutMlPerTick ||
        f.buffers.fe + f.buffers.roadBrick > f.outBinCap || f.buffers.feSand % 2) return false;
  } else {
    const storage = f.storage;
    if (!record(storage) || storage.version !== 1 || !nonnegative(storage.pumpedMl) ||
        !Array.isArray(storage.parked) || storage.parked.length > (maxCells + 1) * Object.keys(accepted).length) return false;
    for (const p of storage.parked) {
      if (!record(p) || !knownKind(p.kind) || !validStock(p) ||
          (!isCellInBounds(p.gx, p.gz) && !(p.gx === -1 && p.gz === -1)) ||
          (p.gx === -1 && (p.batchWater || p.kind === 'drill' || f.machines.some(m => m.kind === p.kind))) ||
          (!p.waterMl && !p.batchWater && !factoryItems.some(k => p.stock?.[k])) ||
          (p.batchWater && (p.stock?.feSand ?? 0) < 2)) return false;
      const key = `${p.gx},${p.gz},${p.kind}`;
      if (sockets.has(key)) return false;
      sockets.add(key);
    }
  }
  return verifyFactoryConservation(f).ok;
}
