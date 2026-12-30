import { surfacePoint } from './surface';
import { wallPoint } from './hangings';
import { generate, storeSurplus, plugged, connect } from './houseWiring';
import type { Shower } from './homeWater';
import type { StudioHouse } from './studio';
import type { BatteryState } from './types';
import { lightControls } from './roomLight';
import { applianceOn } from './appliances';
import { controls } from './homeWater';

export const lines = ['照明', '暖炉', '通风', '排水泵'] as const;
export type Board = {
  dispatch?: { mode: 0 | 1 | 2; reserve: number };
  main: boolean;
  mask: number;
  spentJ: number;
  /** Subset paid directly by a covered sub-pylon, outside the battery. */
  gridJ?: number;
};
export type SupplyBus = {
  battery: BatteryState;
  remaining: number;
  enabled: boolean;
  feed?: (house: StudioHouse, watts: number) => boolean;
};
export type Meter = {
  solar: number;
  wind: number;
  localW: number;
  live: number;
  draw: number;
  demand: number[];
  paid: number[];
  deferred: number;
  flowMl?: Partial<Record<WaterDevice,number>>;
  bus?: SupplyBus;
};
const meters = new WeakMap<StudioHouse, Meter>();
export const meter = (s: StudioHouse) => meters.get(s);
type WaterDevice = 'heat'|'filter'|'drain'|'loop'|'irrigate';
// This transient meter is replaced at the start of every simulation step.
export function recordFlow(s:StudioHouse,key:WaterDevice,ml:number) {
  const m=meter(s);
  if(!m)return;
  m.flowMl ??= {};
  m.flowMl[key]=(m.flowMl[key]??0)+ml;
}
export function validBoard(s: StudioHouse) {
  const t = s.rain?.board;
  return (
    t === undefined ||
    (!!t &&
      (t.dispatch === undefined ||
        !!(
          s.rain?.plant &&
          t.dispatch &&
          [0, 1, 2].includes(t.dispatch.mode) &&
          [0, 20, 40, 60].includes(t.dispatch.reserve)
        )) &&
      typeof t.main === 'boolean' &&
      Number.isInteger(t.mask) &&
      t.mask >= 0 &&
      t.mask <= 15 &&
      Number.isSafeInteger(t.spentJ) &&
      t.spentJ >= 0 &&
      (t.gridJ === undefined || (Number.isSafeInteger(t.gridJ) && t.gridJ >= 0 && t.gridJ <= t.spentJ)))
  );
}
export function breaker(s: StudioHouse, line = -1) {
  const r = controls(s);
  if (!r.board) {
    if (line !== -1) return '请先接入检修院电池';
    r.board = { main: true, mask: 15, spentJ: 0 };
    return '住宅已并网 · 电量由检修院电池供应';
  }
  const t = r.board;
  if (line === -1 && r.plant?.trip) {
    r.plant.trip = false;
    t.main = true;
    return '配电箱已复位';
  }
  if (line === -1) t.main = !t.main;
  else t.mask ^= 1 << line;
  return (
    (line === -1 ? '住宅总闸' : lines[line]) +
    (line === -1 ? (t.main ? '已合闸' : '已断开') : t.mask & (1 << line) ? '已接通' : '已断开')
  );
}
export function energized(s: StudioHouse, line: number) {
  const board = s.rain?.board;
  return !board || (board.main && !!((board.mask | 1008) & (meter(s)?.live ?? 0) & (1 << line)));
}

