import factoryData from '../../../data/recovery/factory.json';
import { addItemsAtomic, removeItemsAtomic } from './inventory';
import type { InventoryState, ItemId } from './types';
import { coordinates, isCellInBounds, traceFactory } from './factoryNetwork';
import {
  collectStock, emptyBuffers, ensureFactoryStorage, factoryItems, parkStock, restoreStock, summarizeStock,
  syncStock, type FactoryBuffers, type FactoryStorage, type LocalStock,
} from './factoryStock';
import { factoryDiagnosis, powerTotals, refreshPower } from './factoryOperations';

export { isCellInBounds } from './factoryNetwork';
export { diagnoseFactory, stepFactory } from './factoryOperations';
export { isValidFactory, verifyFactoryConservation } from './factoryValidation';

export type MachineKind = keyof typeof factoryData.machines;
export type RotationStep = 0 | 90 | 180 | 270;

export type MachineStatus =
  | 'IDLE'
  | 'RUNNING'
  | 'STARVED'
  | 'POWER_SHED'
  | 'TAILINGS_FULL'
  | 'NO_WATER'
  | 'OUTPUT_FULL'
  | 'SEAM_DEPLETED'
  | 'DISCONNECTED'
  | 'DISABLED';

export interface PlacedMachine extends LocalStock {
  linePaused?: boolean;
  id: string;
  kind: MachineKind;
  gx: number;
  gz: number;
  rot: RotationStep;
  loaned: boolean;
  enabled: boolean;
  ticksDone: number;
  inProgress: boolean;
  escrow: Partial<Record<ItemId, number>>;
  status: MachineStatus;
  detail: string;
}

export interface FactoryBlueprintEntry {
  dx: number;
  dz: number;
  kind: MachineKind;
  rot: RotationStep;
}

export interface FactoryBlueprint {
  format: 'wildark.factory.blueprint';
  version: 1;
  name: string;
  entries: FactoryBlueprintEntry[];
}

export interface FactoryDiagnosis {
  code: 'NOMINAL' | 'DISCONNECTED' | 'OUTPUT_FULL' | 'TAILINGS_FULL' | 'POWER_DEFICIT' | 'SEAM_DEPLETED' | 'NO_WATER' | 'IDLE';
  message: string;
  targetMachineId?: string;
}

export interface FactoryState {
  intertie?: import('./intertieLedger').Industry;
  unlocked: boolean;
  sourceW: number;
  requestedW: number;
  allocatedW: number;
  tick: number;
  seamMode: 'sample' | 'branch';
  sampleSeamRemaining: number;
  branchIronRemaining: number;
  branchCopperRemaining: number;
  waterBufferMl: number;
  waterBufferCapMl: number;
  /** Read-only totals for existing HUDs. Deliveries use machine-local stock. */
  buffers: FactoryBuffers;
  storage?: FactoryStorage;
  tailBinCap: number;
  outBinCap: number;
  machines: PlacedMachine[];
  mergerPointer: number;
  nextMachineSeq: number;
  stats: {
    replenishedOre?: number;
    extractedOre: number;
    crushedSand: number;
    washedConc: number;
    washedTailings: number;
    smeltedIngots: number;
    pressedBricks: number;
    collectedIngots: number;
    collectedBricks: number;
  };
  diagnosis: FactoryDiagnosis;
}

export const FACTORY_CONFIG = factoryData;

