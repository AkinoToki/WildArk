import { pathToStack, type PipePlan } from './pipePlan';
import { basin, cellCapacity, nearestCell, neighbours, readCell, type Film } from './floorWater';
import { apertures, controls, tankLimit, type RainBudget } from './homeWater';
import type { StudioHouse } from './studio';
import type { Point } from './floorPlan';

export type Branch = 'off' | 'tank' | 'out';
type Grate = Point & { level: number; pools: string[]; cells: string[] };
type Flow = { drops: (Point & { ml: number })[]; pipe: number[]; returned: number };
const report = new WeakMap<StudioHouse, Flow>();
export function flow(s: StudioHouse) {
  if (!s.rain?.film && !Object.keys(s.rain?.pools ?? {}).length) return;
  return report.get(s);
}
export function validBranches(s: StudioHouse) {
  const b = s.rain?.branches,
    extra = s.rain?.outlets;
  if (
    extra !== undefined &&
    (!Array.isArray(extra) ||
      extra.length > 8 ||
      new Set(extra).size !== extra.length ||
      extra.some((k) => typeof k !== 'string' || k.length > 14 || !readCell(s.design, k)) ||
      [0, 1].some((l) => extra.filter((k) => k.startsWith(l + ':')).length > 4))
  )
    return false;
  return (
    b === undefined ||
    (Array.isArray(b) &&
      b.length === s.design.floors &&
      b.every((v) => v === 'off' || v === 'tank' || v === 'out'))
  );
}
const plans = new WeakMap<
  StudioHouse,
  { net?: PipePlan; design: StudioHouse['design']; turn: number; outlets?: string[]; list: Grate[] }
