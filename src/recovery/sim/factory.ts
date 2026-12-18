import factoryData from '../../../data/recovery/factory.json';
import { addItemsAtomic, removeItemsAtomic } from './inventory';
import type { InventoryState, ItemId } from './types';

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
  | 'DISABLED';

export interface PlacedMachine {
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
  code: 'NOMINAL' | 'TAILINGS_FULL' | 'POWER_DEFICIT' | 'SEAM_DEPLETED' | 'NO_WATER' | 'IDLE';
  message: string;
  targetMachineId?: string;
}

export interface FactoryState {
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
  buffers: {
    feOre: number;
    feSand: number;
    feConc: number;
    tailings: number;
    fe: number;
    roadBrick: number;
  };
  tailBinCap: number;
  outBinCap: number;
  machines: PlacedMachine[];
  mergerPointer: number;
  nextMachineSeq: number;
  stats: {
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
    buffers: {
      feOre: 0,
      feSand: 0,
      feConc: 0,
      tailings: 0,
      fe: 0,
      roadBrick: 0,
    },
    tailBinCap: FACTORY_CONFIG.tailBinCap,
    outBinCap: FACTORY_CONFIG.outBinCap,
    machines: [],
    mergerPointer: 0,
    nextMachineSeq: 1,
    stats: {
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

export function isCellInBounds(gx: number, gz: number): boolean {
  return (
    Number.isInteger(gx) &&
    Number.isInteger(gz) &&
    gx >= 0 &&
    gx < FACTORY_CONFIG.gridWidth &&
    gz >= 0 &&
    gz < FACTORY_CONFIG.gridHeight
  );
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
  if (!isCellInBounds(gx, gz)) {
    return { ok: false, error: `坐标 (${gx}, ${gz}) 超出 12×12 地块边界` };
  }
  if (machineAt(factory, gx, gz)) {
    return { ok: false, error: `格位 (${gx}, ${gz}) 已被其他设备占用` };
  }
  const def = FACTORY_CONFIG.machines[kind];
  if (!def) {
    return { ok: false, error: `未知设备类型: ${kind}` };
  }

  const loaned = options.loaned ?? false;
  if (!loaned && options.bag) {
    const cost = def.buildCost as Partial<Record<ItemId, number>>;
    if (!removeItemsAtomic(options.bag, cost)) {
      return { ok: false, error: `建造 ${def.name} 所需材料不足` };
    }
  }

  const id = options.id ?? `fac_${kind}_${factory.nextMachineSeq++}`;
  if (factory.machines.some((m) => m.id === id)) {
    // Rollback cost if explicit duplicate ID
    if (!loaned && options.bag) {
      addItemsAtomic(options.bag, def.buildCost as Partial<Record<ItemId, number>>);
    }
    return { ok: false, error: `重复设备 ID: ${id}` };
  }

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

  // Return any escrowed WIP ingredients cleanly to buffers (zero creation, zero loss)
  for (const [k, qty] of Object.entries(machine.escrow)) {
    if (!qty || qty <= 0) continue;
    if (k in factory.buffers) {
      factory.buffers[k as keyof FactoryState['buffers']] += qty;
    }
  }
  factory.machines.splice(idx, 1);
  return { ok: true };
}

/**
 * Deploys the official loaned S2 starter washing line with fixed IDs on the 12x12 grid.
 * Re-calling reclaims previous loaned instances so borrowing never duplicates machines.
 */
export function deployStarterLine(
  factory: FactoryState,
  includeBrickPress = false
): number {
  // Remove any previous loaned instances first (returning escrow cleanly)
  const loanedIds = factory.machines.filter((m) => m.loaned).map((m) => m.id);
  for (const id of loanedIds) {
    dismantleMachine(factory, id);
  }

  const layout: [string, MachineKind, number, number, RotationStep][] = [
    ['loan:drill', 'drill', 1, 5, 90],
    ['loan:belt1', 'belt', 2, 5, 90],
    ['loan:mill', 'mill', 3, 5, 90],
    ['loan:belt2', 'belt', 4, 5, 90],
    ['loan:wash', 'wash', 5, 5, 90],
    ['loan:waterPump', 'waterPump', 5, 3, 180],
    ['loan:tailBin', 'tailBin', 5, 7, 180],
    ['loan:belt3', 'belt', 6, 5, 90],
    ['loan:furnace', 'furnace', 7, 5, 90],
    ['loan:belt4', 'belt', 8, 5, 90],
    ['loan:outBin', 'outBin', 9, 5, 90],
  ];

  if (includeBrickPress) {
    layout.push(['loan:brickPress', 'brickPress', 7, 7, 90]);
  }

  let placed = 0;
  for (const [id, kind, gx, gz, rot] of layout) {
    const res = placeMachine(factory, kind, gx, gz, rot, { loaned: true, id });
    if (res.ok) placed++;
  }
  factory.unlocked = true;
  return placed;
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
 * Atomically pastes a blueprint at (originX, originZ): pre-validates all bounds, overlaps,
 * and total material costs before placing a single machine (zero deduction on failure).
 */
export function applyBlueprint(
  factory: FactoryState,
  blueprint: FactoryBlueprint,
  originX: number,
  originZ: number,
  bag?: InventoryState
): { ok: boolean; placed: number; error?: string } {
  if (blueprint.format !== 'wildark.factory.blueprint' || blueprint.version !== 1) {
    return { ok: false, placed: 0, error: '无效的蓝图格式' };
  }
  const seenCells = new Set<string>();
  const totalCost: Partial<Record<ItemId, number>> = {};

  for (const entry of blueprint.entries) {
    const gx = originX + entry.dx;
    const gz = originZ + entry.dz;
    const key = `${gx},${gz}`;
    if (!isCellInBounds(gx, gz)) {
      return { ok: false, placed: 0, error: `蓝图越界: (${gx}, ${gz})` };
    }
    if (seenCells.has(key) || machineAt(factory, gx, gz)) {
      return { ok: false, placed: 0, error: `蓝图格位重叠: (${gx}, ${gz})` };
    }
    seenCells.add(key);
    const def = FACTORY_CONFIG.machines[entry.kind];
    if (!def) return { ok: false, placed: 0, error: `蓝图包含未知设备: ${entry.kind}` };
    for (const [itemId, qty] of Object.entries(def.buildCost)) {
      totalCost[itemId as ItemId] = (totalCost[itemId as ItemId] ?? 0) + (qty ?? 0);
    }
  }

  if (bag && !removeItemsAtomic(bag, totalCost)) {
    return { ok: false, placed: 0, error: '蓝图建造所需材料不足，未扣料' };
  }

  let placed = 0;
  for (const entry of blueprint.entries) {
    const res = placeMachine(factory, entry.kind, originX + entry.dx, originZ + entry.dz, entry.rot, {
      loaned: false,
    });
    if (res.ok) placed++;
  }
  return { ok: true, placed };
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

export function collectFactoryOutputs(
  factory: FactoryState,
  bag: InventoryState
): { fe: number; roadBrick: number } {
  let feMoved = 0;
  let brickMoved = 0;
  while (factory.buffers.fe > 0 && addItemsAtomic(bag, { fe: 1 })) {
    factory.buffers.fe -= 1;
    factory.stats.collectedIngots += 1;
    feMoved += 1;
  }
  while (factory.buffers.roadBrick > 0 && addItemsAtomic(bag, { roadBrick: 1 })) {
    factory.buffers.roadBrick -= 1;
    factory.stats.collectedBricks += 1;
    brickMoved += 1;
  }
  return { fe: feMoved, roadBrick: brickMoved };
}

function getActiveSeamRemaining(factory: FactoryState): number {
  return factory.seamMode === 'sample'
    ? factory.sampleSeamRemaining
    : factory.branchIronRemaining;
}

function deductActiveSeam(factory: FactoryState, units: number): boolean {
  if (factory.seamMode === 'sample') {
    if (factory.sampleSeamRemaining < units) return false;
    factory.sampleSeamRemaining -= units;
    return true;
  }
  if (factory.branchIronRemaining < units) return false;
  factory.branchIronRemaining -= units;
  return true;
}

/**
 * Advances the S2 automated industrial factory by one exact 100ms integer step.
 * Phase 1: determine which machines want power and allocate by strict priority (1..5).
 * Phase 2: execute funded machines with atomic escrow, output reservation, and tailings cap.
 * Phase 3: compute single upstream actionable root-cause diagnosis.
 */
export function stepFactory(factory: FactoryState): void {
  if (!factory.unlocked || factory.machines.length === 0) {
    factory.requestedW = 0;
    factory.allocatedW = 0;
    return;
  }

  factory.tick += 1;

  // Determine active demand & priority list
  interface Candidate {
    machine: PlacedMachine;
    watts: number;
    priority: number;
    ready: boolean;
    preReason: MachineStatus;
    preDetail: string;
  }

  const candidates: Candidate[] = [];
  const hasTailBin = factory.machines.some((m) => m.kind === 'tailBin' && m.enabled);
  const hasOutBin = factory.machines.some((m) => m.kind === 'outBin' && m.enabled);

  for (const m of factory.machines) {
    const def = FACTORY_CONFIG.machines[m.kind];
    if (!m.enabled) {
      m.status = 'DISABLED';
      m.detail = '已手动停机';
      continue;
    }
    if (def.watts === 0) {
      m.status = 'RUNNING';
      m.detail =
        m.kind === 'tailBin'
          ? `尾料 ${factory.buffers.tailings}/${factory.tailBinCap}`
          : m.kind === 'outBin'
          ? `铁锭 ${factory.buffers.fe} · 路基砖 ${factory.buffers.roadBrick}`
          : '输送中 (1 件/秒)';
      continue;
    }

    let ready = false;
    let preReason: MachineStatus = 'IDLE';
    let preDetail = '待机中';

    if (m.kind === 'waterPump') {
      if (factory.waterBufferMl < factory.waterBufferCapMl) {
        ready = true;
      } else {
        preReason = 'IDLE';
        preDetail = '水压已满，按需待机';
      }
    } else if (m.kind === 'drill') {
      if (m.inProgress || getActiveSeamRemaining(factory) >= 1) {
        ready = true;
      } else {
        preReason = 'SEAM_DEPLETED';
        preDetail = '矿带储量已采尽';
      }
    } else if (m.kind === 'mill') {
      if (m.inProgress || factory.buffers.feOre >= 1) {
        ready = true;
      } else {
        preReason = 'STARVED';
        preDetail = '等待浅钻输送铁矿';
      }
    } else if (m.kind === 'wash') {
      const tailCap = hasTailBin ? factory.tailBinCap : 0;
      if (factory.buffers.tailings >= tailCap) {
        preReason = 'TAILINGS_FULL';
        preDetail = `尾料箱已满 (${factory.buffers.tailings}/${tailCap})，请接入压砖机`;
      } else if (m.inProgress) {
        ready = true;
      } else if (factory.waterBufferMl < 1000) {
        preReason = 'NO_WATER';
        preDetail = '缺洗矿用水 (需 1.0 L)';
      } else if (factory.buffers.feSand < 2) {
        preReason = 'STARVED';
        preDetail = '等待破碎机输送 2 份铁砂';
      } else {
        ready = true;
      }
    } else if (m.kind === 'furnace') {
      const outUsed = factory.buffers.fe + factory.buffers.roadBrick;
      if (hasOutBin && outUsed >= factory.outBinCap) {
        preReason = 'OUTPUT_FULL';
        preDetail = '成品仓已满';
      } else if (m.inProgress || factory.buffers.feConc >= 1) {
        ready = true;
      } else {
        preReason = 'STARVED';
        preDetail = '等待洗矿机输送精铁矿';
      }
    } else if (m.kind === 'brickPress') {
      const outUsed = factory.buffers.fe + factory.buffers.roadBrick;
      if (hasOutBin && outUsed >= factory.outBinCap) {
        preReason = 'OUTPUT_FULL';
        preDetail = '成品仓已满';
      } else if (m.inProgress || factory.buffers.tailings >= 2) {
        ready = true;
      } else {
        preReason = 'STARVED';
        preDetail = '等待尾料箱累计 2 份尾料';
      }
    }

    candidates.push({
      machine: m,
      watts: def.watts,
      priority: def.priority,
      ready,
      preReason,
      preDetail,
    });
  }

  // Priority power allocation (lower priority number = protected first)
  candidates.sort((a, b) => a.priority - b.priority || (a.machine.id < b.machine.id ? -1 : 1));
  let requestedW = 0;
  let allocatedW = 0;
  let budgetW = factory.sourceW;

  for (const c of candidates) {
    const m = c.machine;
    if (!c.ready) {
      m.status = c.preReason;
      m.detail = c.preDetail;
      continue;
    }
    requestedW += c.watts;
    if (budgetW < c.watts) {
      m.status = 'POWER_SHED';
      m.detail = `欠电减载停机（需 ${(c.watts / 1000).toFixed(0)} kW，余 ${(budgetW / 1000).toFixed(0)} kW）`;
      continue;
    }
    budgetW -= c.watts;
    allocatedW += c.watts;
    executeFundedMachine(factory, m);
  }

  factory.requestedW = requestedW;
  factory.allocatedW = allocatedW;
  factory.diagnosis = diagnoseFactory(factory);
}

function executeFundedMachine(factory: FactoryState, m: PlacedMachine): void {
  const def = FACTORY_CONFIG.machines[m.kind];

  if (m.kind === 'waterPump') {
    const add = Math.min(100, factory.waterBufferCapMl - factory.waterBufferMl);
    factory.waterBufferMl += add;
    m.status = 'RUNNING';
    m.detail = `供水中 (${(factory.waterBufferMl / 1000).toFixed(1)} L)`;
    return;
  }

  // Start new batch if idle
  if (!m.inProgress) {
    if (m.kind === 'drill') {
      if (!deductActiveSeam(factory, 1)) {
        m.status = 'SEAM_DEPLETED';
        m.detail = '矿带储量已采尽';
        return;
      }
      factory.stats.extractedOre += 1;
      m.escrow = { feOre: 1 };
      m.inProgress = true;
      m.ticksDone = 0;
    } else if (m.kind === 'mill') {
      if (factory.buffers.feOre < 1) return;
      factory.buffers.feOre -= 1;
      m.escrow = { feOre: 1 };
      m.inProgress = true;
      m.ticksDone = 0;
    } else if (m.kind === 'wash') {
      if (factory.buffers.feSand < 2 || factory.waterBufferMl < 1000) return;
      factory.buffers.feSand -= 2;
      factory.waterBufferMl -= 1000;
      m.escrow = { feSand: 2 };
      m.inProgress = true;
      m.ticksDone = 0;
    } else if (m.kind === 'furnace') {
      if (factory.buffers.feConc < 1) return;
      factory.buffers.feConc -= 1;
      m.escrow = { feConc: 1 };
      m.inProgress = true;
      m.ticksDone = 0;
    } else if (m.kind === 'brickPress') {
      if (factory.buffers.tailings < 2) return;
      factory.buffers.tailings -= 2;
      m.escrow = { tailings: 2 };
      m.inProgress = true;
      m.ticksDone = 0;
    }
  }

  // Advance active batch by 1 tick
  if (m.inProgress) {
    m.ticksDone += 1;
    m.status = 'RUNNING';
    const pct = Math.round((m.ticksDone / def.cycleTicks) * 100);
    m.detail = `运转中 · ${pct}%`;

    if (m.ticksDone >= def.cycleTicks) {
      if (m.kind === 'drill') {
        factory.buffers.feOre += 1;
      } else if (m.kind === 'mill') {
        factory.buffers.feSand += 2;
        factory.stats.crushedSand += 2;
      } else if (m.kind === 'wash') {
        factory.buffers.feConc += 2;
        factory.buffers.tailings += 1;
        factory.stats.washedConc += 2;
        factory.stats.washedTailings += 1;
      } else if (m.kind === 'furnace') {
        factory.buffers.fe += 1;
        factory.stats.smeltedIngots += 1;
      } else if (m.kind === 'brickPress') {
        factory.buffers.roadBrick += 1;
        factory.stats.pressedBricks += 1;
      }
      m.escrow = {};
      m.inProgress = false;
      m.ticksDone = 0;
    }
  }
}

/**
 * Reports the single most upstream actionable bottleneck (Plan §5.2 item 6).
 */
export function diagnoseFactory(factory: FactoryState): FactoryDiagnosis {
  const tailBlocked = factory.machines.find((m) => m.status === 'TAILINGS_FULL');
  if (tailBlocked) {
    return {
      code: 'TAILINGS_FULL',
      message: `洗矿机停了，尾料箱已满 (${factory.buffers.tailings}/${factory.tailBinCap}) — 接上压砖机消除堵塞`,
      targetMachineId: tailBlocked.id,
    };
  }

  const powerShed = factory.machines.find((m) => m.status === 'POWER_SHED');
  if (powerShed) {
    const deficitKw = ((factory.requestedW - factory.sourceW) / 1000).toFixed(1);
    const pct = Math.round((factory.allocatedW / Math.max(1, factory.requestedW)) * 100);
    return {
      code: 'POWER_DEFICIT',
      message: `供电不足 ${(factory.sourceW / 1000).toFixed(0)} / ${(factory.requestedW / 1000).toFixed(0)} kW（缺电 ${deficitKw} kW · 实载 ${pct}%，已优先保护泵与电炉）`,
      targetMachineId: powerShed.id,
    };
  }

  const noWater = factory.machines.find((m) => m.status === 'NO_WATER');
  if (noWater) {
    return {
      code: 'NO_WATER',
      message: '洗矿机缺水，检查工业供水泵供电状态',
      targetMachineId: noWater.id,
    };
  }

  const depleted = factory.machines.find((m) => m.status === 'SEAM_DEPLETED');
  if (depleted) {
    return {
      code: 'SEAM_DEPLETED',
      message: '当前矿带储量已采尽，可切换矿带或重置样本测试带',
      targetMachineId: depleted.id,
    };
  }

  if (factory.machines.some((m) => m.status === 'RUNNING')) {
    return {
      code: 'NOMINAL',
      message: `产线正常运转 · ${(factory.allocatedW / 1000).toFixed(0)} / ${(factory.sourceW / 1000).toFixed(0)} kW · 稳态标尺 30 铁锭/分`,
    };
  }

  return {
    code: 'IDLE',
    message: '产线待机中，可一键部署 S2 洗矿线',
  };
}

/**
 * Exact conservation check for the S2 factory pipeline (ore, sand, conc, tailings, ingots, bricks).
 */
export function verifyFactoryConservation(factory: FactoryState): { ok: boolean; errors: string[] } {
  const errors: string[] = [];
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
