import itemsData from '../../../data/recovery/items.json';
import recipesData from '../../../data/recovery/recipes.json';
import worldData from '../../../data/recovery/world.json';
import type { EcologyState } from './ecology';
import type { FactoryState } from './factory';
import type { HomesteadState } from './homestead';

export type ItemId = (typeof itemsData.items)[number]['id'];
export type RecipeId = (typeof recipesData.recipes)[number]['id'];
export type MiningMode = 'cave' | 'terrain';

export interface Vec3Like {
  x: number;
  y: number;
  z: number;
}

export interface ItemDef {
  id: ItemId;
  name: string;
  category: string;
  stackMax: number;
  starterProtected: boolean;
  color: string;
  desc: string;
}

export interface RecipeDef {
  id: RecipeId;
  name: string;
  station: string;
  ticks: number;
  watts: number;
  input: Partial<Record<ItemId, number>>;
  output: Partial<Record<ItemId, number>>;
}

export interface AnchorCandidate {
  id: string;
  x: number;
  y: number;
  z: number;
  normalX?: number;
  normalZ?: number;
  ok: boolean;
}

export interface DepositDef {
  id: string;
  itemId: ItemId;
  units: number;
  label: string;
}

export interface WorldHeader {
  schemaVersion: number;
  generatorVersion: number;
  worldId: string;
  regionId: string;
  seed: number;
  tick: number;
  revision: number;
  mode: MiningMode;
}

export interface VeinState {
  veinId: string;
  depositId: string;
  anchorId: string;
  itemId: ItemId;
  label: string;
  originalUnits: number;
  remainingUnits: number;
  claimedCells: number[];
  epoch: number;
  position: Vec3Like;
}

export interface PendingDrop {
  dropId: string;
  veinId: string;
  itemId: ItemId;
  qty: number;
  position: Vec3Like;
  inRecoveryBox: boolean;
}

export interface InventorySlot {
  itemId: ItemId;
  qty: number;
}

export interface InventoryState {
  maxSlots: number;
  stackMax: number;
  slots: (InventorySlot | null)[];
}

export interface ActiveJob {
  jobId: string;
  recipeId: RecipeId;
  ticksDone: number;
  ticksTotal: number;
  watts: number;
  escrow: Partial<Record<ItemId, number>>;
  reservedOutput: number;
}

export type BenchStopReason =
  | 'IDLE'
  | 'RUNNING'
  | 'PAUSED'
  | 'POWER_OFF'
  | 'NO_ENERGY'
  | 'OVERLOAD'
  | 'MISSING_INPUT'
  | 'OUTPUT_FULL'
  | 'BLOCKED';

export interface BenchState {
  queue: RecipeId[];
  activeJob: ActiveJob | null;
  output: Partial<Record<ItemId, number>>;
  outputCap: number;
  paused: boolean;
  lastReason: BenchStopReason;
  lastDetail: string;
  nextJobSeq: number;
}

export interface BatteryState {
  energyJ: number;
  capJ: number;
  maxW: number;
  crankW: number;
  switchOn: boolean;
  indoorJ?: number;
  totalCrankedJ: number;
  totalSpentJ: number;
  lastDrawW: number;
}

export type PumpStopReason =
  | 'RUNNING'
  | 'MISSING_KITS'
  | 'PIPE_DISCONNECTED'
  | 'VALVE_CLOSED'
  | 'POWER_OFF'
  | 'NO_ENERGY'
  | 'OVERLOAD'
  | 'SOURCE_DRY'
  | 'SEEDBED_FULL';

export interface PumpState {
  installedKits: number;
  requiredKits: number;
  powerOn: boolean;
  valveOpen: boolean;
  pipeConnected: boolean;
  watts: number;
  rateMlPerTick: number;
  lastReason: PumpStopReason;
  lastDetail: string;
}

export interface TankState {
  waterMl: number;
  capacityMl: number;
  initialMl: number;
}

export interface SeedbedState {
  waterMl: number;
  capacityMl: number;
  stage: 0 | 1 | 2 | 3;
}

export interface RewardsState {
  firstIrrigation: boolean;
  firstIrrigationTick: number | null;
  unlocks: string[];
  grantedReceipts: string[];
}

export type IndustrialStock = 'fe' | 'roadBrick';

export interface LedgerTotals {
  mined: Partial<Record<ItemId, number>>;
  produced: Partial<Record<ItemId, number>>;
  granted: Partial<Record<ItemId, number>>;
  consumed: Partial<Record<ItemId, number>>;
  /** Subset of consumed materials used outside the recovery yard. */
  transferred?: Partial<Record<IndustrialStock, number>>;
}

export interface DiagnosticEntry {
  tick: number;
  code: string;
  message: string;
}

export interface RecoverySnapshot {
  farmEstate?: import('./farmEstate').EstateState;
  grid?: import('../../power/PowerGridSim').PowerGrid;
  fieldPin?: import('./journey').FieldPin;
  lastRun?: import('../../story/LastRun').LastRun;
  district?: import('./district').District;
  clockout?: import('../../story/Clockout').Clockout;
  roster?: import('./roster').Roster;
  secondRun?: import('../../story/SecondRun').SecondRun;
  overworld?: import('./overworld').OverworldState;
  /** Optional on older saves. Only a settled physical load may set this. */
  sample04?: boolean;
  /** Only latched results persist. Missing in saves made before the outer loop. */
  brake04?: boolean;
  drain04?: boolean;
  power04?: boolean;
  expedition?: import('./expedition').Expedition;
  header: WorldHeader;
  veins: VeinState[];
  pendingDrops: PendingDrop[];
  seenReceipts: string[];
  bag: InventoryState;
  bench: BenchState;
  battery: BatteryState;
  pump: PumpState;
  tank: TankState;
  seedbed: SeedbedState;
  rewards: RewardsState;
  ledger: LedgerTotals;
  diagnostics: DiagnosticEntry[];
  layoutFallbackUsed: boolean;
  factory?: FactoryState;
  climate?: import('./climate').Climate;
  ecology?: EcologyState;
  homestead?: HomesteadState;
}

export interface FractureReceipt {
  receiptId: string;
  veinId: string;
  epoch: number;
  fractured: boolean;
  silent: boolean;
  units: number;
  position: Vec3Like;
  reason: 'cryo_kinetic' | 'impact' | 'explosion' | 'terrain_cut' | 'brittle';
  cellIds?: number[];
}

export interface StepOptions {
  paused?: boolean;
  blocked?: boolean;
  powered?: boolean;
  raining?: boolean;
  sheltered?: boolean;
}

export interface StepResult {
  tick: number;
  benchProduced: Partial<Record<ItemId, number>>;
  pumpedMl: number;
  energySpentJ: number;
  firstIrrigationTriggered: boolean;
  distributionChanged?: boolean;
  benchReason: BenchStopReason;
  pumpReason: PumpStopReason;
}

export const ITEMS: readonly ItemDef[] = itemsData.items as ItemDef[];
export const ITEM_BY_ID: ReadonlyMap<ItemId, ItemDef> = new Map(
  ITEMS.map((item) => [item.id, item])
);

export const RECIPES: readonly RecipeDef[] = recipesData.recipes as RecipeDef[];
export const RECIPE_BY_ID: ReadonlyMap<RecipeId, RecipeDef> = new Map(
  RECIPES.map((recipe) => [recipe.id, recipe])
);

export const WORLD_CONFIG = worldData;
export const SCHEMA_VERSION = worldData.schemaVersion;
export const GENERATOR_VERSION = worldData.generatorVersion;
export const TICK_MS = worldData.tickMs;
