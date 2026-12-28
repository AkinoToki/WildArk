import {auditMarket} from './market';
import { auditDistrict } from './district';
import { auditRoster } from './roster';
import { auditNeighborhood, tickNeighborhood, type Neighborhood } from './neighborhood';
import {auditRoof,type RoofUnit} from './roofPlan';
import { auditCrafts, type Project } from './crafts';
import { validateKitRooms, type KitLayout } from './kitRoom';
import { tickRunoff, irrigate, validRunoff, type RainBudget, type Shower } from './homeWater';
import { studioConflict, validateStudioData, type Plan, type StudioHouse } from './studio';
import { hasGear, validateGear, type GearState } from './gear';
import { lakeIrrigates } from './lakeChannel';
import type { DistributionState } from './distributionTypes';
import { occupiedPort, validateDistribution } from './distribution';
import { campPorts, stairConflict, tileLimit, validateArchitecture, type Tile } from './architecture';
import { freightUsesCamp, tickFreight, validateFreight, type FreightState } from './freight';
import {
  successionPollinates,
  tickSuccession,
  validateSuccession,
  type SuccessionState,
} from './succession';
import plan from '../../../data/recovery/homestead.json';
import type { RecoverySnapshot, Vec3Like } from './types';

export type Structure = keyof typeof plan.recipes;
export type Cargo = typeof plan.starter;
export type Supply = keyof Cargo;
export const { recipes, stations, limit } = plan;
export const kinds = Object.keys(recipes) as Structure[];
export const supplies = Object.keys(plan.starter) as Supply[];
export const goods: Record<Supply, string> = {
  wood: '木料',
  seed: '种子',
  metal: '铁件',
  grain: '谷物',
  ore: '矿料',
  brick: '砖材',
};
export const harvestTicks = 240;
export const pruneTicks = 300;
export const bottleCapacity = 2400;
export const barrelCapacity = 3600;
export const buildReach = 10;
export const reach = (h: HomesteadState) => (hasGear(h, 'surveyor') ? 14 : buildReach);
export const tendRange = (h: HomesteadState, p: Piece) =>
  p.kind === 'plot' && p.growth < harvestTicks && hasGear(h, 'irrigator') ? 4.5 : 2.75;
export const coverage = { flowers: 5, cistern: 6 } as const;
export type Location = Vec3Like & { turn: number }; // snapped 1/4 m, quarter turns
export interface Piece {
  id: number;
  kind: Structure;
  at: Location | null; // in the field pack when null. A packed tree retains its age.
  growth: number;
  pollinated: number;
  boost: number;
  waterMl: number;
  lit: boolean;
}
interface Stop {
  visits: number;
  restored: boolean;
  cooldown: number;
  bonus: number;
}
export interface HomesteadState {
  version: 1;
  neighbors?:Neighborhood;
  pieces: Piece[];
  tiles?: Tile[];
  kitLayouts?: KitLayout[];
  studios?: StudioHouse[];
  roofStock?: RoofUnit[];
  cellStock?: number;
  crafted?: Partial<Record<Project, number>>;
  plans?: Plan[];
  gear?: GearState;
  freight?: FreightState;
  distribution?: DistributionState;
  succession?: SuccessionState;
  /** Absent on S6 saves. Independent of repairing or drawing from the spring. */
  channelCleared?: boolean;
  /** Optional routing preference only. The paid station repair is the sole unlock. */
  windowRoute?: import('./oldTown').WindowPlan;
  stops: Stop[];
  cargo: Cargo;
  /** Accessible from any sideboard. Remains in the save when furniture is packed. */
  locker?: Partial<Cargo>;
  flaskMl: number;
  ledger: {
    harvests: number;
    pollinated: number;
    prunings: number;
    journeys: number;
    sentOre: number;
    collectedMl: number;
    rain?: RainBudget;
    retired?: import('./intertieLedger').Exchange;
    seals?: number;
    roof?: {solar:number; wind:number; collector?:number};
    cells?: number;
    repairs?: import('./furnitureCare').RepairBill;
    consumedMl: number;
    transfers: { wood: number; grain: number; fe: number; roadBrick: number };
  };
}