export function createFactoryState(unlocked = false): FactoryState {
  return {
    unlocked,
    sourceW: FACTORY_CONFIG.debugSourceW,
    requestedW: 0,
    allocatedW: 0,
    tick: 0,
    seamMode: 'sample',
    sampleSeamRemaining: FACTORY_CONFIG.sampleSeamUnits,
    branchIronRemaining: FACTORY_CONFIG.branchIronUnits,
    branchCopperRemaining: FACTORY_CONFIG.branchCopperUnits,
    waterBufferMl: 0,
    waterBufferCapMl: FACTORY_CONFIG.waterBufferCapMl,
    buffers: emptyBuffers(),
    tailBinCap: FACTORY_CONFIG.tailBinCap,
    outBinCap: FACTORY_CONFIG.outBinCap,
    machines: [],
    mergerPointer: 0,
    nextMachineSeq: 1,
    stats: {
      replenishedOre: 0,
      extractedOre: 0,
      crushedSand: 0,
      washedConc: 0,
      washedTailings: 0,
      smeltedIngots: 0,
      pressedBricks: 0,
      collectedIngots: 0,
      collectedBricks: 0,
    },
    diagnosis: {
      code: 'IDLE',
      message: unlocked ? '可一键借出 S2 教学洗矿产线并投入运行' : '完成第一畦苗床通水后解锁 S2 自动化产线',
    },
  };
}

export function machineAt(factory: FactoryState, gx: number, gz: number): PlacedMachine | undefined {
  return factory.machines.find((m) => m.gx === gx && m.gz === gz);
}

/**
 * Places a machine on the 12x12 grid atomically.
 * Checks bounds, cell overlap, and build cost BEFORE mutating inventory (A11).
 */
export function placeMachine(
  factory: FactoryState,
  kind: MachineKind,
  gx: number,
  gz: number,
  rot: RotationStep = 0,
  options: { loaned?: boolean; id?: string; bag?: InventoryState } = {}
): { ok: boolean; machine?: PlacedMachine; error?: string } {
  if (!factory.unlocked) return { ok: false, error: '先完成首泵通水' };
  if (!validPlacement(kind, rot)) return { ok: false, error: '未知设备或无效朝向' };
  if (!isCellInBounds(gx, gz)) {
    return { ok: false, error: `坐标 ${coordinates({ gx, gz })} 超出 12×12 地块边界` };
  }
  if (machineAt(factory, gx, gz)) {
    return { ok: false, error: `格位 ${coordinates({ gx, gz })} 已被其他设备占用` };
  }
  const def = FACTORY_CONFIG.machines[kind];
  const id = options.id ?? `fac_${kind}_${factory.nextMachineSeq}`;
  if (typeof id !== 'string' || !id || id.length > 128 || factory.machines.some(m => m.id === id)) {
    return { ok: false, error: '设备编号为空或重复' };
  }
  const loaned = options.loaned ?? false;
  if (loaned && !availableLoanIds(factory, kind).length) {
    return { ok: false, error: '借用名额已用完' };
  }
  if (!loaned && options.bag) {
    const cost = def.buildCost as Partial<Record<ItemId, number>>;
    if (!removeItemsAtomic(options.bag, cost)) {
      return { ok: false, error: `建造 ${def.name} 所需材料不足` };
    }
  }

  if (!options.id) factory.nextMachineSeq++;
  const machine: PlacedMachine = {
    id,
    kind,
    gx,
    gz,
    rot,
    loaned,
    enabled: true,
    ticksDone: 0,
    inProgress: false,
    escrow: {},
    status: 'IDLE',
    detail: '待机中',
  };
  restoreStock(factory, machine);
  factory.machines.push(machine);
  return { ok: true, machine };
}

/**
 * Dismantles a placed machine cleanly: returns escrowed WIP inputs back into factory buffers
 * and refunds build materials to player bag (for non-loaned machines). Never duplicates items.
 */
export function dismantleMachine(
  factory: FactoryState,
  machineId: string,
  bag?: InventoryState
): { ok: boolean; error?: string } {
  const idx = factory.machines.findIndex((m) => m.id === machineId);
  if (idx < 0) return { ok: false, error: '未找到指定设备' };
  const machine = factory.machines[idx];
  const def = FACTORY_CONFIG.machines[machine.kind];

  if (!machine.loaned && bag) {
    const cost = def.buildCost as Partial<Record<ItemId, number>>;
    if (!addItemsAtomic(bag, cost)) {
      return { ok: false, error: '背包已满，无法退回拆机材料' };
    }
  }

  parkStock(factory, machine);
  factory.machines.splice(idx, 1);
  syncStock(factory);
  refreshPower(factory);
  return { ok: true };
}

