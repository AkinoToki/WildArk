import { signal } from './homeRules';
import { areas, zones } from './roomAir';
import { recordFlow, supplyPump } from './homePower';
import { drying } from './indoorClimate';
import { blocked, walls } from './appliances';
import { fitsOutline, type Point } from './floorPlan';
import { roomContains } from './roomPlan';
import { hasStairs, inStairwell } from './studioStairs';
import { upperContains } from './upperPlan';
import type { StudioDesign, StudioHouse } from './studio';
import { apertures, poolLimit, stream, tankLimit, type HomeWater, type RainBudget } from './homeWater';

export const cellCapacity = 80;
export type Film = Record<string, number>;
export type WetSpot = Point & { level: number; radius: number; strength: number; cell: boolean };
type Cell = Point & { level: number; key: string; next?: Cell[] };
const graph = new WeakMap<
  StudioDesign,
  { edges: ReturnType<typeof walls>[]; cells: Map<string, Cell | null> }
>();
function plan(d: StudioDesign) {
  let g = graph.get(d);
  if (!g)
    graph.set(d, (g = { edges: Array.from({ length: d.floors }, (_, i) => walls(d, i)), cells: new Map() }));
  return g;
}
// Half-metre cells. Do not let a node sit on a wall, or it could join both sides.
function node(d: StudioDesign, level: number, i: number, j: number) {
  if (
    level >= d.floors ||
    level < 0 ||
    !Number.isInteger(level) ||
    !Number.isSafeInteger(i) ||
    !Number.isSafeInteger(j) ||
    Math.abs(i) > 100 ||
    Math.abs(j) > 100
  )
    return null;
  const key = level + ':' + i + ':' + j,
    g = plan(d);
  if (g.cells.has(key)) return g.cells.get(key)!;
  const x = i / 2,
    z = j / 2;
  const legal =
    (level
      ? upperContains(d, x, z, 0.19) && (!d.upperOutline || fitsOutline(d.upperOutline, x, z, 0.19))
      : roomContains(d, x, z, 0.19)) &&
    !(hasStairs(d) && inStairwell(d, x, z, 0.17)) &&
    !blocked(g.edges[level], { x: x - 0.055, z }, { x: x + 0.055, z }) &&
    !blocked(g.edges[level], { x, z: z - 0.055 }, { x, z: z + 0.055 });
  const hit = legal ? { key, x, z, level } : null;
  g.cells.set(key, hit);
  return hit;
}
export function readCell(d: StudioDesign, key: string) {
  const [level, i, j] = key.split(':').map(Number);
  const p = node(d, level, i, j);
  return p?.key === key ? p : null;
}
export function neighbours(d: StudioDesign, p: Cell) {
  if (p.next) return p.next;
  const next: Cell[] = [];
  for (const [di, dj] of [
    [1, 0],
    [0, 1],
    [-1, 0],
    [0, -1],
  ]) {
    const q = node(d, p.level, p.x * 2 + di, p.z * 2 + dj);
    if (q && !blocked(plan(d).edges[p.level], p, q)) next.push(q);
  }
  return (p.next = next);
}
export function nearestCell(d: StudioDesign, level: number, origin: Point) {
  let best: Cell | undefined,
    dist = 0.56;
  for (let i = Math.round(origin.x * 2) - 1; i <= Math.round(origin.x * 2) + 1; i++)
    for (let j = Math.round(origin.z * 2) - 1; j <= Math.round(origin.z * 2) + 1; j++) {
      const p = node(d, level, i, j);
      if (!p) continue;
      const gap = Math.hypot(p.x - origin.x, p.z - origin.z);
      if (gap < dist && !blocked(plan(d).edges[level], origin, p)) {
        best = p;
        dist = gap;
      }
    }
  return best;
}
export function spill(s: StudioHouse, level: number, origin: Point, ml: number) {
  const best = nearestCell(s.design, level, origin);
  if (!best) return ml;
  const film = (s.rain!.film ??= {});
  const sum = (film[best.key] ?? 0) + ml;
  film[best.key] = Math.min(sum, cellCapacity);
  return sum - film[best.key];
}
// Execute each downhill edge once, based on the same snapshot. Four neighbours
// each take at most 1/8 of the difference, so no donor or receiver can overshoot.
export function spread(d: StudioDesign, film: Film) {
  const next = { ...film };
  for (const [key, n] of Object.entries(film)) {
    if (n <= 16) continue;
    const p = readCell(d, key)!;
    for (const q of neighbours(d, p)) {
      const flux = Math.floor((n - (film[q.key] ?? 0)) / 8);
      if (flux < 1) continue;
      next[key] -= flux;
      next[q.key] = (next[q.key] ?? 0) + flux;
    }
  }
  return next;
}
export function filmVolume(d: StudioDesign, film?: Film) {
  if (film === undefined) return 0;
  if (!film || typeof film !== 'object' || Array.isArray(film)) return NaN;
  let total = 0;
  for (const [key, n] of Object.entries(film)) {
    if (!Number.isInteger(n) || n < 1 || n > cellCapacity || key.length > 14 || !readCell(d, key)) return NaN;
    total += n;
  }
  return total;
}
export function remapFilm(r: HomeWater, next?: StudioDesign) {
  let removed = 0;
  for (const [k, n] of Object.entries(r.film ?? {})) {
    if (next && readCell(next, k)) continue;
    removed += n;
    delete r.film![k];
  }
  return removed;
}
export function floorTotal(r?: HomeWater) {
  let sum = 0;
  for (const values of [r?.film, r?.pools]) if (values) for (const n of Object.values(values)) sum += n;
  return sum;
}
export function tickFloor(s: StudioHouse, b: RainBudget, feeding: number) {
  const r = s.rain!;
  if (r.film) {
    const film = (r.film = spread(s.design, r.film));
    for (let level = 0; level < s.design.floors; level++) {
      if (feeding & (1 << level)) continue;
      const groups = areas(s, level).map(() => [] as string[]);
      const keys = Object.keys(film)
        .filter((k) => k.startsWith(level + ':'))
        .sort((a, b) => film[a] - film[b] || (a < b ? -1 : a > b ? 1 : 0));
      for (const k of keys)
        groups[groups.length === 1 ? 0 : zones(s.design, level).index(readCell(s.design, k)!)].push(k);
      groups.forEach((group, idx) => {
        const dryingRate = drying(s, level, idx);
        for (let i = 0; i < Math.ceil((group.length * dryingRate) / 10); i++) {
          const k = group[i];
          if (!--film[k]) delete film[k];
          b.dried++;
        }
      });
    }
  }
  if ((signal(s, 'drain') ?? r.drain) && floorTotal(r) > 0 && supplyPump(s)) {
    let budget = 40;
    for (const volumes of [r.pools, r.film]) {
      if (!volumes) continue;
      for (const key of Object.keys(volumes).sort()) {
        const amount = Math.min(budget, volumes[key]);
        volumes[key] -= amount;
        budget -= amount;
        if (!volumes[key]) delete volumes[key];
        if (!budget) break;
      }
    }
    const pumped = 40 - budget,
      returned = r.gutter ? Math.min(pumped, tankLimit - r.tankMl) : 0;
    r.tankMl += returned;
    b.drained += pumped - returned;
    recordFlow(s,'drain',pumped);
  }
  if (r.film && !Object.keys(r.film).length) delete r.film;
}
const basins = new WeakMap<StudioHouse, { design: StudioDesign; turn: number; spots: Map<string, Point> }>();
export function basin(s: StudioHouse, key: string) {
  let cached = basins.get(s);
  if (!cached || cached.design !== s.design || cached.turn !== s.at.turn) {
    const spots = new Map<string, Point>();
    for (const a of apertures(s.design)) {
      const center = stream(s, a, 0.48)?.end;
      if (center) spots.set(a.key, center);
    }
    cached = { design: s.design, turn: s.at.turn, spots };
    basins.set(s, cached);
  }
  return cached.spots.get(key);
}
export function wetSpots(s: StudioHouse) {
  const out: WetSpot[] = [];
  if (!s.rain) return out;
  for (const a of apertures(s.design)) {
    const n = s.rain.pools[a.key];
    if (!n) continue;
    const p = basin(s, a.key);
    if (p)
      out.push({
        ...p,
        level: a.level,
        radius: 0.17 + 0.57 * Math.sqrt(n / poolLimit),
        strength: Math.min(1, n / 200),
        cell: false,
      });
  }
  for (const [key, n] of Object.entries(s.rain.film ?? {})) {
    const p = readCell(s.design, key)!;
    out.push({
      x: p.x,
      z: p.z,
      level: p.level,
      radius: filmRadius(n),
      strength: Math.min(1, n / 25),
      cell: true,
    });
  }
  return out;
}
export function filmRadius(n: number) {
  return 0.14 + 0.24 * Math.min(1, n / 14);
}
export function clearPath(d: StudioDesign, level: number, a: Point, b: Point) {
  return !blocked(plan(d).edges[level], a, b);
}
export function slipAt(s: StudioHouse, p: Point, level: number) {
  if (!s.rain) return 0;
  let strength = 0;
  for (const spot of wetSpots(s)) {
    if (level !== spot.level || spot.strength <= strength) continue;
    const r = Math.hypot(p.x - spot.x, (p.z - spot.z) / (spot.cell ? 1 : 0.75));
    if (r <= spot.radius && clearPath(s.design, level, spot, p)) strength = spot.strength;
  }
  return strength;
}