export function newHomestead(): HomesteadState {
  return {
    version: 1,
    pieces: [],
    cargo: { ...plan.starter },
    flaskMl: bottleCapacity,
    stops: stations.map(() => ({ visits: 0, restored: false, cooldown: 0, bonus: 0 })),
    ledger: {
      harvests: 0,
      pollinated: 0,
      prunings: 0,
      journeys: 0,
      sentOre: 0,
      collectedMl: 0,
      consumedMl: 0,
      transfers: { wood: 0, grain: 0, fe: 0, roadBrick: 0 },
    },
  };
}

export function describe(cost: Partial<Cargo>) {
  return supplies
    .filter((k) => cost[k])
    .map((k) => goods[k] + ' ×' + cost[k])
    .join('  ');
}
export function shortages(cargo: Cargo, cost: Partial<Cargo>) {
  return supplies
    .filter((k) => (cost[k] ?? 0) > cargo[k])
    .map((k) => goods[k] + ' ×' + (cost[k]! - cargo[k]))
    .join('、');
}
function add(cargo: Cargo, bundle: Partial<Cargo>, times = 1) {
  for (const k of supplies) cargo[k] += (bundle[k] ?? 0) * times;
}
export function flat(a: Pick<Vec3Like, 'x' | 'z'>, b: Pick<Vec3Like, 'x' | 'z'>) {
  return Math.hypot(a.x - b.x, a.z - b.z);
}
export function within(a: Vec3Like, b: Vec3Like, r: number) {
  return Math.abs(a.y - b.y) <= 1.4 && flat(a, b) <= r;
}

export function halfSize(kind: Structure | 'base', turn: number) {
  if (kind === 'base') return { x: 1.75, z: 1.75 };
  const [w, d] = recipes[kind].footprint;
  return turn % 2 ? { x: d / 2, z: w / 2 } : { x: w / 2, z: d / 2 };
}
function intersects(a: Location, kind: Structure | 'base', b: Vec3Like, bx: number, bz: number) {
  const size = halfSize(kind, a.turn);
  return Math.abs(a.x - b.x) < size.x + bx + 0.0799 && Math.abs(a.z - b.z) < size.z + bz + 0.0799;
}
// Protect travel spawns, puzzle entrances and the physical shaft, even for imported layouts.
export const exclusions: [number, number, number, number, string][] = [
  [-20, 24, 4.5, 7.5, '奇点祭坛'],
  [-26, -2, 14, 16, '寒湖水面'],
  [53, -8.35, 3.2, 7.86, '矿井入口'],
  [44, -6, 6, 6, '工业地块'],
  [53.3, 7.2, 3.95, 7.8, '检修设施'],
  [56, 19, 6.6, 4.45, '林田厨房'],
  [0, 22, 2, 2, '降落点'],
  [60, 32, 1.6, 1.6, '旧城起点'],
  [-22.6, 16.7, 2, 2, '寒湖起点'],
  [76, 15, 2.35, 2.2, '事务所正门'],
  [76, 5, 14, 10, '事务所室内'],
  [121, 23, 1.8, 4, '街谷信号台'],
  [170, -26, 1.7, 1.7, '测绘手记'],
  [175, -25, 1.55, 1.55, '测风环'],
  ...stations.map((s) => [s.x, s.z, 1.45, 1.05, s.name] as [number, number, number, number, string]),
];
export function siteError(h: HomesteadState, kind: Structure | 'base', at: Location, feet?: Vec3Like) {
  const size = halfSize(kind, at.turn);
  if (
    !Number.isFinite(at.x) ||
    !Number.isFinite(at.z) ||
    ![at.x * 4, at.z * 4, at.turn].every(Number.isSafeInteger) ||
    !Number.isFinite(at.y) ||
    at.y < -0.05 ||
    at.y > 38 ||
    at.turn < 0 ||
    at.turn > 3 ||
    at.x - size.x < -48 ||
    at.x + size.x > 192 ||
    Math.abs(at.z) + size.z > 48
  )
    return '请选择地面上的平坦位置';
  if (feet && (flat(at, feet) > reach(h) || Math.abs(at.y - feet.y) > 2))
    return '请在 ' + reach(h) + ' 米内施工';
  if (feet && intersects(at, kind, feet, 0.49, 0.49)) return '请给自己留出站位';
  for (const [x, z, w, d, label] of exclusions) {
    if (intersects(at, kind, { x, z, y: 0 }, w, d)) return label + '需保留通道';
  }
  if (studioConflict(h, at, size)) return '请避开图纸建筑和门前通道';
  if (stairConflict(h, at, size)) return '请给楼梯和落脚处留出通道';
  for (const base of h.tiles ?? []) {
    if (!base?.at) return '地基数据异常';
    const gap = kind === 'base' ? 0.08 : 0;
    if (intersects(at, kind, base.at, 1.75 - gap, 1.75 - gap)) return '已有地基，选择墙体或屋顶继续拼装';
  }
  for (const piece of h.pieces)
    if (piece.at && Math.abs(at.y - piece.at.y) < 3.45) {
      const box = halfSize(piece.kind, piece.at.turn);
      const gap = kind === 'path' && piece.kind === 'path' ? 0.08 : 0;
      if (intersects(at, kind, piece.at, box.x - gap, box.z - gap))
        return '这里已有' + recipes[piece.kind].name;
    }
  return '';
}