/**
 * Exports a clean blueprint (only relative coords, machine kinds, rotations — NEVER inventory/WIP/IDs).
 */
export function exportBlueprint(factory: FactoryState, name = 'S2 洗矿产线蓝图'): FactoryBlueprint {
  if (factory.machines.length === 0) {
    return { format: 'wildark.factory.blueprint', version: 1, name, entries: [] };
  }
  const minX = Math.min(...factory.machines.map((m) => m.gx));
  const minZ = Math.min(...factory.machines.map((m) => m.gz));
  return {
    format: 'wildark.factory.blueprint',
    version: 1,
    name,
    entries: factory.machines.map((m) => ({
      dx: m.gx - minX,
      dz: m.gz - minZ,
      kind: m.kind,
      rot: m.rot,
    })),
  };
}

/**
 * Round-robin merger helper: selects the next non-empty branch fairly without starving any branch.
 */
export function selectRoundRobinBranch(
  factory: FactoryState,
  branches: readonly { id: string; available: number }[]
): number {
  if (branches.length === 0) return -1;
  for (let offset = 0; offset < branches.length; offset++) {
    const idx = (factory.mergerPointer + offset) % branches.length;
    if (branches[idx].available > 0) {
      factory.mergerPointer = (idx + 1) % branches.length;
      return idx;
    }
  }
  return -1;
}

function validPlacement(kind: unknown, rot: unknown) {
  return typeof kind === 'string' && Object.hasOwn(FACTORY_CONFIG.machines, kind) &&
    typeof rot === 'number' && [0, 90, 180, 270].includes(rot);
}

type LayoutEntry = [id: string, kind: MachineKind, gx: number, gz: number, rot: RotationStep];

function washingLine(prefix: string, z: number, press: boolean, reach = 2): LayoutEntry[] {
  const layout: LayoutEntry[] = [
    [`${prefix}:drill`, 'drill', 1, z, 90],
    [`${prefix}:belt1`, 'belt', 2, z, 90],
    [`${prefix}:mill`, 'mill', 3, z, 90],
    [`${prefix}:belt2`, 'belt', 4, z, 90],
    [`${prefix}:wash`, 'wash', 5, z, 90],
    [`${prefix}:waterPump`, 'waterPump', 5, z - reach, 180],
    [`${prefix}:tailBin`, 'tailBin', 5, z + reach, 180],
    [`${prefix}:belt3`, 'belt', 6, z, 90],
    [`${prefix}:furnace`, 'furnace', 7, z, 90],
    [`${prefix}:belt4`, 'belt', 8, z, 90],
    [`${prefix}:outBin`, 'outBin', 9, z, 90],
  ];
  if (press) layout.push([`${prefix}:brickPress`, 'brickPress', 7, z + reach, 90]);
  return layout;
}

function deployLoans(f: FactoryState, layout: LayoutEntry[]) {
  if (!f.unlocked || layout.some(([id, , x, z]) =>
    machineAt(f, x, z) || f.machines.some(m => m.id === id))) return 0;
  for (const [id, kind, x, z, rot] of layout) placeMachine(f, kind, x, z, rot, { loaned: true, id });
  return layout.length;
}

export function deployStarterLine(f: FactoryState, includeBrickPress = false): number {
  if (f.machines.length) return 0;
  return deployLoans(f, washingLine('loan', 5, includeBrickPress));
}

