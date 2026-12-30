import { installedGridIron } from '../../power/PowerGridSim';
import { validEstate } from './farmEstate';
import { openFeeder, validGrid } from './gridSupply';
import {balanced,exchange} from './intertie';
import { sampleProduction } from './networkMetrics';
import { stepDistrict } from './district';
import { tickDistribution } from './distribution';
import {
  addItemPartial,
  countInInventory,
  createInventory,
  freeSpaceForItem,
  inventoryTotals,
  removeItemsAtomic,
} from './inventory';
import {
  FACTORY_CONFIG,
  collectFactoryOutputs as rawCollectFactoryOutputs,
  createFactoryState,
} from './factory';
import { computeSeedbedStage, createEcologyState, stepEcology } from './ecology';
import { verifyEcologyConservation } from './ecologyAudit';
import { advanceClimate, phaseIndex } from './climate';
import { validRunoff } from './homeWater';
import { bottleCapacity, tickHomestead, validateHomestead } from './homestead';
import { resolveStarterLayout } from './seed';
import {
  GENERATOR_VERSION,
  ITEM_BY_ID,
  ITEMS,
  RECIPE_BY_ID,
  SCHEMA_VERSION,
  TICK_MS,
  WORLD_CONFIG,
  type AnchorCandidate,
  type BenchStopReason,
  type DepositDef,
  type FractureReceipt,
  type IndustrialStock,
  type ItemId,
  type PendingDrop,
  type PumpStopReason,
  type RecipeId,
  type RecoverySnapshot,
  type StepOptions,
  type StepResult,
  type VeinState,
} from './types';

const MAX_DIAGNOSTICS = 32;
const FIRST_IRRIGATION_RECEIPT = 'reward:first_irrigation';

function addRecord(
  target: Partial<Record<ItemId, number>>,
  itemId: ItemId,
  qty: number
): void {
  if (qty === 0) return;
  const next = (target[itemId] ?? 0) + qty;
  if (next <= 0) delete target[itemId];
  else target[itemId] = next;
}

function totalRecordCount(rec: Partial<Record<ItemId, number>>): number {
  let sum = 0;
  for (const qty of Object.values(rec)) {
    sum += qty ?? 0;
  }
  return sum;
}

function energyPerTick(watts: number): number {
  // Exact integer joules per tick: watts * (tickMs / 1000)
  return Math.trunc((watts * TICK_MS) / 1000);
}

function pushDiagnostic(state: RecoverySnapshot, code: string, message: string): void {
  state.diagnostics.push({ tick: state.header.tick, code, message });
  if (state.diagnostics.length > MAX_DIAGNOSTICS) {
    state.diagnostics.splice(0, state.diagnostics.length - MAX_DIAGNOSTICS);
  }
}

export interface CreateWorldOptions {
  worldId?: string;
  seed?: number;
  anchors?: readonly AnchorCandidate[];
  fallbackAnchorIds?: readonly string[];
  bagSlots?: number;
  bagStackMax?: number;
  benchOutputCap?: number;
}

export function createRecoveryWorld(options: CreateWorldOptions = {}): RecoverySnapshot {
  const seed = options.seed ?? WORLD_CONFIG.defaultSeed;
  const worldId = options.worldId ?? `recovery-${seed}`;
  const anchors = options.anchors ?? (WORLD_CONFIG.anchors as AnchorCandidate[]);
  const fallbackIds = options.fallbackAnchorIds ?? WORLD_CONFIG.fallbackAnchorIds;
  const deposits = WORLD_CONFIG.deposits as DepositDef[];

  const layout = resolveStarterLayout(
    seed,
    anchors,
    deposits,
    fallbackIds,
    WORLD_CONFIG.regionId,
    GENERATOR_VERSION
  );

  if (!layout) {
    throw new Error(`Unable to place starter deposits for seed ${seed}: insufficient valid anchors`);
  }

  const veins: VeinState[] = layout.placements.map(({ deposit, anchor }) => ({
    veinId: `${WORLD_CONFIG.regionId}.${deposit.id}`,
    depositId: deposit.id,
    anchorId: anchor.id,
    itemId: deposit.itemId,
    label: deposit.label,
    originalUnits: deposit.units,
    remainingUnits: deposit.units,
    claimedCells: [],
    epoch: 1,
    position: { x: anchor.x, y: anchor.y, z: anchor.z },
  }));

  const snapshot: RecoverySnapshot = {
    header: {
      schemaVersion: SCHEMA_VERSION,
      generatorVersion: GENERATOR_VERSION,
      worldId,
      regionId: WORLD_CONFIG.regionId,
      seed,
      tick: 0,
      revision: 1,
      mode: 'cave',
    },
    veins,
    pendingDrops: [],
    seenReceipts: [],
    bag: createInventory(
      options.bagSlots ?? WORLD_CONFIG.bag.slots,
      options.bagStackMax ?? WORLD_CONFIG.bag.stackMax
    ),
    bench: {
      queue: [],
      activeJob: null,
      output: {},
      outputCap: options.benchOutputCap ?? WORLD_CONFIG.bench.outputCap,
      paused: false,
      lastReason: 'IDLE',
      lastDetail: '待机中，靠近按 F 打开检修台下单',
      nextJobSeq: 1,
    },
    battery: {
      energyJ: WORLD_CONFIG.battery.initialJ,
      capJ: WORLD_CONFIG.battery.capJ,
      maxW: WORLD_CONFIG.battery.maxW,
      crankW: WORLD_CONFIG.battery.crankW,
      switchOn: true,
      totalCrankedJ: 0,
      totalSpentJ: 0,
      lastDrawW: 0,
    },
    pump: {
      installedKits: 0,
      requiredKits: WORLD_CONFIG.pump.install.kit,
      powerOn: false,
      valveOpen: false,
      pipeConnected: true,
      watts: WORLD_CONFIG.pump.watts,
      rateMlPerTick: WORLD_CONFIG.pump.rateMlPerTick,
      lastReason: 'MISSING_KITS',
      lastDetail: `缺泵件 0/${WORLD_CONFIG.pump.install.kit}`,
    },
    tank: {
      waterMl: WORLD_CONFIG.pump.sourceInitialMl,
      capacityMl: WORLD_CONFIG.pump.sourceCapMl,
      initialMl: WORLD_CONFIG.pump.sourceInitialMl,
    },
    seedbed: {
      waterMl: 0,
      capacityMl: WORLD_CONFIG.pump.targetMl,
      stage: 0,
    },
    rewards: {
      firstIrrigation: false,
      firstIrrigationTick: null,
      unlocks: [],
      grantedReceipts: [],
    },
    ledger: {
      mined: {},
      produced: {},
      granted: {},
      consumed: {},
    },
    diagnostics: [],
    layoutFallbackUsed: layout.usedFallback,
    factory: createFactoryState(false),
  };

  if (layout.diagnostic) {
    pushDiagnostic(snapshot, 'LAYOUT_FALLBACK', layout.diagnostic);
  }

  return snapshot;
}

