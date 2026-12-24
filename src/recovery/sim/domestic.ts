import { signal } from './homeRules';
import { wearBranch } from './branchService';
import { branchKey } from './supplyPlan';
import { blockedFeed } from './pipeGuard';
import { delivery, tempText, warmLine, running } from './hydraulics';
import type { HomesteadState } from './homestead';
import type { Furnishing, StudioHouse } from './studio';
import { yieldJ } from './roofPlan';
import { account, controls, type Shower } from './homeWater';
import { piped, media, type Medium } from './supplyPlan';
import { plugged, connect } from './houseWiring';
import { recordFlow, heatingBatch, supplyWater } from './homePower';
import { areas, zones } from './roomAir';
export type Bath = {
  thermal?: { on: boolean; captured: number; useful: number; spill: number; buffer: number };
  boiler?: { on: boolean; hot: number; heated: number; drawn: number; joules: number; mix: 0 | 1 | 2 };
  purify: boolean;
  clean: number;
  grey: number;
  filtered: number;
  washed: number;
  flushed: number;
  dumped: number;
  freshTicks: number;
};
export const cistern = 2000;
export const fixtures = { sink: ['洗漱', 100], shower: ['淋浴', 400], wc: ['冲洗坐便', 200] } as const;
export function fixture(k: string) {
  return Object.hasOwn(fixtures, k) ? fixtures[k as keyof typeof fixtures] : undefined;
}
export const hotCapacity = 1000;
export const mixes = ['冷水 15°C', '温水 35°C', '热水 45°C'];
export function boiler(s: StudioHouse) {
  const b = bath(s);
  return (b.boiler ??= { on: false, hot: 0, heated: 0, drawn: 0, joules: 0, mix: 0 as const });
}
export function toggleHeat(s: StudioHouse) {
  const t = boiler(s);
  t.on = !t.on;
  return t.on ? '热水器已启动 · ' + heaterStatus(s) : '已停止加热 · 保留热水';
}
export function cycleMix(s: StudioHouse) {
  const b = boiler(s);
  b.mix = b.mix === 0 ? 1 : b.mix === 1 ? 2 : 0;
  return '洗浴混水 · ' + mixes[b.mix];
}
export function heaterStatus(s: StudioHouse) {
  const b = s.rain?.bath;
  if (blockedFeed(s)) return blockedFeed(s);
  const units = s.items.filter((f) => f.kind === 'heater');
  if (!units.length) return '请按 I 放热水器';
  const usable = units.filter((f) => s.rain?.care?.[s.items.indexOf(f)]?.wear !== 100);
  if (!usable.length) return '设备损坏';
  const fed = usable.filter((f) => piped(s, f, 'cold'));
  if (!fed.length) return '冷水断管';
  const pressurized = fed.filter((f) => delivery(s, f, 0).ok);
  if (!pressurized.length) return '水压不足 · 第 16 页增压';
  if (!pressurized.some((f) => plugged(s, f.level, f))) return '未接插座';
  if (!b?.boiler || !(signal(s, 'heat') ?? b.boiler.on)) return '待机';
  if (b.boiler.hot === hotCapacity) return '热罐已满';
  if (b.clean < 5) return '冷水不足';
  return '加热';
}
export function mixNeeds(
  s: StudioHouse,
  f: Furnishing,
  mix = running(s, f)?.mix ?? s.rain?.bath?.boiler?.mix ?? 0,
) {
  const n = fixture(f.kind)?.[1] ?? 0;
  const hot = f.kind === 'wc' ? 0 : n * [0, 0.5, 0.75][mix];
  const cold = f.kind === 'wc' ? 0 : n - hot;
  const lines: Medium[] = f.kind === 'wc' ? ['grey'] : hot ? ['cold', 'hot', 'grey'] : ['cold', 'grey'];
  const missing = lines
    .filter((c) => !piped(s, f, c))
    .map((c) => media[c])
    .join('、');
  return { hot, cold, missing, ...delivery(s, f, n ? hot / n : 0) };
}
export function validBath(s: StudioHouse) {
  const b = s.rain?.bath;
  const solar = b?.thermal;
  if (
    solar !== undefined &&
    (!solar ||
      !b?.boiler ||
      typeof solar.on !== 'boolean' ||
      ![solar.captured, solar.useful, solar.spill, solar.buffer].every(
        (n) => Number.isSafeInteger(n) && n >= 0,
      ) ||
      solar.useful % 12 ||
      solar.buffer >= 12 ||
      solar.captured !== solar.useful + solar.spill + solar.buffer)
  )
    return false;
  const t = b?.boiler;
  if (
    t !== undefined &&
    (!t ||
      typeof t.on !== 'boolean' ||
      ![0, 1, 2].includes(t.mix) ||
      ![t.hot, t.heated, t.drawn, t.joules].every((n) => Number.isSafeInteger(n) && n >= 0) ||
      t.hot > hotCapacity ||
      t.heated % 5 ||
      t.drawn % (s.rain?.delivery?.flow ? 5 : 25) ||
      t.drawn > b!.washed * 0.75 ||
      t.heated !== t.hot + t.drawn ||
      t.joules % 12 ||
      t.joules + (solar?.useful ?? 0) !== (t.heated / 5) * 12)
  )
    return false;
  if (
    (s.rain?.service?.energy ?? 0) +
      (s.rain?.guard?.energy ?? 0) +
      (t?.joules ?? 0) +
      (s.rain?.delivery?.pumpJ ?? 0) +
      (s.rain?.delivery?.flow?.driveJ ?? 0) +
      (s.rain?.loop?.pumpJ ?? 0) +
      (s.rain?.loop?.heatJ ?? 0) >
    (s.rain?.plant?.used ?? 0) + (s.rain?.board?.spentJ ?? 0)
  )
    return false;
  return (
    b === undefined ||
    (!!b &&
      !!s.rain?.plant &&
      typeof b.purify === 'boolean' &&
      [b.clean, b.grey, b.filtered, b.washed, b.flushed, b.dumped, b.freshTicks].every(
        (n) => Number.isSafeInteger(n) && n >= 0,
      ) &&
      b.clean <= cistern &&
      b.grey <= cistern &&
      b.freshTicks <= 1500 &&
      b.washed % (s.rain?.delivery?.flow ? 20 : 100) === 0 &&
      b.flushed % (s.rain?.delivery?.flow ? 20 : 200) === 0 &&
      b.filtered === b.clean + (t?.hot ?? 0) + b.washed + (s.rain?.guard?.lost ?? 0) &&
      b.washed === b.grey + b.flushed + b.dumped)
  );
}
function bath(s: StudioHouse): Bath {
  connect(s);
  const r = controls(s),
    b = (r.bath ??= {
      purify: false,
      clean: 0,
      grey: 0,
      filtered: 0,
      washed: 0,
      flushed: 0,
      dumped: 0,
      freshTicks: 0,
    });
  return b;
}
export function toggleFilter(s: StudioHouse) {
  const b = bath(s);
  b.purify = !b.purify;
  return b.purify ? '已开启净水 · 优先用本宅电力' : '净水机已关闭';
}
export function toggleCollector(s: StudioHouse) {
  boiler(s);
  const v = (s.rain!.bath!.thermal ??= { on: false, captured: 0, useful: 0, spill: 0, buffer: 0 });
  v.on = !v.on;
  return v.on ? '已开启太阳能集热' : '已关闭太阳能集热';
}
// Closed-loop collectors deliver heat through a tank exchanger. Keep a
// sub-batch remainder only while there is both cold feed and storage space.
function collect(s: StudioHouse, b: Bath, sky: Shower) {
  const v = b.thermal,
    t = b.boiler;
  if (!v?.on || !t) return;
  const base = Math.round([12, 4, 0][sky.phase ?? 0] * (1 - 0.8 * Math.min(1, sky.rain)));
  for (const u of s.rain?.plant?.units ?? [])
    if (u.kind === 'collector') {
      const j = yieldJ(u, base, sky.rain);
      v.captured += j;
      v.buffer += j;
    }
  const batches = Math.floor(Math.min(v.buffer / 12, b.clean / 5, (hotCapacity - t.hot) / 5));
  b.clean -= batches * 5;
  t.hot += batches * 5;
  t.heated += batches * 5;
  v.useful += batches * 12;
  v.buffer -= batches * 12;
  if (b.clean < 5 || t.hot === hotCapacity) {
    v.spill += v.buffer;
    v.buffer = 0;
  }
}
export function tickBath(s: StudioHouse, sky: Shower = { rain: 0, wind: 0 }) {
  const r = s.rain!,
    b = r.bath;
  if (!b) return;
  if (b.freshTicks) b.freshTicks--;
  const ml = Math.min(25, r.tankMl, cistern - b.clean);
  if ((signal(s, 'filter') ?? b.purify) && ml && supplyWater(s)) {
    r.tankMl -= ml;
    b.clean += ml;
    b.filtered += ml;
    recordFlow(s,'filter',ml);
  }
  const t = b.boiler;
  const prior = b.thermal?.captured;
  collect(s, b, sky);
  if (t && (signal(s, 'heat') ?? t.on) && heaterStatus(s) === '加热') {
    // A 45 °C wash takes 75 mL. Finish odd half-batches at half power.
    const amount = heatingBatch(
      s,
      b.clean >= 10 && hotCapacity - t.hot >= 10 ? 10 : 5,
      b.thermal?.captured !== prior,
    );
    if (!amount) return;
    b.clean -= amount;
    t.hot += amount;
    t.heated += amount;
    recordFlow(s,'heat',amount);
    t.joules += (amount / 5) * 12;
  }
}
export function dumpGrey(h: HomesteadState, s: StudioHouse) {
  const b = s.rain?.bath;
  if (!b?.grey) return '灰水箱已空';
  const n = b.grey;
  b.dumped += n;
  b.grey = 0;
  account(h).drained += n;
  return '外排灰水 ' + n + ' mL';
}
export function useFixture(h: HomesteadState, s: StudioHouse, f: Furnishing) {
  const spec = fixture(f.kind),
    i = s.items.indexOf(f),
    b = s.rain?.bath;
  if (!spec || i < 0 || s.rain?.care?.[i]?.wear === 100) return '设备不可用';
  return transfer(h, s, f, spec[1], true, mixNeeds(s, f));
}
// Transfer exactly one delivered volume. Legacy simulation fixtures may
// still request the whole batch. Live outlets use 20 mL integer pulses.
export function transfer(
  h: HomesteadState,
  s: StudioHouse,
  f: Furnishing,
  n: number,
  complete: boolean,
  reading: ReturnType<typeof mixNeeds>,
) {
  if (blockedFeed(s)) return blockedFeed(s);
  const [name, total] = fixture(f.kind)!;
  const b = s.rain?.bath;
  const { missing, pressure, need, mixed, ok } = reading;
  const hot = (n * reading.hot) / total,
    cold = (n * reading.cold) / total;
  if (missing) return missing + '未接通 · 检查立管、阀门与接口';
  if (!ok) return '水压不足 ' + pressure + ' / ' + need + ' kPa · 第 16 页增压';
  if (f.kind === 'wc') {
    if (!b || b.grey < n) return '灰水不足 · 先洗漱或淋浴';
    b.grey -= n;
    b.flushed += n;
    account(h).drained += n;
    return '回用灰水冲洗 · 外排 ' + n + ' mL';
  }
  if (hot > (b?.boiler?.hot ?? 0)) return '热水不足 · 等待加热或改用冷水';
  if (!b || b.clean < cold) return '净水不足 · Shift F 第 10 页开启净水机';
  if (b.grey + n > cistern) return '灰水箱将满 · 冲洗坐便或外排';
  b.clean -= cold;
  if (hot && b.boiler) {
    b.boiler.hot -= hot;
    b.boiler.drawn += hot;
    warmLine(s, f.level);
  }
  if (s.rain?.service) wearBranch(s, branchKey(s, f), n);
  b.washed += n;
  b.grey += n;
  const shower = f.kind === 'shower';
  if (complete) b.freshTicks = Math.max(b.freshTicks, (shower ? 1200 : 300) + (mixed >= 300 ? 300 : 0));
  const a = areas(s, f.level)[zones(s.design, f.level).index(f)];
  if (a) {
    a.rh = Math.min(
      1000,
      a.rh + ((shower ? 220 : 35) * n) / total + Math.floor((Math.max(0, mixed - 150) * n) / 2000),
    );
    a.temp = Math.min(450, a.temp + (complete ? Math.floor((Math.max(0, mixed - 150) * total) / 10000) : 0));
  }
  return tempText(mixed) + ' ' + name + '完成 · 回收灰水 ' + n + ' mL · 休息技力恢复加快';
}
