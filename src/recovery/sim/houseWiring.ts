import { unitsFor, yieldJ, type RoofUnit } from './roofPlan';
import type { StudioDesign, StudioHouse } from './studio';
import { clearPath, readCell, neighbours } from './floorWater';
import { controls, type Shower, type HomeWater } from './homeWater';
import { zones } from './roomAir';
import type { Point } from './floorPlan';
export const wireNames = { wire: '电缆', panel: '配电箱', socket: '插座', open: '断开', switch: '开关' };
export type Wire = keyof typeof wireNames;
export type Wiring = { manual: boolean[]; tiles: Record<string, Wire> };
export type Plant = {
  units?: RoofUnit[];
  cells?: number;
  solar: boolean;
  wind: boolean;
  hybrid: boolean;
  capacity: number;
  charge: number;
  produced: number;
  used: number;
  curtailed: number;
  limit: number;
  trip: boolean;
};
export const localCapacity = 24000;
export const cellSize = 12000;
export const maxCells = 3;
export function connect(s: StudioHouse) {
  const r = controls(s);
  r.board ??= { main: true, mask: 15, spentJ: 0 };
  return (r.plant ??= {
    solar: false,
    wind: false,
    hybrid: true,
    capacity: localCapacity,
    charge: 0,
    produced: 0,
    used: 0,
    curtailed: 0,
    limit: 600,
    trip: false,
  });
}
export function validWiring(s: StudioHouse) {
  const r = s.rain!,
    p = r.plant,
    n = r.wiring;
  if (
    p !== undefined &&
    (!p ||
      !r.board ||
      ![p.solar, p.wind, p.hybrid, p.trip].every((v) => typeof v === 'boolean') ||
      ![300, 600, 1200].includes(p.limit) ||
      !Number.isInteger(p.cells ?? 0) ||
      (p.cells ?? 0) < 0 ||
      (p.cells ?? 0) > maxCells ||
      p.cells === null ||
      p.capacity !== localCapacity + (p.cells ?? 0) * cellSize ||
      ![p.charge, p.produced, p.used, p.curtailed].every((v) => Number.isSafeInteger(v) && v >= 0) ||
      p.charge > p.capacity ||
      p.used + p.charge + p.curtailed + (r.link?.outJ ?? 0) !== p.produced + (r.link?.inJ ?? 0))
  )
    return false;
  return (
    n === undefined ||
    (!!p &&
      !!n &&
      Array.isArray(n.manual) &&
      n.manual.length === s.design.floors &&
      n.manual.every((v) => typeof v === 'boolean') &&
      !!n.tiles &&
      typeof n.tiles === 'object' &&
      !Array.isArray(n.tiles) &&
      Object.keys(n.tiles).length <= 192 &&
      Object.entries(n.tiles).every(
        ([k, v]) =>
          k.length <= 14 && typeof v === 'string' && Object.hasOwn(wireNames, v) && !!readCell(s.design, k),
      ))
  );
}
export function remapWires(r: HomeWater, d: StudioDesign) {
  const n = r.wiring;
  if (!n) return;
  r.wiring = {
    manual: Array.from({ length: d.floors }, (_, i) => n.manual[i] ?? false),
    tiles: Object.fromEntries(Object.entries(n.tiles).filter(([k]) => readCell(d, k))),
  };
}
function network(s: StudioHouse) {
  connect(s);
  return (s.rain!.wiring ??= { manual: Array(s.design.floors).fill(false), tiles: {} });
}
export function toggleWiring(s: StudioHouse, l: number) {
  const n = network(s),
    manual = n.manual.slice();
  manual[l] = !manual[l];
  s.rain!.wiring = { ...n, manual };
  return manual[l] ? '手动布线 · 配电箱接通插座后供电' : '已恢复自动布线';
}
export function wire(s: StudioHouse, k: string, tool: Wire | 'erase') {
  if (!readCell(s.design, k)) return '墙体、室外和楼梯不可布线';
  const n = network(s),
    tiles = { ...n.tiles };
  if (tool === 'erase') delete tiles[k];
  else tiles[k] = tool === 'switch' && tiles[k] === 'switch' ? 'open' : tool;
  if (Object.keys(tiles).length > 192) return '每宅最多 192 格';
  s.rain!.wiring = { ...n, tiles };
  return tool === 'erase' ? '已收回线材' : '已设置 · ' + wireNames[tiles[k]];
}
const cache = new WeakMap<
  Wiring,
  { d: StudioDesign; hot: Set<string>; sockets: NonNullable<ReturnType<typeof readCell>>[] }
>();
export function circuits(d: StudioDesign, n: Wiring) {
  const old = cache.get(n);
  if (old?.d === d) return old;
  const hot = new Set(Object.keys(n.tiles).filter((k) => n.tiles[k] === 'panel'));
  const sockets: NonNullable<ReturnType<typeof readCell>>[] = [];
  for (const k of hot) {
    const p = readCell(d, k)!;
    if (n.tiles[k] === 'socket') sockets.push(p);
    for (const q of neighbours(d, p)) if (n.tiles[q.key] && n.tiles[q.key] !== 'open') hot.add(q.key);
  }
  const g = { d, hot, sockets };
  cache.set(n, g);
  return g;
}
export function plugged(s: StudioHouse, l: number, p: Point) {
  const n = s.rain?.wiring;
  return (
    !n?.manual[l] ||
    circuits(s.design, n).sockets.some(
      (q) => q.level === l && Math.hypot(q.x - p.x, q.z - p.z) <= 1.25 && clearPath(s.design, l, p, q),
    )
  );
}
export function zonePower(s: StudioHouse, l: number, i: number) {
  const n = s.rain?.wiring;
  return (
    !n?.manual[l] ||
    circuits(s.design, n).sockets.some((q) => q.level === l && zones(s.design, l).index(q) === i)
  );
}
export function generate(s: StudioHouse, sky: Shower) {
  const p = s.rain?.plant;
  const sunJ = p?.solar ? Math.round([32, 9, 0][sky.phase ?? 0] * (1 - 0.8 * Math.min(1, sky.rain))) : 0;
  const airJ = p?.wind ? Math.round(18 * Math.min(1, Math.max(0, sky.wind))) : 0;
  let solar = 0,
    wind = 0;
  if (p && (p.solar || p.wind))
    for (const u of unitsFor(s)) {
      if (u.kind === 'solar') solar += yieldJ(u, sunJ, sky.rain);
      else if (u.kind === 'wind') wind += yieldJ(u, airJ, sky.rain);
    }
  const input = solar + wind;
  if (p) {
    p.produced += input;
    p.charge += input;
  }
  return { solar: solar * 10, wind: wind * 10 };
}
export function storeSurplus(s: StudioHouse) {
  const p = s.rain?.plant;
  if (p && p.charge > p.capacity) {
    p.curtailed += p.charge - p.capacity;
    p.charge = p.capacity;
  }
}