export function cloneSnapshot(state: RecoverySnapshot): RecoverySnapshot {
  return JSON.parse(JSON.stringify(state)) as RecoverySnapshot;
}

/**
 * Increments every vein's runtime physics epoch on sandbox reset so stale rigid-body
 * handles/receipts from the cleared physics world can never pay out.
 * Never restores mined units, never deletes bag/drops/WIP/water/rewards.
 */
export function advanceEpochForReset(state: RecoverySnapshot): void {
  for (const vein of state.veins) {
    vein.epoch += 1;
  }
  state.header.revision += 1;
}

/**
 * Commits a confirmed physical fracture receipt into the shared vein ledger.
 * Only eligible registered veins with `fractured && !silent && matching epoch`
 * and unused `receiptId` deduct reserve and spawn a single PendingDrop.
 */
export function observeFracture(
  state: RecoverySnapshot,
  receipt: FractureReceipt
): PendingDrop | null {
  if (!receipt.fractured || receipt.silent) return null;
  if (!Number.isSafeInteger(receipt.units) || receipt.units <= 0) return null;
  if (state.seenReceipts.includes(receipt.receiptId)) return null;

  const vein = state.veins.find((v) => v.veinId === receipt.veinId);
  if (!vein) return null;
  if (vein.epoch !== receipt.epoch) return null;
  if (vein.remainingUnits <= 0) return null;

  // Shared reserve across cave/terrain modes: deduplicate any claimed cells
  let unitsToExtract = Math.min(vein.remainingUnits, receipt.units);
  if (receipt.cellIds && receipt.cellIds.length > 0) {
    const freshCells = receipt.cellIds.filter(
      (c) => Number.isSafeInteger(c) && !vein.claimedCells.includes(c)
    );
    unitsToExtract = Math.min(vein.remainingUnits, freshCells.length);
    if (unitsToExtract <= 0) {
      state.seenReceipts.push(receipt.receiptId);
      return null;
    }
    for (let i = 0; i < unitsToExtract; i++) {
      vein.claimedCells.push(freshCells[i]);
    }
  } else {
    // Cave mode consumes the next unclaimed sequential cell slots
    let nextCell = 0;
    for (let i = 0; i < unitsToExtract; i++) {
      while (vein.claimedCells.includes(nextCell)) nextCell++;
      vein.claimedCells.push(nextCell);
      nextCell++;
    }
  }

  vein.remainingUnits -= unitsToExtract;
  state.seenReceipts.push(receipt.receiptId);
  addRecord(state.ledger.mined, vein.itemId, unitsToExtract);

  const drop: PendingDrop = {
    dropId: `drop:${receipt.receiptId}`,
    veinId: vein.veinId,
    itemId: vein.itemId,
    qty: unitsToExtract,
    position: {
      x: receipt.position.x,
      y: receipt.position.y,
      z: receipt.position.z,
    },
    inRecoveryBox: false,
  };
  state.pendingDrops.push(drop);
  state.header.revision += 1;
  return drop;
}

/**
 * Transfers as much of a PendingDrop as fits in the player's bag.
 * Partial pickup preserves the exact remainder on the drop (never loses or duplicates).
 */
export function collectDrop(
  state: RecoverySnapshot,
  dropId: string
): { collected: number; remaining: number; itemId: ItemId | null } {
  const index = state.pendingDrops.findIndex((d) => d.dropId === dropId);
  if (index < 0) return { collected: 0, remaining: 0, itemId: null };
  const drop = state.pendingDrops[index];
  const added = addItemPartial(state.bag, drop.itemId, drop.qty);
  if (added > 0) {
    drop.qty -= added;
    if (drop.qty <= 0) {
      state.pendingDrops.splice(index, 1);
    }
    state.header.revision += 1;
  }
  return { collected: added, remaining: drop.qty, itemId: drop.itemId };
}

