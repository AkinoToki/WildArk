import { isolated } from './pipeGuard';
import type { Furnishing, StudioHouse } from './studio';
import { route, section } from './supplyPlan';
import { energized, supplyBooster } from './homePower';
import { areas, zones } from './roomAir';
import { connect } from './houseWiring';

export type Draw = {
  i: number;
  mix: number;
  left: number;
  credit: number;
  wait: number;
  rate: number;
  loss: number;
};
export type Flow = { runs: Draw[]; variable: boolean; speed: number; driveJ: number; cursor: number };
export type Delivery = { flow?: Flow; boost: boolean; wrapped: boolean; pumpJ: number; warm: number[] };
export function setDelivery(s: StudioHouse, key: 'boost' | 'wrapped') {
  connect(s);
  const d = (s.rain!.delivery ??= { boost: false, wrapped: false, pumpJ: 0, warm: [0, 0] });
  d[key] = !d[key];
  if (key === 'boost' && d.flow) {
    d.flow.variable = false;
    d.flow.speed = 0;
  }
  return (key === 'boost' ? '增压泵' : '热管保温') + (d[key] ? '已开启' : '已关闭');
}
export function validDelivery(s: StudioHouse) {
  const d = s.rain?.delivery;
  return (
    d === undefined ||
    !!(
      d &&
      s.rain?.plant &&
      typeof d.boost === 'boolean' &&
      typeof d.wrapped === 'boolean' &&
      Number.isSafeInteger(d.pumpJ) &&
      d.pumpJ >= 0 &&
      d.pumpJ % 8 === 0 &&
      Array.isArray(d.warm) &&
      d.warm.length === 2 &&
      d.warm.every((n) => Number.isInteger(n) && n >= 0 && n <= 600)
    )
  );
}
export function tickDelivery(s: StudioHouse) {
  const d = s.rain?.delivery;
  if (!d) return;
  if (!isolated(s) && d.boost && !d.flow?.variable && supplyBooster(s)) d.pumpJ += 8;
  for (let i = 0; i < d.warm.length; i++) d.warm[i] = Math.max(0, d.warm[i] - (d.wrapped ? 1 : 3));
}
export function warmLine(s: StudioHouse, level: number) {
  const d = (s.rain!.delivery ??= { boost: false, wrapped: false, pumpJ: 0, warm: [0, 0] });
  d.warm[level] = 600;
}
export const boosting = (s: StudioHouse) => !!s.rain?.delivery?.boost && energized(s, 7);
export function ensureDelivery(s: StudioHouse) {
  connect(s);
  return (s.rain!.delivery ??= { boost: false, wrapped: false, pumpJ: 0, warm: [0, 0] });
}
export function running(s: StudioHouse, f: Furnishing) {
  const i = s.items.indexOf(f);
  return s.rain?.delivery?.flow?.runs.find((j) => j.i === i);
}
export function head(s: StudioHouse) {
  const flow = s.rain?.delivery?.flow;
  return boosting(s) ? (flow?.variable ? flow.speed * 7 : 56) : 0;
}
// kPa at nominal fixture flow. Vertical head and pipe friction are separate.
export function delivery(s: StudioHouse, f: Furnishing, hotFraction: number) {
  const cold = route(s, f, f.kind === 'wc' ? 'grey' : 'cold');
  const hot = hotFraction ? route(s, f, 'hot') : 0;
  const length = Math.max(cold, hot);
  const base =
    64 -
    (section(s, f)?.fault === 2 ? 32 : 0) -
    30 * f.level -
    2 * length -
    (s.rain?.guard?.fault === 2 ? 32 : 0);
  const pressure = isolated(s) ? 0 : Math.max(0, base + head(s) - (running(s, f)?.loss ?? 0));
  const need = f.kind === 'shower' ? 38 : f.kind === 'wc' ? 14 : 20;
  const d = s.rain?.delivery;
  const air = areas(s, f.level)[zones(s.design, f.level).index(f)]?.temp ?? 200;
  // Tenths of a degree. Thermal resistance grows with insulation. Warm
  // pipes lower the next draw's loss until they return to room temperature.
  const delta = Math.max(0, 550 - air);
  const segments = Number.isFinite(hot) ? hot : 0;
  const loss = Math.round(
    (delta * segments * (1200 - (d?.warm[f.level] ?? 0))) / (1200 * (segments + (d?.wrapped ? 180 : 45))),
  );
  const outlet = 550 - loss;
  const run = Number.isFinite(cold) ? cold : 0;
  const inlet = 150 + Math.round(((air - 150) * run) / (run + 90));
  const mixed = inlet + Math.round((outlet - inlet) * hotFraction);
  return { base, pressure, need, ok: pressure >= need, metres: length / 2, inlet, outlet, mixed };
}
export const tempText = (t: number) => (t / 10).toFixed(1) + '°C';
