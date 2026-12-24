import type { StudioHouse } from './studio';
import type { RainBudget } from './homeWater';
import { connect } from './houseWiring';
import { spill } from './floorWater';
import { supplyRepair, energized } from './homePower';

export const faults = ['正常', '主管泄漏', '滤网堵塞'];
export type Guard = {
  auto: boolean;
  closed: boolean;
  fault: 0 | 1 | 2;
  delay: number;
  wear: number;
  work: number;
  lost: number;
  fixes: number;
  energy: number;
};
export function monitor(s: StudioHouse) {
  connect(s);
  return (s.rain!.guard ??= {
    auto: false,
    closed: false,
    fault: 0,
    delay: 0,
    wear: 0,
    work: 0,
    lost: 0,
    fixes: 0,
    energy: 0,
  } as Guard);
}
export const isolated = (s: StudioHouse) => !!(s.rain?.guard?.closed || s.rain?.guard?.delay === 3);
export const blockedFeed = (s: StudioHouse) => (isolated(s) ? '主管已隔离 · 第 19 页检修' : '');
function halt(s: StudioHouse) {
  const v = s.rain?.delivery?.flow;
  if (v) {
    v.runs = [];
    v.speed = 0;
    v.cursor = 0;
  }
}
export function valve(s: StudioHouse) {
  const g = monitor(s);
  if (g.closed && g.fault === 1) return '请先修复漏点';
  g.closed = !g.closed;
  if (g.closed) halt(s);
  return g.closed ? '手动关阀 · 维修后请手动打开' : '已恢复供水';
}
export function fault(s: StudioHouse, k: 1 | 2) {
  const g = monitor(s);
  if (g.fault || g.work) return '请先完成当前检修';
  if (g.closed) return '主管已关闭';
  if (k === 1 && !s.rain?.bath?.clean) return '净水不足 · 第 10 页补水';
  g.fault = k;
  return faults[k] + ' · ' + (k === 1 ? '保护阀将在 0.3 秒内关闭' : '供水压降 32 kPa');
}
function restore(g: Guard) {
  g.work = 0;
  g.fault = 0;
  g.delay = 0;
  g.wear = 0;
  g.fixes++;
}
export function servicePipe(s: StudioHouse) {
  const g = monitor(s);
  if (!g.fault && !g.wear && !g.work) return '主管状态良好';
  if (g.fault === 1 && !isolated(s)) return '请先关阀';
  restore(g);
  return g.closed ? '检修完成 · 请打开总阀' : '检修完成 · 已恢复供水';
}
export function manifold(s: StudioHouse) {
  return s.items.find(f => !f.level && ['heater', 'sink', 'shower'].includes(f.kind)) ?? {x:0, z:0};
}
// Leaks occur at the incoming manifold upstream of user-owned branch valves.
// A mechanical shutoff stays latched without electricity, even after a reload.
export function tickGuard(s: StudioHouse, bill: RainBudget) {
  const r = s.rain!,
    g = r.guard;
  if (!g) return 0;
  if (!g.fault && !g.closed) {
    if (g.wear === 100000) g.fault = g.fixes % 2 || !r.bath?.clean ? 2 : 1;
  }
  let wet = 0;
  if (g.fault === 1 && !isolated(s)) {
    const b = r.bath;
    if (b && b.clean) {
      const n = Math.min(10, b.clean);
      b.clean -= n;
      g.lost += n;
      const point = manifold(s);
      const excess = spill(s, 0, point, n);
      bill.overflow += excess;
      if (n > excess) wet = 1;
    }
    if (++g.delay === 3) halt(s);
    return wet;
  }
  if (g.auto && (g.fault || g.wear >= 80000 || g.work) && supplyRepair(s)) {
    g.energy += 6;
    if (++g.work === 60) restore(g);
  }
  return wet;
}
export function validGuard(s: StudioHouse) {
  const r = s.rain!,
    g = r.guard;
  if (g === undefined) return true;
  return !!(
    g &&
    r.plant &&
    typeof g.auto === 'boolean' &&
    typeof g.closed === 'boolean' &&
    [0, 1, 2].includes(g.fault) &&
    [g.delay, g.wear, g.work, g.lost, g.fixes, g.energy].every((n) => Number.isSafeInteger(n) && n >= 0) &&
    g.wear <= 100000 &&
    g.delay < 4 &&
    (g.fault === 1 || !g.delay) &&
    g.work < 60 &&
    (!g.work || g.fault || g.wear >= 80000) &&
    (!g.lost || r.bath) &&
    g.energy % 6 === 0 &&
    g.energy >= 6 * g.work &&
    g.energy <= 360 * g.fixes + 6 * g.work &&
    (!isolated(s) || !r.delivery?.flow?.runs.length)
  );
}

// Age only under real load. A switched-on pump behind a tripped breaker does not run.
export function agePipes(s: StudioHouse) {
  const r = s.rain!,
    g = r.guard;
  if (!g || g.closed || g.fault) return;
  const v = r.delivery?.flow;
  const flow = v?.runs.reduce((n, a) => n + a.rate, 0) ?? 0;
  const load = energized(s, 7) ? (v?.variable ? v.speed : 8) : 0;
  g.wear = Math.min(100000, g.wear + flow + load);
}