/**
 * Moves unreachable pending drops into the yard recovery box (找回箱).
 */
export function relocateDropsToRecoveryBox(
  state: RecoverySnapshot,
  predicate?: (drop: PendingDrop) => boolean
): number {
  let moved = 0;
  const boxPos = WORLD_CONFIG.yard.recoveryBox;
  for (const drop of state.pendingDrops) {
    if (drop.inRecoveryBox) continue;
    if (predicate && !predicate(drop)) continue;
    drop.inRecoveryBox = true;
    drop.position = { x: boxPos.x, y: boxPos.y, z: boxPos.z };
    moved++;
  }
  if (moved > 0) state.header.revision += 1;
  return moved;
}

export function collectRecoveryBox(state: RecoverySnapshot): number {
  let total = 0;
  const ids = state.pendingDrops.filter((d) => d.inRecoveryBox).map((d) => d.dropId);
  for (const id of ids) {
    total += collectDrop(state, id).collected;
  }
  return total;
}

/**
 * Counts an item across player bag + bench output tray (accessible to bench crafting).
 */
export function countAvailableForBench(state: RecoverySnapshot, itemId: ItemId): number {
  return countInInventory(state.bag, itemId) + (state.bench.output[itemId] ?? 0);
}

/**
 * Counts an item across all player-owned locations (bag, bench output, escrow, pending drops).
 */
export function countTotalOwned(state: RecoverySnapshot, itemId: ItemId): number {
  let total = countAvailableForBench(state, itemId);
  if (state.bench.activeJob) {
    total += state.bench.activeJob.escrow[itemId] ?? 0;
  }
  for (const drop of state.pendingDrops) {
    if (drop.itemId === itemId) total += drop.qty;
  }
  return total;
}

function consumeForBenchAtomic(
  state: RecoverySnapshot,
  input: Partial<Record<ItemId, number>>
): boolean {
  for (const [rawId, rawQty] of Object.entries(input)) {
    const qty = rawQty ?? 0;
    if (qty <= 0) continue;
    if (countAvailableForBench(state, rawId as ItemId) < qty) return false;
  }
  for (const [rawId, rawQty] of Object.entries(input)) {
    let left = rawQty ?? 0;
    if (left <= 0) continue;
    const itemId = rawId as ItemId;
    const fromTray = Math.min(left, state.bench.output[itemId] ?? 0);
    if (fromTray > 0) {
      addRecord(state.bench.output, itemId, -fromTray);
      left -= fromTray;
    }
    if (left > 0) {
      const ok = removeItemsAtomic(state.bag, { [itemId]: left });
      if (!ok) {
        throw new Error(`Invariant failure consuming ${itemId} from bag`);
      }
    }
  }
  return true;
}

export function queueRecipe(
  state: RecoverySnapshot,
  recipeId: RecipeId,
  count = 1
): number {
  if (!RECIPE_BY_ID.has(recipeId) || !Number.isSafeInteger(count) || count <= 0) return 0;
  const maxQueue = WORLD_CONFIG.bench.maxQueue;
  const room = Math.max(0, maxQueue - state.bench.queue.length);
  const toAdd = Math.min(count, room);
  for (let i = 0; i < toAdd; i++) {
    state.bench.queue.push(recipeId);
  }
  if (toAdd > 0) state.header.revision += 1;
  return toAdd;
}

/**
 * One-click missing-material queue for the S1 pump repair:
 * queues only the batches still needed to reach 2 installed kits, based on
 * current installed kits, inventory/tray stock, active WIP, and existing queue.
 */
export function queueMissingForPump(state: RecoverySnapshot): number {
  const neededKitsTotal = Math.max(0, state.pump.requiredKits - state.pump.installedKits);
  const ownedKits =
    countAvailableForBench(state, 'kit') +
    (state.bench.activeJob?.recipeId === 'kit' ? 1 : 0) +
    state.bench.queue.filter((r) => r === 'kit').length;
  const kitsToQueue = Math.max(0, neededKitsTotal - ownedKits);

  const totalKitsPlanned =
    kitsToQueue + state.bench.queue.filter((r) => r === 'kit').length;
  const feNeeded = totalKitsPlanned * 4;
  const cuNeeded = totalKitsPlanned * 2;

  const fePlanned =
    countAvailableForBench(state, 'fe') +
    (state.bench.activeJob?.recipeId === 'fe' ? 1 : 0) +
    state.bench.queue.filter((r) => r === 'fe').length;
  const cuPlanned =
    countAvailableForBench(state, 'cu') +
    (state.bench.activeJob?.recipeId === 'cu' ? 1 : 0) +
    state.bench.queue.filter((r) => r === 'cu').length;

  const feToQueue = Math.min(
    Math.max(0, feNeeded - fePlanned),
    countAvailableForBench(state, 'feOre')
  );
  const cuToQueue = Math.min(
    Math.max(0, cuNeeded - cuPlanned),
    countAvailableForBench(state, 'cuOre')
  );

  let added = 0;
  // Insert smelting batches before kit batches so serial execution succeeds seamlessly
  const smeltBatches: RecipeId[] = [];
  for (let i = 0; i < feToQueue; i++) smeltBatches.push('fe');
  for (let i = 0; i < cuToQueue; i++) smeltBatches.push('cu');

  if (smeltBatches.length > 0) {
    const firstKitIdx = state.bench.queue.indexOf('kit');
    const room = Math.max(0, WORLD_CONFIG.bench.maxQueue - state.bench.queue.length);
    const slice = smeltBatches.slice(0, room);
    if (firstKitIdx >= 0) {
      state.bench.queue.splice(firstKitIdx, 0, ...slice);
    } else {
      state.bench.queue.push(...slice);
    }
    added += slice.length;
  }

  added += queueRecipe(state, 'kit', kitsToQueue);
  if (added > 0) state.header.revision += 1;
  return added;
}