>();
// One strainer under each distinct windward splash zone. Its sloped catchment
// extends three half-metre hops along actual connected flooring.
export function grates(s: StudioHouse) {
  const d = s.design,
    net = s.rain?.pipes,
    outlets = s.rain?.outlets,
    cached = plans.get(s);
  if (cached?.design === d && cached.turn === s.at.turn && cached.net === net && cached.outlets === outlets)
    return cached.list;
  const map = new Map<string, Grate>();
  function register(cell: NonNullable<ReturnType<typeof readCell>>) {
    if (!map.has(cell.key)) {
      const cells = new Set([cell.key]);
      let queue = [cell];
      for (let step = 0; step < 3; step++) {
        const next: typeof queue = [];
        for (const p of queue)
          for (const q of neighbours(d, p))
            if (!cells.has(q.key)) {
              cells.add(q.key);
              next.push(q);
            }
        queue = next;
      }
      map.set(cell.key, { x: cell.x, z: cell.z, level: cell.level, pools: [], cells: [...cells] });
    }

    return map.get(cell.key)!;
  }
  for (const a of apertures(d)) {
    const p = basin(s, a.key);
    const cell = p && nearestCell(d, a.level, p);
    if (cell) register(cell).pools.push(a.key);
  }
  for (const k of outlets ?? []) {
    const cell = readCell(d, k);
    if (cell) register(cell);
  }
  if (net)
    for (const [k, v] of Object.entries(net.tiles)) {
      const cell = readCell(d, k);
      if (v === 'inlet' && cell && net.manual[cell.level]) register(cell);
    }
  const list = [...map.values()];
  plans.set(s, { net, design: d, turn: s.at.turn, outlets, list });
  return list;
}
export function levelWater(s: StudioHouse, l: number) {
  const r = s.rain;
  let ml = 0;
  for (const a of apertures(s.design)) if (a.level === l) ml += r?.pools[a.key] ?? 0;
  for (const [key, n] of Object.entries(r?.film ?? {})) if (key.startsWith(l + ':')) ml += n;
  return ml;
}
function debit(src: Film, key: string, ml: number) {
  if (!ml) return;
  src[key] -= ml;
  if (!src[key]) delete src[key];
}
// The two branches share a 24 mL/tick vertical stack. Reserve half for each
// storey before lending idle capacity. A strainer may draw only 8 mL/tick.
export function plumbing(s: StudioHouse, b: RainBudget) {
  const r = s.rain!,
    d = s.design;
  const stats: Flow = { drops: [], pipe: [0, 0], returned: 0 };
  report.set(s, stats);
  if (r.branches?.some((v) => v !== 'off')) {
    const ports = grates(s),
      used = new Map<Grate, number>();
    const load = new Map<string, number>();
    let stack = 24;
    for (const cap of [12, 24])
      for (const g of ports) {
        const level = g.level,
          route = r.branches[level];
        if (route === 'off') continue;
        let remaining = Math.min(stack, cap - stats.pipe[level], 8 - (used.get(g) ?? 0));
        if (!remaining) continue;
        const manual = r.pipes?.manual[level];
        const link = manual ? pathToStack(d, r.pipes!, g.cells[0], load) : undefined;
        if (manual && !link) continue;
        if (link) remaining = Math.min(remaining, link.limit);
        const draw = (src: Film, key: string) => {
          const ml = Math.min(src[key] ?? 0, remaining);
          if (!ml) return;
          debit(src, key, ml);
          if (link) for (const k of link.path) load.set(k, (load.get(k) ?? 0) + ml);
          remaining -= ml;
          stack -= ml;
          used.set(g, (used.get(g) ?? 0) + ml);
          stats.pipe[level] += ml;
          const returned = route === 'tank' ? Math.min(ml, tankLimit - r.tankMl) : 0;
          r.tankMl += returned;
          stats.returned += returned;
          b.drained += ml - returned;
        };
        for (const k of g.pools) draw(r.pools, k);
        if (r.film)
          for (const k of g.cells) {
            if (!remaining) break;
            draw(r.film, k);
          }
      }
  }
  if (d.floors < 2) return 0;
  // Water crosses only at overlapping legal cells. Back pressure retains the
  // excess upstairs; neither this transfer nor recovery creates new rainfall.
  function drop(src: Film, k: string, p: Point, limit: number) {
    const lower = nearestCell(d, 0, p);
    if (!lower) return;
    const held = r.film?.[lower.key] ?? 0;
    const ml = Math.min(limit, cellCapacity - held);
    if (ml <= 0) return;
    debit(src, k, ml);
    (r.film ??= {})[lower.key] = held + ml;
    stats.drops.push({ x: lower.x, z: lower.z, ml });
  }
  for (const a of apertures(d)) {
    const n = r.pools[a.key] ?? 0;
    if (a.level !== 1 || n <= 300) continue;
    const p = basin(s, a.key);
    if (p && nearestCell(d, 1, p)) drop(r.pools, a.key, p, Math.min(3, n - 300));
  }
  for (const [k, n] of Object.entries(r.film ?? {})) {
    if (n <= 16 || !k.startsWith('1:')) continue;
    const p = readCell(d, k)!;
    const lip = [...(d.atrium ? [d.atrium] : []), ...(d.extraVoids ?? [])].some(
      (v) => Math.abs(v.x - p.x) < v.w / 2 + 0.55 && Math.abs(v.z - p.z) < v.d / 2 + 0.55,
    );
    if (lip || n > 40) drop(r.film!, k, p, lip ? Math.min(5, n - 16) : Math.min(2, n - 40));
  }
  return stats.drops.length ? 1 : 0;
}

export type DrainSite = Point & { level: number };
export function outletAt(s: StudioHouse, p?: DrainSite) {
  const cell = p && nearestCell(s.design, p.level, p);
  if (!p || !cell || Math.hypot(cell.x - p.x, cell.z - p.z) > 0.36) return;
  const key = cell.key,
    extra = s.rain?.outlets ?? [];
  const count = extra.filter((k) => k.startsWith(p.level + ':')).length;
  const mode = extra.includes(key)
    ? '拆除'
    : grates(s).some((g) => g.cells[0] === key)
      ? '预装'
      : count >= 4
        ? '已满'
        : '加装';
  return { key, count, mode };
}
export function fitOutlet(s: StudioHouse, p?: DrainSite) {
  const site = outletAt(s, p);
  if (!site || !p) return '请站在室内平整地面';
  const r = controls(s),
    extra = r.outlets ?? [];
  if (site.mode === '预装') return '此处已有固定地漏';
  if (site.mode === '已满') return '本层已装满 4 个附加地漏';
  if (site.mode === '拆除') {
    r.outlets = extra.filter((k) => k !== site.key);
    if (!r.outlets.length) delete r.outlets;
    return '已拆除脚下地漏';
  }
  r.outlets = [...extra, site.key];
  return (
    '已加装地漏 · ' + (!r.branches || r.branches[p.level] === 'off' ? '请开启本层阀门' : '已接入本层管网')
  );
}