export function packed(h: HomesteadState, kind: Structure) {
  return h.pieces.find((p) => !p.at && p.kind === kind);
}
export function craftError(h: HomesteadState, kind: Structure) {
  if (packed(h, kind)) return '';
  if (h.pieces.length >= limit) return '已达营地上限，收回已有设施可换位';
  const missing = shortages(h.cargo, recipes[kind].cost);
  return missing ? '还缺' + missing : '';
}
// The cost and the new object are committed together, only after world clearance.
export function place(h: HomesteadState, kind: Structure, at: Location, feet: Vec3Like) {
  const reason = siteError(h, kind, at, feet) || craftError(h, kind);
  if (reason) return reason;
  const old = packed(h, kind);
  if (old) old.at = { ...at };
  else {
    add(h.cargo, recipes[kind].cost, -1);
    h.pieces.push({
      id: h.pieces.length + 1,
      kind,
      at: { ...at },
      growth: 0,
      pollinated: 0,
      boost: 0,
      waterMl: 0,
      lit: kind === 'lantern',
    });
  }
  return '';
}
export function pack(h: HomesteadState, id: number, feet: Vec3Like) {
  const p = h.pieces.find((p) => p.id === id);
  if (
    !p?.at ||
    Math.abs(feet.y - p.at.y) > 2 ||
    flat(feet, p.at) > reach(h) ||
    freightUsesCamp(h, id) ||
    (p.kind === 'warehouse' && occupiedPort(h, 'store:' + id))
  )
    return false;
  p.at = null;
  return true;
}
export function stage(p: Piece) {
  if (p.kind === 'lantern') return p.lit ? 1 : 0;
  if (p.kind === 'cistern') return p.waterMl >= 2400 ? 2 : p.waterMl >= 300 ? 1 : 0;
  const ticks = p.kind === 'plot' ? harvestTicks : pruneTicks;
  return p.growth >= ticks ? 2 : p.growth >= ticks / 3 ? 1 : 0;
}
function adjacent(h: HomesteadState, at: Location, kind: Structure, r: number) {
  return h.pieces.some((p) => p.kind === kind && p.at && within(p.at, at, r));
}
export function fedByLake(h: HomesteadState, p: Pick<Piece, 'at'>) {
  return !!p.at && lakeIrrigates(h, p.at);
}

// One 100 ms step. The transfer out of a barrel equals the transfer into the soil.
// Funds, water and time never advance while a module is in the pack.
export function tickHomestead(h: HomesteadState, raining = false, sheltered = false,
  sky: Shower = { rain: Number(raining), wind: raining ? .48 : 0 }, bus?:import('./homePower').SupplyBus) {
  tickNeighborhood(h.neighbors);
  tickRunoff(h, sky,bus);
  tickFreight(h);
  tickSuccession(h, raining);
  for (const s of h.stops) if (s.cooldown > 0) s.cooldown--;
  // Only the carried flask follows the player. Outdoor crops and collectors keep working.
  if (raining && !sheltered) {
    const fill = Math.min(12, bottleCapacity - h.flaskMl);
    h.flaskMl += fill;
    h.ledger.collectedMl += fill;
  }
  for (const p of h.pieces) {
    if (!p.at) continue;
    if (p.kind === 'cistern') {
      const fill = Math.min(raining ? 48 : 6, barrelCapacity - p.waterMl);
      p.waterMl += fill;
      h.ledger.collectedMl += fill;
    }
    if (p.kind === 'maple') p.growth = Math.min(pruneTicks, p.growth + (p.boost ? 3 : 1));
  }
  for (const p of h.pieces) {
    if (!p.at) continue;
    if (p.kind === 'plot' && p.growth < harvestTicks) {
      const amount = 5 * Math.min(p.boost ? 3 : 1, harvestTicks - p.growth);
      const deficit = Math.max(0, amount - p.waterMl);
      if (deficit && (raining || fedByLake(h, p))) {
        h.ledger.collectedMl += deficit;
        p.waterMl += deficit;
      } else if (deficit) {
        p.waterMl += irrigate(h, p.at, deficit);
        for (const b of h.pieces) {
          if (b.kind !== 'cistern' || !b.at || !b.waterMl || !within(b.at, p.at, coverage.cistern))
            continue;
          const fill = Math.min(amount - p.waterMl, b.waterMl);
          b.waterMl -= fill;
          p.waterMl += fill;
          if (p.waterMl >= amount) break;
        }
      }
      const used = 5 * Math.floor(Math.min(p.waterMl, amount) / 5);
      p.waterMl -= used;
      p.growth += used / 5;
      h.ledger.consumedMl += used;
      if (used && (adjacent(h, p.at, 'flowers', coverage.flowers) || successionPollinates(h, p.at)))
        p.pollinated += used / 5;
    }
    if (p.boost) p.boost--;
  }
}