export function clearBenchQueue(state: RecoverySnapshot): number {
  const n = state.bench.queue.length;
  if (n > 0) {
    state.bench.queue.length = 0;
    state.header.revision += 1;
  }
  return n;
}

export function toggleBenchPause(state: RecoverySnapshot, paused?: boolean): boolean {
  const next = paused ?? !state.bench.paused;
  if (state.bench.paused !== next) {
    state.bench.paused = next;
    state.header.revision += 1;
  }
  return state.bench.paused;
}

/**
 * Transfers finished outputs from bench output tray to player's bag.
 */
export function collectBenchOutput(
  state: RecoverySnapshot,
  targetItem?: ItemId
): Partial<Record<ItemId, number>> {
  const moved: Partial<Record<ItemId, number>> = {};
  const entries = Object.entries(state.bench.output) as [ItemId, number][];
  let anyMoved = false;
  for (const [itemId, qty] of entries) {
    if (!qty || qty <= 0) continue;
    if (targetItem && itemId !== targetItem) continue;
    const added = addItemPartial(state.bag, itemId, qty);
    if (added > 0) {
      addRecord(state.bench.output, itemId, -added);
      addRecord(moved, itemId, added);
      anyMoved = true;
    }
  }
  if (anyMoved) state.header.revision += 1;
  return moved;
}

/**
 * Hand-cranks the battery box for `ticks` of 100ms (default 10 ticks = 1s = +3,000 J).
 * Clamps cleanly at capJ (240,000 J).
 */
export function crankBattery(
  state: RecoverySnapshot,
  ticks = WORLD_CONFIG.battery.crankPressTicks
): number {
  if (!Number.isSafeInteger(ticks) || ticks <= 0) return 0;
  const perTick = energyPerTick(state.battery.crankW);
  const desired = perTick * ticks;
  const room = Math.max(0, state.battery.capJ - state.battery.energyJ);
  const added = Math.min(room, desired);
  if (added > 0) {
    state.battery.energyJ += added;
    state.battery.totalCrankedJ += added;
    state.header.revision += 1;
  }
  return added;
}

export function toggleBatterySwitch(state: RecoverySnapshot, on?: boolean): boolean {
  const next = on ?? !state.battery.switchOn;
  if (state.battery.switchOn !== next) {
    state.battery.switchOn = next;
    state.header.revision += 1;
  }
  return state.battery.switchOn;
}

/**
 * Installs carried pump kits from player's bag into the pump.
 * Returns how many kits were installed (0..remainingRequired).
 */
export function installPumpKits(state: RecoverySnapshot): number {
  const need = Math.max(0, state.pump.requiredKits - state.pump.installedKits);
  if (need <= 0) return 0;
  const carried = countInInventory(state.bag, 'kit');
  const installCount = Math.min(need, carried);
  if (installCount <= 0) return 0;
  const ok = removeItemsAtomic(state.bag, { kit: installCount });
  if (!ok) return 0;
  state.pump.installedKits += installCount;
  state.header.revision += 1;
  refreshPumpReason(state);
  return installCount;
}

export function togglePumpPower(state: RecoverySnapshot, on?: boolean): boolean {
  const next = on ?? !state.pump.powerOn;
  if (state.pump.powerOn !== next) {
    state.pump.powerOn = next;
    state.header.revision += 1;
    refreshPumpReason(state);
  }
  return state.pump.powerOn;
}

export function togglePumpValve(state: RecoverySnapshot, open?: boolean): boolean {
  const next = open ?? !state.pump.valveOpen;
  if (state.pump.valveOpen !== next) {
    state.pump.valveOpen = next;
    state.header.revision += 1;
    refreshPumpReason(state);
  }
  return state.pump.valveOpen;
}

export function togglePipeConnection(state: RecoverySnapshot, connected?: boolean): boolean {
  const next = connected ?? !state.pump.pipeConnected;
  if (state.pump.pipeConnected !== next) {
    state.pump.pipeConnected = next;
    state.header.revision += 1;
    refreshPumpReason(state);
  }
  return state.pump.pipeConnected;
}

