import type { Furnishing, StudioHouse, StudioDesign } from './studio';
import { controls, type HomeWater } from './homeWater';
import { nearestCell, readCell, neighbours, clearPath } from './floorWater';
export const media = { cold: '冷水', hot: '热水', grey: '灰水', loop: '热回水' };
export type Medium = keyof typeof media;
export const parts = { stack: '立管', pipe: '管段', tap: '接口', valve: '开阀', closed: '闭阀' };
export type Part = keyof typeof parts;
type Tiles = Record<string, Part>;
export type SupplyPlan = { manual: boolean[] } & Record<Exclude<Medium, 'loop'>, Tiles> & { loop?: Tiles };
export const channels = ['cold', 'hot', 'grey'] as const;
export const pipeMedia = [...channels, 'loop'] as const;
export function validSupply(s: StudioHouse) {
  const n = s.rain?.supply;
  return (
    n === undefined ||
    (!!n &&
      Array.isArray(n.manual) &&
      n.manual.length === s.design.floors &&
      n.manual.every((v) => typeof v === 'boolean') &&
      pipeMedia.every((c) => {
        if (c === 'loop' && n.loop === undefined) return true;
        const tiles = n[c];
        return (
          !!tiles &&
          typeof tiles === 'object' &&
          !Array.isArray(tiles) &&
          Object.keys(tiles).length <= 192 &&
          Object.entries(tiles).every(
            ([k, v]) =>
              typeof v === 'string' && Object.hasOwn(parts, v) && k.length <= 14 && !!readCell(s.design, k),
          )
        );
      }))
  );
}
export function trimSupply(r: HomeWater, d: StudioDesign) {
  const n = r.supply;
  if (!n) return;
  r.supply = { ...n, manual: Array.from({ length: d.floors }, (_, l) => n.manual[l] ?? false) };
  for (const c of pipeMedia)
    if (n[c]) r.supply[c] = Object.fromEntries(Object.entries(n[c]!).filter(([k]) => readCell(d, k)));
}
function plan(s: StudioHouse): SupplyPlan {
  const r = controls(s);
  return (r.supply ??= { manual: Array(s.design.floors).fill(false), cold: {}, hot: {}, grey: {} });
}
export function switchSupply(s: StudioHouse, l: number) {
  const n = plan(s),
    manual = n.manual.slice();
  manual[l] = !manual[l];
  s.rain!.supply = { ...n, manual };
  return manual[l] ? '手铺供水 · 立管接到家具接口' : '自动接管 · 保留手铺布局';
}
export function laySupply(s: StudioHouse, c: Medium, key: string, tool: Part | 'erase') {
  if (!readCell(s.design, key)) return '墙体、楼梯和室外不可铺设';
  const n = plan(s),
    tiles = { ...n[c] };
  if (tool === 'erase') delete tiles[key];
  else tiles[key] = tool === 'valve' && tiles[key] === 'valve' ? 'closed' : tool;
  if (Object.keys(tiles).length > 192) return '每种管路上限 192 格';
  s.rain!.supply = { ...n, [c]: tiles };
  return media[c] + (tool === 'erase' ? '已拆除' : ' · ' + parts[tiles[key]]);
}
// A riser crosses 3 m (six half-metre cells). Only feed it from below.
// A floor on automatic supply has a built-in manifold under every riser.
type Cell = NonNullable<ReturnType<typeof readCell>>;
const cache = new WeakMap<
  Tiles,
  {
    d: StudioDesign;
    manual: boolean;
    live: Set<string>;
    taps: Cell[];
    steps: Map<string, number>;
    parent: Map<string, string>;
  }
>();
export function network(d: StudioDesign, tiles: Tiles, manual = false) {
  const old = cache.get(tiles);
  if (old?.d === d && old.manual === manual) return old;
  const steps = new Map<string, number>(),
    queue: Cell[] = [],
    taps: Cell[] = [];
  const parent = new Map<string, string>();
  const visit = (p: Cell, n: number, via?: string) => {
    if (!tiles[p.key] || tiles[p.key] === 'closed' || (steps.get(p.key) ?? Infinity) <= n) return;
    steps.set(p.key, n);
    if (via) parent.set(p.key, via);
    queue.push(p);
  };
  for (const [k, v] of Object.entries(tiles))
    if (v === 'stack') {
      const p = readCell(d, k)!;
      if (!p.level || !manual) visit(p, 6 * p.level);
    }
  for (const p of queue) {
    const n = steps.get(p.key)!;
    for (const q of neighbours(d, p)) visit(q, n + 1, p.key);
    if (!p.level && manual) {
      const up = '1' + p.key.slice(1);
      if (tiles[up] === 'stack') visit(readCell(d, up)!, n + 6, p.key);
    }
  }
  const live = new Set(steps.keys());
  for (const k of live) if (tiles[k] === 'tap') taps.push(readCell(d, k)!);
  const result = { d, manual, steps, live, taps, parent };
  cache.set(tiles, result);
  return result;
}
function rawRoute(s: StudioHouse, f: Furnishing, c: Medium, path?: string[]) {
  const n = s.rain?.supply;
  if (!n?.manual[f.level]) {
    path?.push('auto', 'floor' + f.level);
    return 2 + 6 * f.level;
  }
  if (!n[c]) return Infinity;
  const { taps, steps, parent } = network(s.design, n[c]!, n.manual[0]);
  let best = Infinity,
    key: string | undefined;
  for (const p of taps) {
    if (p.level !== f.level) continue;
    const hose = Math.hypot(p.x - f.x, p.z - f.z);
    if (hose <= 0.8 && clearPath(s.design, f.level, p, f)) {
      const distance = steps.get(p.key)! + Math.ceil(hose * 2);
      if (distance < best) {
        best = distance;
        key = p.key;
      }
    }
  }
  if (path)
    while (key) {
      path.push(key);
      key = parent.get(key);
    }
  return best;
}
export function branchKey(s: StudioHouse, f: Furnishing) {
  if (!['sink', 'shower', 'heater'].includes(f.kind)) return;
  if (!s.rain?.supply?.manual[f.level]) return nearestCell(s.design, f.level, f)?.key;
  const path: string[] = [];
  rawRoute(s, f, 'cold', path);
  return path[0];
}
export function section(s: StudioHouse, f: Furnishing) {
  const service = s.rain?.service;
  const k = service && branchKey(s, f);
  return k ? service!.sites[k] : undefined;
}
export function route(s: StudioHouse, f: Furnishing, c: Medium, path?: string[]) {
  const q = section(s, f);
  if (c !== 'grey' && (q?.closed || q?.delay === 3)) return Infinity;
  return rawRoute(s, f, c, path);
}
export function piped(s: StudioHouse, f: Furnishing, c: Medium) {
  return Number.isFinite(route(s, f, c));
}

// Pair existing hot pipes once. Do not overwrite a player-built return.
export function pairReturn(s: StudioHouse) {
  const n = s.rain?.supply;
  if (!n?.manual.some(Boolean)) return '自动接管已有回路';
  if (n.loop && Object.keys(n.loop).length) return '保留已有回管 · 第 12 页编辑';
  if (!Object.keys(n.hot).length) return '请先铺热水管';
  s.rain!.supply = { ...n, loop: { ...n.hot } };
  return '已沿热水管铺设独立回管';
}
