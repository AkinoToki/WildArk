import type { StudioHouse } from './studio';
import type { RainBudget } from './homeWater';
import { readCell, spill } from './floorWater';
import { monitor, isolated } from './pipeGuard';
import { branchKey, network } from './supplyPlan';
import { supplyRepair, energized } from './homePower';

export type Section = { closed: boolean; fault: 0 | 1 | 2; delay: number; work: number; wear: number };
export type Service = { sites: Record<string, Section>; auto: boolean; energy: number; fixed: number };
export const stages = ['探漏定位', '更换密封', '保压复测'];
export const cleanSection = (): Section => ({ closed: false, fault: 0, delay: 0, work: 0, wear: 0 });
export function outlets(s: StudioHouse) {
  const keys = new Set<string>();
  for (const f of s.items) {
    const k = branchKey(s, f);
    if (k) keys.add(k);
  }
  const r = s.rain;
  for (const [k, t] of Object.entries(r?.supply?.cold ?? {}))
    if (t === 'tap' && r?.supply?.manual[Number(k[0])]) keys.add(k);
  for (const k of Object.keys(r?.service?.sites ?? {})) keys.add(k);
  return [...keys];
}
export function flowing(s: StudioHouse, key: string) {
  const n = s.rain?.supply;
  if (n?.manual[Number(key[0])])
    return n.cold[key] === 'tap' && network(s.design, n.cold, n.manual[0]).live.has(key);
  return s.items.some((f) => branchKey(s, f) === key);
}
function halt(s: StudioHouse, key: string) {
  const v = s.rain?.delivery?.flow;
  if (v) v.runs = v.runs.filter((j) => branchKey(s, s.items[j.i]) !== key);
}
function complete(t: Service, q: Section) {
  t.fixed++;
  Object.assign(q, cleanSection(), { closed: q.closed });
}
export function branchAction(
  s: StudioHouse,
  key: string,
  action: 'valve' | 'leak' | 'clog' | 'repair' | 'auto' | 'track',
) {
  if (!outlets(s).includes(key)) return '请先接入卫浴末端';
  monitor(s);
  const t = (s.rain!.service ??= { sites: {}, auto: false, energy: 0, fixed: 0 } as Service);
  const q = (t.sites[key] ??= cleanSection());
  if (action === 'auto') {
    t.auto = !t.auto;
    return t.auto ? '支路自动检修已启动' : '支路自动检修已暂停';
  }
  if (action === 'track') return '已接入支路监测';
  if (action === 'valve') {
    if (q.closed && q.fault) return '请先完成支路检修';
    q.closed = !q.closed;
    if (q.closed) halt(s, key);
    return q.closed ? '局部关阀 · 其他支路照常供水' : '支路已通水';
  }
  if (action === 'repair') {
    if (!q.fault && !q.wear && !q.work) return '支路状态良好';
    if (!q.closed && q.delay !== 3) return '先关闭该支路';
    q.work = (Math.floor(q.work / 10) + 1) * 10;
    if (q.work >= 30) {
      complete(t, q);
      return q.closed ? '试压通过 · 请手动开阀' : '试压通过 · 支路复供';
    }
    return q.work === 10
      ? q.fault === 2
        ? '堵点已定位 · 清理滤网'
        : '漏点已定位 · 更换密封'
      : '处理完成 · 等待保压复测';
  }
  if (q.fault || q.work || q.closed || isolated(s) || !flowing(s, key)) return '支路异常或未通水';
  if (action === 'leak' && !s.rain!.bath?.clean) return '净水不足';
  q.fault = action === 'leak' ? 1 : 2;
  return action === 'leak' ? '支路试漏 · 保护阀就绪' : '模拟堵塞 · 末端压降 32 kPa';
}
export function tickSections(s: StudioHouse, bill: RainBudget) {
  const r = s.rain!,
    t = r.service;
  if (!t) return 0;
  let wet = 0;
  for (const [key, q] of Object.entries(t.sites)) {
    if (!q.fault && !q.closed && q.wear >= 20000) {
      q.fault = r.bath?.clean && t.fixed % 2 === 0 ? 1 : 2;
    }
    if (q.fault === 1 && !q.closed && q.delay < 3) {
      if (!isolated(s) && flowing(s, key)) {
        const point = readCell(s.design, key)!;
        if (r.bath?.clean) {
          const n = Math.min(5, r.bath.clean);
          r.bath.clean -= n;
          r.guard!.lost += n;
          const excess = spill(s, point.level, point, n);
          bill.overflow += excess;
          if (n > excess) wet |= 1 << point.level;
        }
        if (++q.delay === 3) halt(s, key);
      }
      continue;
    }
    if (t.auto && (q.fault || q.work || q.wear >= 16000) && !energized(s, 9) && supplyRepair(s)) {
      t.energy += 6;
      if (++q.work >= 30) complete(t, q);
    }
  }
  return wet;
}
export function wearBranch(s: StudioHouse, key: string | undefined, ml: number) {
  const q = key && s.rain?.service?.sites[key];
  if (q && !q.fault) q.wear = Math.min(20000, q.wear + ml);
}
export function validSections(s: StudioHouse) {
  const t = s.rain?.service;
  if (t === undefined) return true;
  const good = (n: number) => Number.isSafeInteger(n) && n >= 0;
  if (
    !t ||
    !s.rain?.guard ||
    typeof t.auto !== 'boolean' ||
    !good(t.fixed) ||
    !good(t.energy) ||
    t.energy % 6 ||
    !t.sites ||
    typeof t.sites !== 'object' ||
    Array.isArray(t.sites)
  )
    return false;
  return Object.entries(t.sites).every(
    ([k, q]) =>
      k.length <= 14 &&
      !!readCell(s.design, k) &&
      !!q &&
      [0, 1, 2].includes(q.fault) &&
      typeof q.closed === 'boolean' &&
      good(q.wear) &&
      q.wear <= 20000 &&
      good(q.delay) &&
      q.delay <= 3 &&
      (q.fault === 1 || !q.delay) &&
      good(q.work) &&
      q.work < 30,
  );
}