function refreshPumpReason(state: RecoverySnapshot): void {
  const { pump, seedbed, tank, battery } = state;
  if (seedbed.waterMl >= seedbed.capacityMl) {
    pump.lastReason = 'SEEDBED_FULL';
    pump.lastDetail = '苗床已达 10.0 L，水泵已自动停机';
  } else if (pump.installedKits < pump.requiredKits) {
    pump.lastReason = 'MISSING_KITS';
    pump.lastDetail = `缺泵件 ${pump.installedKits}/${pump.requiredKits}`;
  } else if (!pump.pipeConnected) {
    pump.lastReason = 'PIPE_DISCONNECTED';
    pump.lastDetail = '引水管已断开，接通管段后继续送水';
  } else if (!pump.valveOpen) {
    pump.lastReason = 'VALVE_CLOSED';
    pump.lastDetail = '水阀未打开，拧开阀门开始引水';
  } else if (!battery.switchOn || !pump.powerOn) {
    pump.lastReason = 'POWER_OFF';
    pump.lastDetail = !battery.switchOn ? '电池总闸已断开' : '水泵电源未合闸';
  } else if (tank.waterMl < pump.rateMlPerTick) {
    pump.lastReason = 'SOURCE_DRY';
    pump.lastDetail = '检修水箱缺水，水泵停机保护';
  } else if (battery.energyJ < energyPerTick(pump.watts)) {
    pump.lastReason = 'NO_ENERGY';
    pump.lastDetail = '电池余量不足，手摇电池箱充能后继续';
  } else {
    pump.lastReason = 'RUNNING';
    pump.lastDetail = '供水中 · 1.0 L/s (2 kW)';
  }
}

function describeMissingInput(
  state: RecoverySnapshot,
  input: Partial<Record<ItemId, number>>
): string {
  const parts: string[] = [];
  for (const [rawId, rawQty] of Object.entries(input)) {
    const need = rawQty ?? 0;
    const have = countAvailableForBench(state, rawId as ItemId);
    if (have < need) {
      const def = ITEM_BY_ID.get(rawId as ItemId);
      parts.push(`缺 ${need - have} ${def?.name ?? rawId}`);
    }
  }
  return parts.length > 0 ? parts.join('、') : '原料不足';
}

function grantFirstIrrigationRewards(state: RecoverySnapshot): boolean {
  if (state.rewards.firstIrrigation) return false;
  if (state.seedbed.waterMl < state.seedbed.capacityMl) return false;

  state.rewards.firstIrrigation = true;
  state.rewards.firstIrrigationTick = state.header.tick;

  if (!state.rewards.unlocks.includes('seeding_blueprint')) {
    state.rewards.unlocks.push('seeding_blueprint');
  }
  state.ecology = createEcologyState();
  state.factory ??= createFactoryState(true);
  state.factory.unlocked = true;

  if (!state.rewards.grantedReceipts.includes(FIRST_IRRIGATION_RECEIPT)) {
    state.rewards.grantedReceipts.push(FIRST_IRRIGATION_RECEIPT);
    addRecord(state.ledger.granted, 'flowerSeedBag', 1);
    const added = addItemPartial(state.bag, 'flowerSeedBag', 1);
    if (added < 1) {
      // Bag full at completion: place reward safely in recovery box, never lost!
      const boxPos = WORLD_CONFIG.yard.recoveryBox;
      state.pendingDrops.push({
        dropId: `drop:${FIRST_IRRIGATION_RECEIPT}`,
        veinId: 'reward.firstIrrigation',
        itemId: 'flowerSeedBag',
        qty: 1,
        position: { x: boxPos.x, y: boxPos.y, z: boxPos.z },
        inRecoveryBox: true,
      });
    }
  }

  return true;
}

export function collectFactoryToBag(
  state: RecoverySnapshot,
  lineId?: string
): { fe: number; roadBrick: number } {
  if (!state.factory) return { fe: 0, roadBrick: 0 };
  const moved = rawCollectFactoryOutputs(state.factory, state.bag, lineId);
  if (moved.fe > 0) addRecord(state.ledger.produced, 'fe', moved.fe);
  if (moved.roadBrick > 0) addRecord(state.ledger.produced, 'roadBrick', moved.roadBrick);
  if (moved.fe > 0 || moved.roadBrick > 0) state.header.revision += 1;
  return moved;
}

/** Spend collected materials at an external site. Protect the starter pump's iron.
 * The caller advances revision once for the entire transaction. */
export function consumeIndustrialStock(
  state: RecoverySnapshot,
  item: IndustrialStock,
  qty = 1
): boolean {
  if (!state.rewards.firstIrrigation || (item !== 'fe' && item !== 'roadBrick') ||
      !Number.isSafeInteger(qty) || qty <= 0 || !removeItemsAtomic(state.bag, { [item]: qty })) {
    return false;
  }
  const transferred = state.ledger.transferred ??= {};
  addRecord(state.ledger.consumed, item, qty);
  addRecord(transferred, item, qty);
  return true;
}

/**
 * Advances the deterministic integer recovery simulation by one 100ms step.
 * Paused frames never advance tick or consume/produce resources.
 */
