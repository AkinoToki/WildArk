import type { StudioHouse } from './studio';
import type { HomesteadState } from './homestead';
import type { FactoryState } from './factory';
// Keep the factory validator independent of home simulation and UI initialization.
export type Exchange = { inJ: number; outJ: number; inMl: number; outMl: number };
export type Link = Exchange & { power: number; water: number; industrial: boolean };
export type Industry = { inJ: number; outJ: number; inMl: number; boostW: number; feedW: number };
const keys = ['inJ', 'outJ', 'inMl', 'outMl'] as const;
const zero = (): Exchange => ({ inJ: 0, outJ: 0, inMl: 0, outMl: 0 });
const valid = (v: number) => Number.isSafeInteger(v) && v >= 0;
function validTotals(l: Exchange) {
  return !!l && keys.every((k) => valid(l[k])) && l.inMl % 100 === 0 && l.outMl % 100 === 0;
}
export function validLink(s: StudioHouse) {
  const l = s.rain?.link;
  return (
    l === undefined ||
    !!(
      s.rain?.plant &&
      validTotals(l) &&
      typeof l.industrial === 'boolean' &&
      [l.water, l.power].every((n) => valid(n) && n < 4)
    )
  );
}
function add(a: Exchange, b: Exchange) {
  for (const k of keys) a[k] += b[k];
}
export function retireLink(h: HomesteadState, s: StudioHouse) {
  const l = s.rain?.link;
  if (l) add((h.ledger.retired ??= zero()), l);
}
export function exchanges(h?: HomesteadState) {
  const sum = zero();
  if (h?.ledger.retired !== undefined) {
    if (!validTotals(h.ledger.retired)) return;
    add(sum, h.ledger.retired);
  }
  for (const s of h?.studios ?? []) {
    if (!validLink(s)) return;
    if (s.rain?.link) add(sum, s.rain.link);
  }
  return validTotals(sum) ? sum : undefined;
}
export function validIndustry(f: FactoryState) {
  const g = f.intertie;
  if (g === undefined) return true;
  return !!(
    g &&
    f.storage &&
    f.unlocked &&
    [g.inJ, g.outJ, g.inMl, g.boostW, g.feedW].every(valid) &&
    g.inMl % 100 === 0 &&
    g.inJ >= g.boostW / 10 &&
    g.outJ >= g.feedW / 10 &&
    g.boostW <= 24000 &&
    g.feedW <= 24000 &&
    !(g.feedW && g.boostW) &&
    g.inJ + g.outJ <= f.tick * 2400
  );
}
export function balanced(h?: HomesteadState, f?: FactoryState) {
  const a = exchanges(h),
    g = f?.intertie;
  return !!(
    a &&
    (!f || validIndustry(f)) &&
    a.outMl === a.inMl + (g?.inMl ?? 0) &&
    a.outJ + (g?.outJ ?? 0) === a.inJ + (g?.inJ ?? 0)
  );
}
