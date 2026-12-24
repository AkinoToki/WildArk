import { signal } from './homeRules';
import { connect, plugged, zonePower } from './houseWiring';
import { areas, syncAreas, zones, waterByRoom } from './roomAir';
import { energized, supplyFans, supplyClimate } from './homePower';
import { controls, opened, type Shower } from './homeWater';
import type { StudioHouse } from './studio';
import { applianceOn } from './appliances';
import { levelWater } from './plumbing';

// Per-storey gameplay climate. Temperature in tenths of a degree, humidity
// in tenths of a percent. Air is a condition index, never a liquid store.
export const conditions = { off: '停机', auto: '恒温除湿', heat: '制暖', cool: '制冷', dry: '除湿' };
type Mode = keyof typeof conditions;
export type Air = {
  condition?: Mode;
  insulated?: boolean;
  sealed?: boolean;
  temp: number;
  rh: number;
  outside: number;
  fan: 'off' | 'auto' | 'on';
};
export const freshAir = (): Air => ({ temp: 210, rh: 520, outside: 430, fan: 'off' });
export function validAir(s: StudioHouse) {
  const a = s.rain?.air;
  const valid = (v: Air) =>
    !!v &&
    Number.isInteger(v.temp) &&
    v.temp >= 0 &&
    v.temp <= 450 &&
    Number.isInteger(v.rh) &&
    v.rh >= 0 &&
    v.rh <= 1000 &&
    Number.isInteger(v.outside) &&
    v.outside >= 0 &&
    v.outside <= 1000 &&
    (v.condition === undefined ||
      (!!s.rain?.plant && typeof v.condition === 'string' && Object.hasOwn(conditions, v.condition))) &&
    [v.insulated, v.sealed].every((k) => k === undefined || typeof k === 'boolean') &&
    ['off', 'auto', 'on'].includes(v.fan);
  const rooms = s.rain?.areas;
  if (
    rooms !== undefined &&
    (!a ||
      !Array.isArray(rooms) ||
      rooms.length !== s.design.floors ||
      !rooms.every((list, l) => {
        const n = zones(s.design, l).rooms.length;
        return Array.isArray(list) && list.length === (n > 1 ? n : 0) && list.every(valid);
      }))
  )
    return false;
  return a === undefined || (Array.isArray(a) && a.length === s.design.floors && a.every(valid));
}
export function configure(s: StudioHouse, l: number, i: number, key: 'condition' | 'insulated' | 'sealed') {
  const r = controls(s);
  r.air ??= Array.from({ length: s.design.floors }, freshAir);
  if (!r.areas) syncAreas(s);
  const a = areas(s, l)[i];
  if (key === 'condition') {
    connect(s);
    const options = Object.keys(conditions) as Mode[];
    a.condition = options[(options.indexOf(a.condition ?? 'off') + 1) % options.length];
    return '空调 · ' + conditions[a.condition];
  }
  a[key] = !a[key];
  return (key === 'sealed' ? '感应隔热门' : '外墙保温') + (a[key] ? '已启用' : '已关闭');
}
const travelers = new WeakMap<StudioHouse, { l: number; x: number; z: number }>();
export function crossing(s: StudioHouse, l: number, p?: { x: number; z: number }) {
  if (p) travelers.set(s, { l, x: p.x, z: p.z });
  else travelers.delete(s);
}
export function shutter(s: StudioHouse, l: number, k: number) {
  const plan = zones(s.design, l),
    pair = plan.doors[k];
  if (!pair.some((i) => s.rain?.areas?.[l]?.[i]?.sealed)) return 'none';
  const t = travelers.get(s),
    p = plan.thresholds[k].p;
  return t?.l === l && Math.hypot(t.x - p.x, t.z - p.z) < 1.36 ? 'open' : 'closed';
}
const demand = new WeakMap<Air, { watts: number; paid: boolean }>();
export const climateReading = (a: Air) => demand.get(a);
function wantsFan(s: StudioHouse, a: Air) {
  const forced = signal(s, 'vent');
  if (forced !== undefined) return forced;
  return a.fan === 'on' || (a.fan === 'auto' && a.rh >= 600 && a.outside + 30 < a.rh);
}
export function ventilation(s: StudioHouse, level: number, i?: number) {
  const plan = zones(s.design, level);
  const a = i === undefined ? (s.rain?.air?.[level] ?? freshAir()) : areas(s, level)[i];
  const vents = plan.openings
    .filter((v) => (i === undefined || v.room === i) && opened(s, v.a))
    .map((v) => v.a);
  const cross = vents.some((v) => vents.some((w) => v.nx * w.nx + v.nz * w.nz < -0.3));
  const fan =
    (i === undefined
      ? areas(s, level).some((v, j) => wantsFan(s, v) && zonePower(s, level, j))
      : wantsFan(s, a) && zonePower(s, level, i)) && energized(s, 2);
  const heat =
    energized(s, 1) &&
    s.items.some(
      (f, idx) =>
        f.level === level &&
        (i === undefined || plan.index(f) === i) &&
        f.kind === 'stove' &&
        plugged(s, level, f) &&
        applianceOn(f) &&
        s.rain?.care?.[idx]?.wear !== 100,
    );
  return { cross, vents: vents.length, fan, heat };
}
function approach(current: number, target: number, rate: number) {
  return current + Math.max(-rate, Math.min(rate, target - current));
}
export function tickAir(s: StudioHouse, sky: Shower) {
  const r = s.rain!;
  const rooms = (r.air ??= Array.from({ length: s.design.floors }, freshAir));
  const outdoor = [245, 185, 125][sky.phase ?? 0] - Math.round(55 * sky.rain);
  const moisture = Math.min(
    985,
    Math.round(430 + 490 * sky.rain + 80 * (sky.mist ?? 0) + 40 * (sky.wet ?? 0)),
  );

  if (!r.areas && s.design.dividers?.length && rooms.some((_, l) => zones(s.design, l).rooms.length > 1))
    syncAreas(s);
  const all = rooms.map((_, l) => areas(s, l));
  for (const a of all.flat()) a.outside = moisture;
  supplyFans(
    s,
    all.reduce((sum, list, l) => sum + list.filter((a, i) => wantsFan(s, a) && zonePower(s, l, i)).length, 0),
  );
  all.forEach((list, l) => {
    const split = list.length > 1;
    const plan = zones(s.design, l);
    const local = split ? waterByRoom(s, l) : [levelWater(s, l)];
    // Exchange only through real openings. Use the previous tick on both
    // sides so the order of the room picker cannot affect heat transfer.
    const links = list.map(() => [] as Air[]);
    for (const [k, [i, j]] of plan.doors.entries()) {
      if (shutter(s, l, k) === 'closed') continue;
      links[i].push({ ...list[j] });
      links[j].push({ ...list[i] });
    }
    list.forEach((a, i) => {
      const { fan, cross, vents, heat } = ventilation(s, l, i);
      const air = Math.min(
        9,
        (fan ? 4 : 0) + (cross ? 4 : Math.min(2, vents)) + (vents ? Math.round(2 * sky.wind) : 0),
      );
      const near = links[i];
      const loss = air + (a.insulated ? 1 : 2);
      const temp = Math.round(
        (outdoor * loss + 210 * 5 + (heat ? 520 : 0) + near.reduce((v, n) => v + 2 * n.temp, 0)) /
          (loss + 5 + near.length * 2),
      );
      const wet = Math.min(460, local[i]);
      const target = Math.min(
        995,
        Math.max(
          220,
          Math.round(
            ((490 + wet) * 5 + moisture * (air + 1) + near.reduce((v, n) => v + 2 * n.rh, 0)) /
              (air + 6 + 2 * near.length),
          ) - (heat ? 90 : 0),
        ),
      );
      const cooling = signal(s, 'cool');
      const mode = cooling === undefined ? a.condition : cooling ? 'cool' : 'off',
        auto = mode === 'auto';
      const warm = (auto || mode === 'heat') && a.temp < 215;
      const cool = (auto || mode === 'cool') && a.temp > 235;
      const dry = (auto || mode === 'dry') && a.rh > 560;
      const watts = (warm || cool ? 120 : 0) + (dry ? 90 : 0);
      const paid = !!watts && !!r.board && zonePower(s, l, i) && supplyClimate(s, watts);
      if (mode) demand.set(a, { watts, paid });
      a.temp = approach(
        a.temp,
        paid && (warm || cool) ? 225 : temp,
        paid && (warm || cool) ? 4 : 1 + Math.floor(air / 3),
      );
      a.rh = approach(a.rh, paid && dry ? 520 : target, paid && dry ? 12 : 3 + air);
    });
    if (split) {
      const avg = (k: 'temp' | 'rh') =>
        Math.round(
          list.reduce((v, a, i) => v + a[k] * plan.rooms[i].area, 0) /
            plan.rooms.reduce((v, z) => v + z.area, 0),
        );
      Object.assign(rooms[l], { temp: avg('temp'), rh: avg('rh'), outside: moisture });
    }
  });
}
export function drying(s: StudioHouse, level: number, room = 0) {
  const a = areas(s, level)[room];
  if (!a || a.rh >= 625) return 1;
  const v = ventilation(s, level, room);
  return a.temp >= 245 || v.fan || v.vents > 0 ? 2 : 1;
}