export function stepRecovery(
  state: RecoverySnapshot,
  options: StepOptions = {}
): StepResult {
  if (options.paused) {
    return {
      tick: state.header.tick,
      benchProduced: {},
      pumpedMl: 0,
      energySpentJ: 0,
      firstIrrigationTriggered: false,
      benchReason: state.bench.lastReason,
      pumpReason: state.pump.lastReason,
    };
  }

  state.header.tick += 1;
  if (state.climate) advanceClimate(state.climate);
  state.header.revision += 1;

  const powered = (options.powered ?? true) && state.battery.switchOn;
  const blocked = options.blocked ?? false;

  let remainingWatts = state.battery.maxW;
  let energySpentJ = 0;
  const benchProduced: Partial<Record<ItemId, number>> = {};
  let pumpedMl = 0;

  // --- 1. Composite Service Bench (Serial Job Execution) ---
  const { bench, battery } = state;

  if (bench.paused) {
    bench.lastReason = 'PAUSED';
    bench.lastDetail = '检修台已手动暂停';
  } else if (blocked) {
    bench.lastReason = 'BLOCKED';
    bench.lastDetail = '出料端受阻，暂停作业并保留在制进度';
  } else if (!powered) {
    bench.lastReason = 'POWER_OFF';
    bench.lastDetail = '电源未接通，保留当前在制进度';
  } else {
    // Try starting next queued recipe if idle
    if (!bench.activeJob && bench.queue.length > 0) {
      const nextRecipeId = bench.queue[0];
      const recipe = RECIPE_BY_ID.get(nextRecipeId);
      if (!recipe) {
        bench.queue.shift();
      } else {
        const outCount = totalRecordCount(recipe.output);
        const trayUsed = totalRecordCount(bench.output);
        const stepJ = energyPerTick(recipe.watts);

        if (trayUsed + outCount > bench.outputCap) {
          bench.lastReason = 'OUTPUT_FULL';
          bench.lastDetail = `出料已满 (${trayUsed}/${bench.outputCap})，请先领取成品`;
        } else if (recipe.watts > remainingWatts) {
          bench.lastReason = 'OVERLOAD';
          bench.lastDetail = `超出电池最大输出 (${recipe.watts} W > ${state.battery.maxW} W)`;
        } else if (battery.energyJ < stepJ) {
          bench.lastReason = 'NO_ENERGY';
          bench.lastDetail = '电池余量不足，手摇电池箱充能后继续';
        } else if (!consumeForBenchAtomic(state, recipe.input)) {
          bench.lastReason = 'MISSING_INPUT';
          bench.lastDetail = describeMissingInput(state, recipe.input);
        } else {
          bench.queue.shift();
          bench.activeJob = {
            jobId: `job_${bench.nextJobSeq++}`,
            recipeId: recipe.id,
            ticksDone: 0,
            ticksTotal: recipe.ticks,
            watts: recipe.watts,
            escrow: { ...recipe.input },
            reservedOutput: outCount,
          };
        }
      }
    }

    // Advance active WIP job (including tick 1 on the same step it starts, matching recovery.test.mjs)
    if (bench.activeJob) {
      const job = bench.activeJob;
      const recipe = RECIPE_BY_ID.get(job.recipeId)!;
      const stepJ = energyPerTick(job.watts);
      const outCount = totalRecordCount(recipe.output);
      const trayUsed = totalRecordCount(bench.output);

      if (job.watts > remainingWatts) {
        bench.lastReason = 'OVERLOAD';
        bench.lastDetail = '电网功率受限，保留在制进度';
      } else if (battery.energyJ < stepJ) {
        bench.lastReason = 'NO_ENERGY';
        bench.lastDetail = '电池余量不足，手摇电池箱充能后继续';
      } else if (job.ticksDone + 1 >= job.ticksTotal && trayUsed + outCount > bench.outputCap) {
        bench.lastReason = 'OUTPUT_FULL';
        bench.lastDetail = `出料已满 (${trayUsed}/${bench.outputCap})，请先领取成品`;
      } else {
        battery.energyJ -= stepJ;
        battery.totalSpentJ += stepJ;
        energySpentJ += stepJ;
        remainingWatts -= job.watts;
        job.ticksDone += 1;
        bench.lastReason = 'RUNNING';
        bench.lastDetail = `${recipe.name} (${job.ticksDone}/${job.ticksTotal})`;

        if (job.ticksDone >= job.ticksTotal) {
          // Commit consumption of escrow and production of outputs atomically
          for (const [rawId, rawQty] of Object.entries(job.escrow)) {
            if (rawQty && rawQty > 0) {
              addRecord(state.ledger.consumed, rawId as ItemId, rawQty);
            }
          }
          for (const [rawId, rawQty] of Object.entries(recipe.output)) {
            if (rawQty && rawQty > 0) {
              addRecord(bench.output, rawId as ItemId, rawQty);
              addRecord(state.ledger.produced, rawId as ItemId, rawQty);
              addRecord(benchProduced, rawId as ItemId, rawQty);
            }
          }
          bench.activeJob = null;
        }
      }
    } else if (bench.queue.length === 0) {
      bench.lastReason = 'IDLE';
      bench.lastDetail = totalRecordCount(bench.output) > 0 ? '成品已就绪，可领取入包' : '待机中';
    }
  }

  // --- 2. Electric Water Pump & Seedbed Irrigation ---
  const { pump, tank, seedbed } = state;
  const pumpStepJ = energyPerTick(pump.watts);

  if (seedbed.waterMl >= seedbed.capacityMl) {
    pump.lastReason = 'SEEDBED_FULL';
    pump.lastDetail = '苗床已达 10.0 L，水泵已自动停机';
  } else if (pump.installedKits < pump.requiredKits) {
    pump.lastReason = 'MISSING_KITS';
    pump.lastDetail = `缺泵件 ${pump.installedKits}/${pump.requiredKits}`;
  } else if (!pump.pipeConnected) {
    pump.lastReason = 'PIPE_DISCONNECTED';
    pump.lastDetail = '引水管已断开，接通管段后继续送水';
  } else if (!pump.valveOpen) {
    pump.lastReason = 'VALVE_CLOSED';
    pump.lastDetail = '水阀未打开，拧开阀门开始引水';
  } else if (!powered || !pump.powerOn) {
    pump.lastReason = 'POWER_OFF';
    pump.lastDetail = !powered ? '电池总闸已断开' : '水泵电源未合闸';
  } else if (blocked) {
    pump.lastReason = 'PIPE_DISCONNECTED';
    pump.lastDetail = '管路受阻，停机不耗电';
  } else if (tank.waterMl < pump.rateMlPerTick) {
    pump.lastReason = 'SOURCE_DRY';
    pump.lastDetail = '检修水箱缺水，停机不耗电';
  } else if (pump.watts > remainingWatts) {
    pump.lastReason = 'OVERLOAD';
    pump.lastDetail = `与检修台并发超限 (${state.battery.maxW} W)，待加工完成或暂停检修台`;
  } else if (battery.energyJ < pumpStepJ) {
    pump.lastReason = 'NO_ENERGY';
    pump.lastDetail = '电池余量不足，手摇电池箱充能后继续';
  } else {
    const roomMl = seedbed.capacityMl - seedbed.waterMl;
    const flowMl = Math.min(pump.rateMlPerTick, tank.waterMl, roomMl);
    if (flowMl >= pump.rateMlPerTick) {
      battery.energyJ -= pumpStepJ;
      battery.totalSpentJ += pumpStepJ;
      energySpentJ += pumpStepJ;
      remainingWatts -= pump.watts;
      tank.waterMl -= flowMl;
      seedbed.waterMl += flowMl;
      pumpedMl = flowMl;
      seedbed.stage = computeSeedbedStage(seedbed.waterMl, seedbed.capacityMl);
      pump.lastReason = seedbed.waterMl >= seedbed.capacityMl ? 'SEEDBED_FULL' : 'RUNNING';
      pump.lastDetail =
        seedbed.waterMl >= seedbed.capacityMl
          ? '苗床已达 10.0 L，水泵已自动停机'
          : `供水中 · ${(seedbed.waterMl / 1000).toFixed(1)} / ${(seedbed.capacityMl / 1000).toFixed(1)} L`;
    }
  }

  const firstIrrigationTriggered = grantFirstIrrigationRewards(state);
  if (state.factory?.unlocked) sampleProduction(state.factory);
  exchange(state.homestead,state.factory,state.header.tick);
  const grid = openFeeder(state, options.powered ?? true);
  const bus = { battery, remaining: remainingWatts, enabled: powered, feed: grid?.feed };
  stepEcology(state);
  if (state.homestead) tickHomestead(state.homestead, state.climate ? state.climate.front.state.rain > .45 : options.raining ?? false, options.sheltered,
    state.climate ? { ...state.climate.front.state, phase: phaseIndex(state.climate) } : undefined, bus);
  grid?.finish();
  energySpentJ += energyPerTick(remainingWatts - bus.remaining);
  battery.lastDrawW = state.battery.maxW - bus.remaining;
  const networkChanged = tickDistribution(state);
  const distributionChanged=stepDistrict(state)||networkChanged;

  return {
    tick: state.header.tick,
    benchProduced,
    pumpedMl,
    energySpentJ,
    firstIrrigationTriggered,
    ...(distributionChanged ? { distributionChanged } : {}),
    benchReason: bench.lastReason as BenchStopReason,
    pumpReason: pump.lastReason as PumpStopReason,
  };
}