export function encourage(h: HomesteadState, hit: Vec3Like, radius: number) {
  let n = 0;
  for (const p of h.pieces) {
    if (!p.at || (p.kind !== 'plot' && p.kind !== 'maple') || stage(p) === 2) continue;
    if (Math.hypot(hit.x - p.at.x, hit.y - p.at.y, hit.z - p.at.z) > radius + 0.65) continue;
    p.boost = 80;
    n++;
  }
  return n;
}

export function tend(h: HomesteadState, p: Piece, feet: Vec3Like) {
  if (!p.at || !within(p.at, feet, tendRange(h, p)) || !h.pieces.includes(p)) return '';
  if (p.kind === 'plot') {
    if (p.growth === harvestTicks) {
      const bonus = p.pollinated >= harvestTicks / 2;
      h.cargo.grain += bonus ? 4 : 2;
      h.cargo.seed++;
      h.ledger.harvests++;
      if (bonus) h.ledger.pollinated++;
      p.growth = p.pollinated = 0;
      return bonus ? '授粉丰收 · 谷物 ×4  种子 ×1' : '留根再生 · 谷物 ×2  种子 ×1';
    }
    const take = Math.min(h.flaskMl, 5 * (harvestTicks - p.growth) - p.waterMl);
    if (!take) return p.waterMl ? '水分已足，试试生息催长' : '水壶空了，建造集水桶或等雨水补满';
    p.waterMl += take;
    h.flaskMl -= take;
    return '已浇水 ' + take + ' mL · 靠近花带能增产';
  }
  if (p.kind === 'maple' && p.growth === pruneTicks) {
    p.growth = 0;
    h.ledger.prunings++;
    const extra = hasGear(h, 'shears') ? 1 : 0;
    if (extra) h.gear!.bonusWood++;
    h.cargo.wood += 3 + extra;
    h.cargo.seed++;
    return '修枝 · 木料 ×' + (3 + extra) + '  种子 ×1，根部会萌发新芽';
  }
  if (p.kind === 'cistern') {
    const take = Math.min(p.waterMl, bottleCapacity - h.flaskMl);
    p.waterMl -= take;
    h.flaskMl += take;
    return take ? '已装水 ' + take + ' mL' : h.flaskMl === bottleCapacity ? '随身水壶已满' : '正在收集露水';
  }
  if (p.kind === 'lantern') {
    p.lit = !p.lit;
    return p.lit ? '点亮风灯' : '风灯已熄灭';
  }
  return '';
}

// Both hand pickups and outgoing supply lines draw the same finite batch.
export function drawStationBatch(h: HomesteadState, i: number) {
  const stop = h.stops[i],
    def = stations[i];
  if (!stop || !def || stop.cooldown || stop.visits >= 10_000_000) return;
  const bonus = stop.restored && def.id === 'street' ? 1 : 0;
  stop.visits++;
  stop.bonus += bonus;
  stop.cooldown = stop.restored ? 300 : 900;
  return 1 + bonus;
}
export function useStation(h: HomesteadState, i: number, feet: Vec3Like) {
  const s = h.stops[i],
    def = stations[i];
  if (!s || !def || !within(feet, def, 3)) return '';
  const batch = drawStationBatch(h, i);
  if (batch) {
    add(h.cargo, def.yield, batch);
    return def.name + ' · ' + describe(def.yield) + (batch > 1 ? '  双份补给' : '');
  }
  if (s.restored) return '补给还需 ' + Math.ceil(s.cooldown / 10) + ' 秒';
  const missing = shortages(h.cargo, def.need);
  if (missing) return '还需带来' + missing;
  add(h.cargo, def.need, -1);
  s.restored = true;
  if (def.id==='street') delete h.windowRoute;
  s.cooldown = Math.min(s.cooldown, 300);
  return def.effect;
}

