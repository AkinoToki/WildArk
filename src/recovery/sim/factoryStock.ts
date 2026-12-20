import config from '../../../data/recovery/factory.json';
import { addItemPartial } from './inventory';
import type { InventoryState } from './types';
import type { FactoryState, MachineKind, PlacedMachine } from './factory';

export const factoryItems = ['feOre', 'feSand', 'feConc', 'tailings', 'fe', 'roadBrick'] as const;
export type FactoryItem = (typeof factoryItems)[number];
export type FactoryBuffers = Record<FactoryItem, number>;

export function emptyBuffers(): FactoryBuffers {
  return { feOre: 0, feSand: 0, feConc: 0, tailings: 0, fe: 0, roadBrick: 0 };
}

export interface LocalStock {
  stock?: Partial<FactoryBuffers>;
  waterMl?: number;
  /** The wash chamber stays charged when the machine is dismantled. */
  batchWater?: boolean;
}

export interface ParkedStock extends LocalStock {
  gx: number;
  gz: number;
  kind: MachineKind;
}

export interface FactoryStorage {
  version: 1;
  pumpedMl: number;
  parked: ParkedStock[];
}

export function addStock(m: LocalStock, item: FactoryItem, amount: number) {
  const stock = m.stock ??= {};
  stock[item] = (stock[item] ?? 0) + amount;
}

export function summarizeStock(locations: LocalStock[]) {
  const buffers = emptyBuffers();
  let waterBufferMl = 0;
  let chambers = 0;
  for (const m of locations) {
    if (m.stock) for (const item of factoryItems) buffers[item] += m.stock[item] ?? 0;
    waterBufferMl += m.waterMl ?? 0;
    if (m.batchWater) chambers++;
  }
  return { buffers, waterBufferMl, chambers };
}

export function syncStock(f: FactoryState) {
  const totals = summarizeStock([...f.machines, ...f.storage!.parked]);
  Object.assign(f.buffers, totals.buffers);
  f.waterBufferMl = totals.waterBufferMl;
}

const legacyOwners: Record<FactoryItem, MachineKind> = {
  feOre: 'mill', feSand: 'wash', feConc: 'furnace', tailings: 'tailBin', fe: 'outBin', roadBrick: 'outBin',
};

/**
 * S2/S3 had one unlocated pool. Assign each quantity once, on first use,
 * to the oldest matching recipient. If none exists, (-1,-1) waits for that
 * recipient to be built. New material never enters this legacy reserve.
 */
export function ensureFactoryStorage(f: FactoryState): FactoryStorage {
  if (f.storage) return f.storage;
  const parked: ParkedStock[] = [];
  function receiver(kind: MachineKind): LocalStock {
    const existing = f.machines.find(m => m.kind === kind) ?? parked.find(p => p.kind === kind);
    if (existing) return existing;
    const pending: ParkedStock = { gx: -1, gz: -1, kind };
    parked.push(pending);
    return pending;
  }
  for (const item of factoryItems) {
    let quantity = f.buffers[item];
    // Old saves could exceed the bin cap after dismantling active presses.
    // Keep the returned press inputs separate from the bin's physical slots.
    if (item === 'tailings' && quantity > f.tailBinCap) {
      addStock(receiver('brickPress'), item, quantity - f.tailBinCap);
      quantity = f.tailBinCap;
    }
    if (quantity) addStock(receiver(legacyOwners[item]), item, quantity);
  }
  if (f.waterBufferMl) receiver('wash').waterMl = f.waterBufferMl;
  let batches = f.stats.washedTailings;
  for (const m of f.machines) {
    if (m.kind === 'wash' && m.inProgress) {
      m.batchWater = true;
      batches++;
    }
  }
  f.storage = {
    version: 1, parked,
    pumpedMl: f.waterBufferMl + batches * config.machines.wash.waterNeedMl,
  };
  return f.storage;
}

export function restoreStock(f: FactoryState, m: PlacedMachine) {
  const parked = f.storage?.parked;
  if (!parked) return;
  const i = parked.findIndex(p => p.kind === m.kind &&
    (p.gx === -1 || (p.gx === m.gx && p.gz === m.gz)));
  if (i === -1) return;
  const [p] = parked.splice(i, 1);
  if (p.stock) m.stock = p.stock;
  if (p.waterMl) m.waterMl = p.waterMl;
  if (p.batchWater) m.batchWater = true;
}

/** Removed machines leave their recovered inputs at the socket, not on a global bus. */
export function parkStock(f: FactoryState, m: PlacedMachine) {
  const storage = ensureFactoryStorage(f);
  const p: ParkedStock = { kind: m.kind, gx: m.gx, gz: m.gz };
  for (const item of factoryItems) {
    const quantity = (m.stock?.[item] ?? 0) + (m.escrow[item] ?? 0);
    if (quantity) addStock(p, item, quantity);
  }
  if (m.waterMl) p.waterMl = m.waterMl;
  if (m.batchWater) p.batchWater = true;
  if (p.stock || p.waterMl || p.batchWater) storage.parked.push(p);
}

export function collectStock(f: FactoryState, bag: InventoryState, members?: PlacedMachine[]) {
  const storage = ensureFactoryStorage(f);
  const locations: LocalStock[] = members ?? [...f.machines, ...storage.parked];
  const moved = { fe: 0, roadBrick: 0 };
  for (const item of ['fe', 'roadBrick'] as const) {
    for (const { stock } of locations) {
      if (!stock?.[item]) continue;
      const count = addItemPartial(bag, item, stock[item]);
      stock[item] -= count;
      moved[item] += count;
    }
  }
  storage.parked = storage.parked.filter(p =>
    p.waterMl || p.batchWater || factoryItems.some(item => p.stock?.[item]));
  f.stats.collectedIngots += moved.fe;
  f.stats.collectedBricks += moved.roadBrick;
  syncStock(f);
  return moved;
}