export function advanceRecovery(
  state: RecoverySnapshot,
  steps: number,
  options: StepOptions = {}
): StepResult[] {
  const results: StepResult[] = [];
  for (let i = 0; i < steps; i++) {
    results.push(stepRecovery(state, options));
  }
  return results;
}

/**
 * Full conservation audit per Plan §10.3:
 * Verifies exact conservation for every item, vein reserve, water volume, and battery energy.
 */
export function verifyConservation(state: RecoverySnapshot): { ok: boolean; errors: string[] } {
  const errors: string[] = [];

  // 1. Vein reserve conservation
  const minedByItem: Partial<Record<ItemId, number>> = {};
  for (const v of state.veins) {
    if (v.remainingUnits < 0 || v.remainingUnits > v.originalUnits) {
      errors.push(`Vein ${v.veinId} remainingUnits out of bounds: ${v.remainingUnits}/${v.originalUnits}`);
    }
    const extracted = v.originalUnits - v.remainingUnits;
    if (v.claimedCells.length !== extracted) {
      errors.push(`Vein ${v.veinId} claimedCells (${v.claimedCells.length}) != extracted (${extracted})`);
    }
    addRecord(minedByItem, v.itemId, extracted);
  }
  for (const item of ITEMS) {
    const ledgerMined = state.ledger.mined[item.id] ?? 0;
    const veinMined = minedByItem[item.id] ?? 0;
    if (ledgerMined !== veinMined) {
      errors.push(`Mined ledger mismatch for ${item.id}: ledger=${ledgerMined}, veins=${veinMined}`);
    }
  }

  // 2. Item conservation: mined + produced + granted - consumed === bag + output + drops + escrow + installed
  const bagTotals = inventoryTotals(state.bag);
  // Direct smelting is one-to-one. Only collected output crosses from the
  // factory's separate inventory into the recovery ledger.
  const { consumed, produced } = state.ledger;
  const collected = state.factory?.stats;
  if (
    (produced.fe ?? 0) !== (consumed.feOre ?? 0) + (collected?.collectedIngots ?? 0) ||
    (produced.roadBrick ?? 0) !== (collected?.collectedBricks ?? 0)
  ) {
    errors.push('Factory collection and recovery production totals disagree');
  }
  // A purchased machine can be dismantled. Its refundable cost is still owned.
  const machineCosts: Partial<Record<ItemId, number>> = {};
  if (!validEstate(state)) errors.push('Estate crops, foraging or water mismatch');
  if (!validGrid(state)) errors.push('Power grid topology, energy or water mismatch');
  else if (state.grid) {
    const poles = installedGridIron(state.grid);
    if (poles && !state.rewards.firstIrrigation) errors.push('Starter iron must be reserved for pump repairs');
    addRecord(machineCosts, 'fe', poles);
  }
  for (const machine of state.factory?.machines ?? []) {
    if (machine.loaned) continue;
    const cost = FACTORY_CONFIG.machines[machine.kind]?.buildCost;
    if (!cost) errors.push(`Unknown machine type: ${machine.kind}`);
    else for (const [item, qty] of Object.entries(cost)) addRecord(machineCosts, item, qty);
  }
  for (const item of ITEMS) {
    const id = item.id;
    const expected =
      (state.ledger.mined[id] ?? 0) +
      (state.ledger.produced[id] ?? 0) +
      (state.ledger.granted[id] ?? 0) -
      (state.ledger.consumed[id] ?? 0);

    let dropsQty = 0;
    for (const d of state.pendingDrops) {
      if (d.itemId === id) dropsQty += d.qty;
    }
    const escrowQty = state.bench.activeJob?.escrow[id] ?? 0;
    const installedQty = id === 'kit' ? state.pump.installedKits : 0;
    const actual =
      (bagTotals[id] ?? 0) +
      (state.bench.output[id] ?? 0) +
      dropsQty +
      escrowQty +
      installedQty +
      (machineCosts[id] ?? 0);

    if (expected !== actual) {
      errors.push(`Item conservation mismatch for ${id}: expected=${expected}, actual=${actual}`);
    }
    if (actual < 0) {
      errors.push(`Negative stock for ${id}: ${actual}`);
    }
  }

  // 3. Water in the field and water consumed by crops belong to the same circuit.
  errors.push(...verifyEcologyConservation(state));
  const { tank, seedbed, ecology } = state;
  if (
    !Number.isSafeInteger(tank.waterMl) || tank.waterMl < 0 || tank.waterMl > tank.capacityMl ||
    !Number.isSafeInteger(seedbed.waterMl) || seedbed.waterMl < 0 || seedbed.waterMl > seedbed.capacityMl
  ) {
    errors.push(`Water reservoir out of bounds: tank=${tank.waterMl}, seedbed=${seedbed.waterMl}`);
  }
  const input = tank.initialMl + (ecology?.ledger?.springRefilledMl ?? 0) + (state.grid?.irrigatedMl ?? 0);
  const accounted = tank.waterMl + seedbed.waterMl + (ecology?.field?.moistureMl ?? 0) +
    (ecology?.ledger?.waterUsedMl ?? 0) + (state.farmEstate?.irrigatedMl ?? 0);
  if (input !== accounted) {
    errors.push(`Water conservation mismatch: accounted=${accounted}, input=${input}`);
  }

  const home = state.homestead;
  if ((home?.neighbors || state.roster || state.district) && (!home || !validateHomestead(state))) errors.push('Household or resident deliveries do not balance');
  if (home?.ledger.rain || home?.studios?.some(s => s.rain)) {
    const stored = home.flaskMl + home.ledger.consumedMl - bottleCapacity +
      home.pieces.reduce((sum,p) => sum + p.waterMl, 0);
    if (!validRunoff(home,stored)) errors.push('Residential rainwater conservation mismatch');
  }

  if(!balanced(state.homestead,state.factory)) errors.push('Cross-building utility exchange mismatch');
  // 4. Energy conservation
  const b = state.battery;
  if (b.energyJ < 0 || b.energyJ > b.capJ) {
    errors.push(`Battery energy out of bounds: ${b.energyJ}/${b.capJ}`);
  }
  const homesJ = state.homestead?.studios?.reduce((sum,s)=>sum+(s.rain?.board?.spentJ??0),0)??0;
  const gridJ = state.homestead?.studios?.reduce((sum,s)=>sum+(s.rain?.board?.gridJ??0),0)??0;
  if ((b.indoorJ !== undefined && (!Number.isSafeInteger(b.indoorJ) || b.indoorJ < 0 || b.indoorJ > b.totalSpentJ)) ||
      gridJ > (state.grid?.indoorJ ?? 0) || homesJ - gridJ > (b.indoorJ ?? 0)) errors.push('Invalid residential power ledger');
  const expectedJ = WORLD_CONFIG.battery.initialJ + b.totalCrankedJ - b.totalSpentJ;
  if (b.energyJ !== expectedJ) {
    errors.push(`Energy conservation mismatch: energyJ=${b.energyJ}, expected=${expectedJ}`);
  }

  // 5. Inventory capacity checks
  for (const slot of state.bag.slots) {
    if (slot && (slot.qty <= 0 || slot.qty > state.bag.stackMax)) {
      errors.push(`Invalid bag slot ${slot.itemId}: qty=${slot.qty}`);
    }
  }

  return { ok: errors.length === 0, errors };
}

export function getFreeBagSpace(state: RecoverySnapshot, itemId: ItemId): number {
  return freeSpaceForItem(state.bag, itemId);
}