/** Only augment the stock S2/S3 layout. Never replace a player's build or reset WIP. */
export function deployTwinLines(f: FactoryState): number {
  if (!f.machines.length) return deployLoans(f, [
    ...washingLine('loan', 2, true), ...washingLine('loan2', 8, true),
  ]);
  const starter = washingLine('loan', 5, true);
  if (f.machines.length < 11 || f.machines.length > 12) return 0;
  for (const [id, kind, x, z, rot] of starter.slice(0, f.machines.length)) {
    const m = machineAt(f, x, z);
    if (!m?.loaned || m.id !== id || m.kind !== kind || m.rot !== rot) return 0;
  }
  return deployLoans(f, [...starter.slice(f.machines.length), ...washingLine('loan2', 10, true, 1)]);
}

export function availableLoanIds(f: FactoryState, kind: MachineKind): string[] {
  const ids = ['loan', 'loan2'].flatMap(prefix => kind === 'belt'
    ? [1, 2, 3, 4].map(i => `${prefix}:belt${i}`) : [`${prefix}:${kind}`]);
  const used = f.machines.filter(m => m.kind === kind && m.loaned).length;
  return ids.filter(id => !f.machines.some(m => m.id === id)).slice(0, Math.max(0, ids.length - used));
}

/** Preflight the whole paste, including loan slots and generated IDs, before spending. */
export function applyBlueprint(
  f: FactoryState, blueprint: unknown, originX: number, originZ: number,
  bag?: InventoryState, useLoans = false,
): { ok: boolean; placed: number; error?: string } {
  const fail = (error: string) => ({ ok: false, placed: 0, error });
  const bp = blueprint as FactoryBlueprint;
  if (!f.unlocked) return fail('先完成首泵通水');
  if (!bp || Object.keys(bp).some(k => !['format', 'version', 'name', 'entries'].includes(k)) ||
      bp.format !== 'wildark.factory.blueprint' || bp.version !== 1 ||
      typeof bp.name !== 'string' || bp.name.length > 256 || !Array.isArray(bp.entries) ||
      !bp.entries.length || bp.entries.length > FACTORY_CONFIG.gridWidth * FACTORY_CONFIG.gridHeight ||
      !isCellInBounds(originX, originZ)) return fail('无效的蓝图格式');

  const cells = new Set<string>();
  const loans = new Map<MachineKind, string[]>();
  const totalCost: Partial<Record<ItemId, number>> = {};
  const plan: { kind: MachineKind; x: number; z: number; rot: RotationStep; id?: string }[] = [];
  let seq = f.nextMachineSeq;
  for (const e of bp.entries) {
    if (!e || !validPlacement(e.kind, e.rot) || !isCellInBounds(e.dx, e.dz) ||
        Object.keys(e).some(k => !['kind', 'dx', 'dz', 'rot'].includes(k))) {
      return fail('请检查蓝图设备、相对格位与 90° 朝向');
    }
    const x = originX + e.dx;
    const z = originZ + e.dz;
    const key = coordinates({ gx: x, gz: z });
    if (!isCellInBounds(x, z)) return fail(`蓝图越界 (${key})`);
    if (cells.has(key) || machineAt(f, x, z)) return fail(`蓝图格位重叠 (${key})`);
    cells.add(key);
    if (useLoans && !loans.has(e.kind)) loans.set(e.kind, availableLoanIds(f, e.kind));
    const id = loans.get(e.kind)?.shift();
    plan.push({ kind: e.kind, x, z, rot: e.rot, id });
    if (id) continue;
    const generated = `fac_${e.kind}_${seq++}`;
    if (!Number.isSafeInteger(seq) || f.machines.some(m => m.id === generated)) {
      return fail('设备编号冲突，未扣料');
    }
    for (const [item, quantity] of Object.entries(FACTORY_CONFIG.machines[e.kind].buildCost)) {
      totalCost[item] = (totalCost[item] ?? 0) + quantity;
    }
  }
  if (bag && !removeItemsAtomic(bag, totalCost)) return fail('蓝图建造所需材料不足，未扣料');
  for (const { kind, x, z, rot, id } of plan) placeMachine(f, kind, x, z, rot, { loaned: !!id, id });
  return { ok: true, placed: plan.length };
}