export const profiles = ['手动', '均衡', '余电优先'];
export const loads = [...lines, '净水', '温控', '电热', '增压', '回水', '检修'];
export function cycleDispatch(s: StudioHouse, setting: 'mode' | 'reserve') {
  connect(s);
  const p = (s.rain!.board!.dispatch ??= { mode: 0, reserve: 20 });
  if (setting === 'mode') p.mode = ([1, 2, 0] as const)[p.mode];
  else p.reserve = (p.reserve + 20) % 80;
  return profiles[p.mode] + ' · 保留 ' + p.reserve + '%';
}
// Budget at the current point of the fixed step, including this tick's
// generation. Essential lighting, stove, drain and booster can use reserves.
export function flexibleBudget(s: StudioHouse) {
  const p = s.rain?.plant,
    d = s.rain?.board?.dispatch,
    m = meter(s);
  if (!d?.mode || !p || !m) return Infinity;
  const extra = Math.max(0, p.charge - Math.floor((p.capacity * d.reserve) / 100)) * 10;
  return Math.max(0, Math.min(p.limit - m.draw, extra, d.mode === 2 ? m.solar + m.wind - m.draw : Infinity));
}
function flexible(s: StudioHouse, line: number) {
  if (line === 4) return (s.rain?.bath?.clean ?? 0) >= 400;
  return [2, 5, 6, 8].includes(line);
}
// Draw only during a simulation step. The shared bus already accounts for
// industrial service bench and agricultural pump allocations.
function demand(s: StudioHouse, line: number, watts: number) {
  const t = s.rain?.board,
    m = meter(s);
  if (!t || !m) return !t;
  m.demand[line] += watts;
  const bus = m.bus;
  const p = s.rain?.plant;
  if (!watts || !t.main || (line < 4 && !(t.mask & (1 << line))) || p?.trip) return false;
  if (
    p &&
    t.dispatch?.mode &&
    (m.draw + watts > p.limit || (flexible(s, line) && watts > flexibleBudget(s)))
  ) {
    m.deferred |= 1 << line;
    return false;
  }
  if (p && m.draw + watts > p.limit) {
    p.trip = true;
    return false;
  }
  const local = Math.min(p?.charge ?? 0, watts / 10),
    grid = watts / 10 - local;
  if (grid) {
    if (p?.hybrid === false || !bus) return false;
    if (m.draw + watts <= 6000 && bus.feed?.(s, grid * 10)) {
      t.gridJ = (t.gridJ ?? 0) + grid;
    } else {
      const b = bus.battery;
      if (!bus.enabled || !b.switchOn || grid * 10 > bus.remaining || grid > b.energyJ) return false;
      bus.remaining -= grid * 10;
      b.energyJ -= grid;
      b.totalSpentJ += grid;
      b.indoorJ = (b.indoorJ ?? 0) + grid;
    }
    t.spentJ += grid;
  }
  if (p) {
    p.charge -= local;
    p.used += local;
    m.localW += local * 10;
  }
  m.paid[line] += watts;
  m.draw += watts;
  m.live |= 1 << line;
  return true;
}
export function beginPower(s: StudioHouse, bus?: SupplyBus, sky: Shower = { rain: 0, wind: 0 }) {
  if (!s.rain?.board) return;
  meters.set(s, {
    ...generate(s, sky),
    localW: 0,
    live: 0,
    draw: 0,
    deferred: 0,
    paid: loads.map(() => 0),
    demand: loads.map(() => 0),
    bus,
  });
  let watts = 0;
  for (let l = 0; l < s.design.floors; l++)
    for (const f of lightControls(s, l)) if (f.on && plugged(s, l, f)) watts += f.beam.power * 10;
  demand(s, 0, watts);
  demand(
    s,
    1,
    s.items.filter(
      (f, i) =>
        f.kind === 'stove' && plugged(s, f.level, f) && applianceOn(f) && s.rain?.care?.[i]?.wear !== 100,
    ).length * 180,
  );
}
export const supplyRepair = (s: StudioHouse) => demand(s, 9, 60);
export const supplyLoop = (s: StudioHouse, w: number) => demand(s, 8, w);
export const supplyFans = (s: StudioHouse, count: number) => demand(s, 2, count * 30);
export const supplyBooster = (s: StudioHouse, w = 80) => demand(s, 7, w);
export function heatingBatch(s: StudioHouse, ml: 5 | 10, solar: boolean) {
  const m = meter(s),
    d = s.rain?.board?.dispatch;
  if (d?.mode && m) {
    if (solar && (s.rain?.bath?.boiler?.hot ?? 0) >= 250) {
      m.demand[6] += ml * 24;
      m.deferred |= 1 << 6;
      return 0;
    }
    if (ml === 10 && flexibleBudget(s) < 240 && flexibleBudget(s) >= 120) {
      m.demand[6] += 120;
      m.deferred |= 1 << 6;
      ml = 5;
    }
  }
  return demand(s, 6, ml * 24) ? ml : 0;
}
export const supplyWater = (s: StudioHouse) => demand(s, 4, 60);
export const supplyClimate = (s: StudioHouse, w: number) => demand(s, 5, w);
export const supplyPump = (s: StudioHouse) => demand(s, 3, 120);
export function finishPower(s: StudioHouse) {
  const m = meter(s);
  storeSurplus(s);
  if (m) delete m.bus;
}
export function poweredLayout(s: StudioHouse) {
  const lights = energized(s, 0),
    heat = energized(s, 1);
  if (lights && heat && !s.rain?.wiring?.manual.some(Boolean)) return { design: s.design, items: s.items };
  const items = s.items.map((f) => {
    if (f.kind === 'stove' && (!heat || !plugged(s, f.level, f))) return { ...f, on: false };
    if (f.kind === 'lamp' && (!lights || !plugged(s, f.level, f))) return { ...f, on: false };
    if (f.surface)
      return {
        ...f,
        surface: f.surface.map((o) =>
          o.kind === 'lantern' && (!lights || !plugged(s, f.level, surfacePoint(f, o)))
            ? { ...o, beam: { tone: 0, power: 0, range: 1 } }
            : o,
        ),
      };
    return f;
  });
  const design =
    lights && !s.rain?.wiring?.manual.some(Boolean)
      ? s.design
      : {
          ...s.design,
          hangings: s.design.hangings?.map((h) =>
            h.kind === 'sconce' && (!lights || !plugged(s, h.level, wallPoint(s.design, h)))
              ? { ...h, beam: { tone: 0, power: 0, range: 1 } }
              : h,
          ),
        };
  return { design, items };
}
