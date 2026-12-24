import type { StudioHouse } from './studio';
import { meter, loads } from './homePower';
export type Period = {
  ticks: number;
  sun: number;
  wind: number;
  grid: number;
  used: number;
  peak: number;
  water: number;
  lost: number;
  lines: number[];
  shed: number;
};
export const period = (): Period => ({
  ticks: 0,
  sun: 0,
  wind: 0,
  grid: 0,
  used: 0,
  peak: 0,
  water: 0,
  lost: 0,
  lines: loads.map(() => 0),
  shed: 0,
});
// Keep only twelve five-second buckets. Values are paid joules, not requested watts.
export function logEnergy(s: StudioHouse, washed: number, lost: number) {
  const r = s.rain!,
    m = meter(s);
  if (!m || !r.board) return;
  const log = (r.history ??= []);
  if (!log.length || log[log.length - 1].ticks === 50) {
    if (log.length === 12) log.shift();
    log.push(period());
  }
  const a = log[log.length - 1];
  a.ticks++;
  a.sun += m.solar / 10;
  a.wind += m.wind / 10;
  a.grid += (m.draw - m.localW) / 10;
  a.used += m.draw / 10;
  a.peak = Math.max(a.peak, m.draw);
  a.water += (r.bath?.washed ?? 0) - washed;
  a.lost += (r.guard?.lost ?? 0) - lost;
  if (m.deferred) a.shed++;
  m.paid.forEach((w, i) => (a.lines[i] += w / 10));
}
export function summary(rows: Period[]) {
  const total = period();
  for (const a of rows) {
    for (const k of ['ticks', 'sun', 'wind', 'grid', 'used', 'water', 'lost', 'shed'] as const)
      total[k] += a[k];
    total.peak = Math.max(total.peak, a.peak);
    a.lines.forEach((n, i) => (total.lines[i] += n));
  }
  return total;
}
export function validHistory(s: StudioHouse) {
  const r = s.rain!,
    rows = r.history;
  if (rows === undefined) return true;
  const valid = (v: number) => Number.isSafeInteger(v) && v >= 0;
  if (!r.board || !Array.isArray(rows) || rows.length > 12) return false;
  for (const [i, b] of rows.entries()) {
    if (
      !b ||
      !Array.isArray(b.lines) ||
      b.lines.length !== loads.length ||
      ![b.ticks, b.sun, b.wind, b.grid, b.used, b.peak, b.water, b.lost, b.shed, ...b.lines].every(valid)
    )
      return false;
    if (
      b.ticks < 1 ||
      b.ticks > 50 ||
      (i < rows.length - 1 && b.ticks !== 50) ||
      b.shed > b.ticks ||
      b.grid > b.used ||
      b.peak > 6000 ||
      b.peak > b.used * 10 ||
      b.used * 10 > b.peak * b.ticks ||
      b.lines.reduce((n, v) => n + v, 0) !== b.used ||
      b.lost > 2000 * b.ticks ||
      b.water % 20 ||
      b.water > 120 * b.ticks
    )
      return false;
  }
  const a = summary(rows);
  return (
    a.grid <= r.board.spentJ &&
    a.used - a.grid <= (r.plant?.used ?? 0) &&
    a.sun + a.wind <= (r.plant?.produced ?? 0) &&
    a.water <= (r.bath?.washed ?? 0) &&
    a.lost <= (r.guard?.lost ?? 0)
  );
}