export interface FactoryLine {
  id: string;
  name: string;
  machineIds: string[];
  paused: boolean;
  buffers: FactoryBuffers;
  waterBufferMl: number;
  allocatedW: number;
  requestedW: number;
  diagnosis: FactoryDiagnosis;
}

export function factoryLines(f: FactoryState): FactoryLine[] {
  // Read pre-migration snapshots without changing the object owned by the save store.
  if (!f.storage && (f.waterBufferMl || factoryItems.some(k => f.buffers[k]))) {
    f = { ...f, machines: f.machines.map(m => ({ ...m })) };
    ensureFactoryStorage(f);
  }
  return traceFactory(f).groups.map(({ id, name, members, paused }) => {
    const { buffers, waterBufferMl } = summarizeStock(members);
    const { allocatedW, requestedW } = powerTotals(members);
    return {
      id, name, machineIds: members.map(m => m.id), paused, buffers, waterBufferMl, allocatedW, requestedW,
      diagnosis: paused ? { code: 'IDLE', message: '本线已暂停' } : factoryDiagnosis(f, members, allocatedW),
    };
  });
}

export function toggleFactoryLine(f: FactoryState, id: string): boolean {
  const group = traceFactory(f).groups.find(g => g.id === id);
  if (!group) return false;
  const paused = !group.paused;
  for (const m of group.members) {
    m.linePaused = paused;
    m.status = paused || !m.enabled ? 'DISABLED' : 'IDLE';
    m.detail = paused ? '本线已暂停' : m.enabled ? '待机中' : '已手动停机';
  }
  refreshPower(f);
  return paused;
}

export function collectFactoryOutputs(f: FactoryState, bag: InventoryState, lineId?: string) {
  if (lineId === undefined) return collectStock(f, bag);
  const line = traceFactory(f).groups.find(g => g.id === lineId);
  return line ? collectStock(f, bag, line.members) : { fe: 0, roadBrick: 0 };
}

export function replenishFactorySeam(f: FactoryState, units: number): number {
  if (!f.unlocked || !Number.isSafeInteger(units) || units <= 0) return 0;
  const previous = f.stats.replenishedOre ?? 0;
  const count = Math.min(units, FACTORY_CONFIG.branchIronUnits - f.branchIronRemaining,
    FACTORY_CONFIG.maxReplenishedOre - previous);
  if (count <= 0) return 0;
  ensureFactoryStorage(f);
  f.branchIronRemaining += count;
  f.stats.replenishedOre = previous + count;
  return count;
}

export function factoryAdvice(f: FactoryState): string {
  const network = traceFactory(f);
  for (const [m, reason] of network.gaps) if (m.enabled) return reason;
  const parked = f.storage?.parked.find(p => p.gx >= 0);
  if (parked) return `${coordinates(parked)} 留有余料，原位重放${FACTORY_CONFIG.machines[parked.kind].name}可取回`;
  const wash = f.machines.find(m => m.kind === 'wash' && (!network.water.has(m) || !network.tails.has(m)));
  if (wash) return `${coordinates(wash)} 的洗矿机需要水泵和尾料箱，直线相隔 1–2 格，中间留空`;
  const kinds = new Set(f.machines.filter(m => m.enabled).map(m => m.kind));
  for (const kind of ['drill', 'mill', 'wash', 'furnace', 'outBin', 'tailBin', 'waterPump'] as const) {
    if (!kinds.has(kind)) return `洗矿线还需要${FACTORY_CONFIG.machines[kind].name}`;
  }
  const unpressed = f.machines.find(m => m.kind === 'tailBin' && !network.presses.has(m));
  return unpressed ? `${coordinates(unpressed)} 尾料箱旁 1–2 格可接压砖机` : '产线已接通 · 各线独立供水、收料';
}