export function bookJourney(h: HomesteadState, from: number, to: number, feet: Vec3Like) {
  const ports = campPorts(h),
    a = ports.find((p) => p.id === from),
    b = ports.find((p) => p.id === to);
  if (!a || !b || a === b || !within(a.at, feet, 2.75) || h.cargo.grain < 2) return false;
  h.cargo.grain -= 2;
  h.ledger.journeys++;
  return true;
}

const integer = (n: number, max = 10_000_000) => Number.isSafeInteger(n) && n >= 0 && n <= max;
export const lockerCapacity = 24;
export function lockerUsed(h: HomesteadState) {
  return supplies.reduce((sum, k) => sum + (h.locker?.[k] ?? 0), 0);
}

// One transaction per deliberate input. The personal locker is not a freight endpoint
// or part of a portable blueprint, and only explicit crafting and cooking can spend its contents.
export function moveLocker(h: HomesteadState, key: Supply, withdraw: boolean) {
  return transferLocker(h,key,withdraw,1)===1;
}

export function transferLocker(h: HomesteadState, key: Supply, withdraw: boolean, limit: 1 | 5 | 24) {
  if (!supplies.includes(key) || ![1, 5, 24].includes(limit)) return 0;
  const n = h.locker?.[key] ?? 0;
  const available = withdraw
    ? Math.min(n, 10_000_000 - h.cargo[key])
    : Math.min(h.cargo[key], lockerCapacity - lockerUsed(h));
  const count = Math.min(limit, available);
  if (count <= 0) return 0;
  const delta = withdraw ? -count : count;
  h.cargo[key] -= delta;
  if (n + delta) (h.locker ??= {})[key] = n + delta;
  else {
    delete h.locker![key];
    if (!lockerUsed(h)) delete h.locker;
  }
  return count;
}

const validMl = (n: number) => integer(n, Number.MAX_SAFE_INTEGER);
const record = (x: unknown) => !!x && typeof x === 'object' && !Array.isArray(x);

export const exchangeRates = {
  wood: { wood: 1 },
  grain: { grain: 1 },
  fe: { metal: 2 },
  roadBrick: { brick: 1 },
} as const;
export type Transfer = keyof typeof exchangeRates;
export function acceptTransfer(h: HomesteadState, key: Transfer) {
  h.ledger.transfers[key]++;
  add(h.cargo, exchangeRates[key]);
}

