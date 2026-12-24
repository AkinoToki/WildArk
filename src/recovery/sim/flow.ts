import { signal } from './homeRules';
import { blockedFeed } from './pipeGuard';
import type { HomesteadState } from './homestead';
import type { Furnishing, StudioHouse } from './studio';
import { plugged } from './houseWiring';
import { delivery, ensureDelivery, running, type Draw, type Flow } from './hydraulics';
import { fixture, mixNeeds, transfer, cistern, hotCapacity } from './domestic';
import { supplyBooster } from './homePower';
import { route, type Medium } from './supplyPlan';

export const speedPower = [0, 10, 10, 20, 30, 40, 50, 60, 80, 100, 120, 150, 180];
export const maxDraws = 6;
function system(s: StudioHouse): Flow {
  const d = ensureDelivery(s);
  return (d.flow ??= { runs: [], variable: false, speed: 0, driveJ: 0, cursor: 0 });
}
export function cyclePump(s: StudioHouse) {
  const d = ensureDelivery(s),
    v = system(s);
  // From off, one press selects the demand-driven mode.
  const wasVariable = v.variable;
  v.variable = !d.boost;
  d.boost = v.variable || wasVariable;
  v.speed = 0;
  return v.variable ? '变频泵 · 按需启停' : d.boost ? '定频泵 · 80 W' : '增压泵已关闭';
}
const inRange = (v: number, max: number) => Number.isSafeInteger(v) && v >= 0 && v <= max;
export function validFlow(s: StudioHouse) {
  const d = s.rain?.delivery,
    v = d?.flow;
  if (v === undefined) return true;
  if (
    !v ||
    !Array.isArray(v.runs) ||
    v.runs.length > maxDraws ||
    typeof v.variable !== 'boolean' ||
    (v.variable && !d!.boost) ||
    !inRange(v.speed, 12) ||
    (!v.variable && v.speed !== 0) ||
    !inRange(v.driveJ, Number.MAX_SAFE_INTEGER) ||
    !inRange(v.cursor, maxDraws - 1)
  )
    return false;
  const seen = new Set<number>();
  return v.runs.every((j) => {
    if (!j || !inRange(j.i, s.items.length - 1) || seen.has(j.i)) return false;
    seen.add(j.i);
    const k = s.items[j.i].kind,
      def = fixture(k);
    return (
      !!def &&
      !!s.rain?.bath &&
      inRange(j.mix, 2) &&
      (k !== 'wc' || j.mix === 0) &&
      j.left > 0 &&
      inRange(j.left, def[1]) &&
      j.left % 20 === 0 &&
      inRange(j.credit, 199) &&
      inRange(j.wait, 59) &&
      inRange(j.rate, 40) &&
      inRange(j.loss, 60)
    );
  });
}
const nominal = (f: Furnishing) => (f.kind === 'sink' ? 20 : 40);
function shortage(s: StudioHouse, f: Furnishing, hot: number, cold: number, n: number) {
  const b = s.rain?.bath;
  if (f.kind === 'wc') return (b?.grey ?? 0) < n ? '灰水不足' : '';
  if ((b?.boiler?.hot ?? 0) < hot) return '热水不足';
  if (!b || b.clean < cold) return '净水不足';
  return b.grey + n > cistern ? '灰水箱将满' : '';
}
export function toggleDraw(s: StudioHouse, f: Furnishing) {
  const def = fixture(f.kind),
    i = s.items.indexOf(f);
  if (!def || i < 0) return '设备不可用';
  const old = running(s, f);
  if (old) {
    const v = system(s);
    v.runs = v.runs.filter((j) => j !== old);
    return '已停止 · 用水 ' + (def[1] - old.left) + ' mL';
  }
  if (blockedFeed(s)) return blockedFeed(s);
  if (s.rain?.care?.[i]?.wear === 100) return '设备损坏';
  const b = s.rain?.bath,
    mix = f.kind === 'wc' ? 0 : (b?.boiler?.mix ?? 0);
  const n = mixNeeds(s, f, mix);
  if (n.missing) return n.missing + '未接通 · 检查立管与阀门';
  if (!n.ok && !s.rain?.delivery?.flow?.variable) return '水压不足 · 第 17 页开启变频泵';
  const lack = shortage(s, f, n.hot, n.cold, def[1]);
  if (lack) return lack;
  const v = system(s);
  if (v.runs.length >= maxDraws) return '同时用水上限 6 处';
  v.runs.push({ i, mix, left: def[1], credit: 0, wait: 0, rate: 0, loss: 0 });
  return def[0] + '开始 · 再按 F 停止';
}
function path(s: StudioHouse, f: Furnishing, medium: Medium) {
  const keys: string[] = [];
  route(s, f, medium, keys);
  return keys;
}
function approach(n: number, target: number, step: number) {
  return n + Math.min(step, Math.max(-step, target - n));
}
// Sample all open taps before any transfer. A shared header causes a small
// loss; branches that also share actual pipe segments see additional drag.
export function tickDraws(h: HomesteadState, s: StudioHouse) {
  const v = s.rain?.delivery?.flow;
  if (!v) return;
  const open = v.runs.flatMap((j) => {
    const f = s.items[j.i];
    if (!f || !fixture(f.kind) || s.rain?.care?.[j.i]?.wear === 100) return [];
    const n = mixNeeds(s, f, j.mix),
      total = fixture(f.kind)![1];
    if (n.missing || shortage(s, f, (n.hot * 20) / total, (n.cold * 20) / total, 20)) return [];
    return [
      {
        j,
        f,
        n,
        rate: nominal(f),
        feed: path(s, f, f.kind === 'wc' ? 'grey' : 'cold'),
        hot: n.hot ? path(s, f, 'hot') : [],
      },
    ];
  });
  let target = 0;
  for (const a of open) {
    let drag = 0;
    for (const b of open) {
      if (a === b) continue;
      const same = (a.f.kind === 'wc') === (b.f.kind === 'wc');
      if (!same) continue;
      const shared =
        a.feed.filter((k) => b.feed.includes(k)).length + a.hot.filter((k) => b.hot.includes(k)).length;
      drag += Math.ceil(((6 + Math.min(14, shared)) * b.rate) / 40);
    }
    // The drive responds to the previous pressure sample, one tick behind the valve.
    target = Math.max(target, Math.ceil((a.n.need + 8 - a.n.base + a.j.loss) / 7));
    a.j.loss = approach(a.j.loss, Math.min(60, drag), 4);
  }
  if (v.variable) {
    // A single tank can be fed by any wired heater. Choose the lowest
    // reachable pressure target even when the last tap is closed.
    const b = s.rain?.bath;
    if (b?.boiler && (signal(s, 'heat') ?? b.boiler.on) && b.clean >= 5 && b.boiler.hot < hotCapacity) {
      let minimum = Infinity;
      for (const [i, f] of s.items.entries()) {
        if (f.kind !== 'heater' || s.rain?.care?.[i]?.wear === 100 || !plugged(s, f.level, f)) continue;
        const { need, base } = delivery(s, f, 0);
        minimum = Math.min(minimum, Math.ceil((need + 8 - base) / 7));
      }
      if (minimum <= 12) target = Math.max(target, minimum);
    }
    const speed = approach(v.speed, Math.min(12, target), 1);
    const watts = speedPower[speed];
    v.speed = watts && supplyBooster(s, watts) ? speed : 0;
    v.driveJ += speedPower[v.speed] / 10;
  }
  const ready = open.map((a) => {
    const n = mixNeeds(s, a.f, a.j.mix);
    const rate = n.ok ? Math.max(1, Math.floor(a.rate * Math.min(1, n.pressure / (n.need + 8)))) : 0;
    return { ...a, n, rate };
  });
  const load = ready.reduce((sum, a) => sum + a.rate, 0);
  const survivors: Draw[] = [];
  // Integer rate credits, 200 units per 20 mL pulse at 10 Hz. Rotate the
  // first claimant so a nearly empty tank has no permanent index priority.
  for (let k = 0; k < ready.length; k++) {
    const { j, n, rate, f } = ready[(k + v.cursor) % ready.length];
    j.rate = load > 48 ? Math.floor((rate * 48) / load) : rate;
    j.wait = j.rate ? 0 : j.wait + 1;
    if (j.wait >= 60) continue;
    j.credit += j.rate;
    if (j.credit >= 200) {
      const total = fixture(f.kind)![1];
      if (shortage(s, f, (n.hot * 20) / total, (n.cold * 20) / total, 20)) continue;
      transfer(h, s, f, 20, j.left === 20, n);
      j.left -= 20;
      j.credit -= 200;
    }
    if (j.left) survivors.push(j);
  }
  v.runs = survivors.sort((a, b) => a.i - b.i);
  v.cursor = (v.cursor + 1) % Math.max(1, v.runs.length);
}