/** Replay only the totals. No world handles, frame times or UI selections are part of the save. */
export function validateHomestead(state: RecoverySnapshot): boolean {
  const h = state.homestead;
  const ledger = state.ledger.transferred,
    eco = state.ecology?.ledger.transferred;
  const sent = state.factory?.stats.replenishedOre ?? 0;
  const inputs = {
    wood: eco?.wood ?? 0,
    grain: eco?.grain ?? 0,
    fe: ledger?.fe ?? 0,
    roadBrick: ledger?.roadBrick ?? 0,
  };
  if (h === undefined) return state.district===undefined && state.roster===undefined && !state.ecology?.ledger.lockerGrain && !sent && Object.values(inputs).every((n) => n === 0);
  if (
    !record(h) ||
    h.version !== 1 ||
    (h.windowRoute !== undefined && (h.windowRoute!=='garden' && h.windowRoute!=='store' || h.stops?.[1]?.restored)) ||
    (h.channelCleared !== undefined && typeof h.channelCleared !== 'boolean') ||
    !record(h.cargo) ||
    !integer(h.flaskMl, bottleCapacity) ||
    !Array.isArray(h.pieces) ||
    h.pieces.length > limit ||
    !Array.isArray(h.stops) ||
    h.stops.length !== stations.length
  )
    return false;
  const l = h.ledger;
  if (
    !record(l) ||
    !record(l.transfers) ||
    !integer(l.journeys) ||
    !integer(l.harvests) ||
    !integer(l.prunings) ||
    !integer(l.pollinated, l.harvests) ||
    !integer(l.sentOre) ||
    !validMl(l.consumedMl) ||
    !validMl(l.collectedMl) ||
    l.sentOre !== sent
  )
    return false;
  const cargo = { ...plan.starter };
  if (l.seals !== undefined) {
    if (!integer(l.seals)) return false;
    cargo.wood -= l.seals;
    cargo.metal -= l.seals;
  }
  if (l.repairs !== undefined) {
    if (!record(l.repairs) || !integer(l.repairs.wood) || !integer(l.repairs.metal)) return false;
    cargo.wood -= l.repairs.wood;
    cargo.metal -= l.repairs.metal;
  }
  if (h.locker !== undefined) {
    if (!record(h.locker) ||
        !Object.entries(h.locker).every(([k, n]) => supplies.includes(k as Supply) && integer(n, lockerCapacity)) ||
        lockerUsed(h) > lockerCapacity) return false;
    add(cargo, h.locker, -1);
  }
  for (const key of Object.keys(exchangeRates) as Transfer[]) {
    if (!integer(l.transfers[key]) || inputs[key] !== l.transfers[key]) return false;
    add(cargo, exchangeRates[key], inputs[key]);
  }
  cargo.grain -= state.ecology?.ledger.lockerGrain ?? 0;
  cargo.grain += 2 * (l.harvests + l.pollinated) - 2 * l.journeys;
  cargo.wood += 3 * l.prunings;
  cargo.seed += l.prunings + l.harvests;
  cargo.ore -= sent;
  for (let i = 0; i < stations.length; i++) {
    const node = h.stops[i],
      d = stations[i];
    if (
      !record(node) ||
      !integer(node.visits) ||
      typeof node.restored !== 'boolean' ||
      !integer(node.cooldown, node.restored ? 300 : 900) ||
      !integer(node.bonus, node.visits) ||
      ((node.restored || node.cooldown) && !node.visits) ||
      (node.bonus && (!node.restored || d.id !== 'street' || node.bonus >= node.visits))
    )
      return false;
    add(cargo, d.yield, node.visits + node.bonus);
    if (node.restored) add(cargo, d.need, -1);
  }
  if (
    (h.neighbors !== undefined && (!state.header || !auditNeighborhood(h, cargo, state.header.tick))) ||
    !auditRoster(state,cargo) || !auditDistrict(state,cargo) || !auditMarket(state,cargo) ||
    !validateStudioData(h, cargo) ||
    !validateGear(h, cargo) ||
    (h.tiles !== undefined && (!Array.isArray(h.tiles) || h.tiles.length > tileLimit))
  )
    return false;
  let water = h.flaskMl,
    spent = l.harvests * harvestTicks * 5;
  const prior: Piece[] = [];
  for (const p of h.pieces) {
    if (
      !record(p) ||
      p.id !== prior.length + 1 ||
      !kinds.includes(p.kind) ||
      typeof p.lit !== 'boolean' ||
      !integer(p.boost, 80) ||
      !integer(p.growth, p.kind === 'maple' ? pruneTicks : p.kind === 'plot' ? harvestTicks : 0) ||
      !integer(p.pollinated, p.kind === 'plot' ? p.growth : 0) ||
      !integer(
        p.waterMl,
        p.kind === 'plot' ? 5 * (harvestTicks - p.growth) : p.kind === 'cistern' ? barrelCapacity : 0,
      )
    )
      return false;
    if (p.at !== null && (!record(p.at) || siteError({ ...h, pieces: prior }, p.kind, p.at))) return false;
    prior.push(p);
    water += p.waterMl;
    if (p.kind === 'plot') spent += 5 * p.growth;
    add(cargo, recipes[p.kind].cost, -1);
  }
  return (
    validateArchitecture(h, cargo) &&
    validateKitRooms(h) &&
    validateFreight(h, cargo) &&
    validateSuccession(h) &&
    validateDistribution(state, cargo) &&
    auditRoof(h, cargo) &&
    auditCrafts(h, cargo) &&
    spent === l.consumedMl &&
    validRunoff(h, water + spent - bottleCapacity) &&
    supplies.every((k) => integer(h.cargo[k]) && h.cargo[k] === cargo[k])
  );
}
