import type { StudioDesign, StudioHouse } from './studio';
import { roomsOn, zoneAt } from './roomStyles';
import { doorCenter, type Point } from './floorPlan';
import { apertures } from './homeWater';
import { basin, readCell } from './floorWater';
import { freshAir, type Air } from './indoorClimate';

const layouts = new WeakMap<StudioDesign, ReturnType<typeof divide>[]>();
function divide(d: StudioDesign, l: number) {
  const rooms = roomsOn(d, l),
    thresholds: { p: Point; yaw: number }[] = [],
    doors: [number, number][] = [];
  const index = (p: Point) => Math.max(0, zoneAt(rooms, p.x, p.z));
  for (const w of d.dividers ?? []) {
    if (w.level !== l || !w.door) continue;
    const p = doorCenter(w),
      dx = Math.sign(w.b.z - w.a.z) * 0.09,
      dz = Math.sign(w.a.x - w.b.x) * 0.09;
    const i = zoneAt(rooms, p.x + dx, p.z + dz),
      j = zoneAt(rooms, p.x - dx, p.z - dz);
    if (i >= 0 && j >= 0 && i !== j) {
      doors.push([i, j]);
      thresholds.push({ p, yaw: Math.atan2(w.a.z - w.b.z, w.b.x - w.a.x) });
    }
  }
  const openings = apertures(d)
    .filter((a) => a.level === l)
    .map((a) => ({ a, room: index({ x: a.x + 0.12 * a.nx, z: a.z + 0.12 * a.nz }) }));
  return { rooms, index, doors, thresholds, openings };
}
export function zones(d: StudioDesign, l: number) {
  let plan = layouts.get(d);
  if (!plan) layouts.set(d, (plan = []));
  return (plan[l] ??= divide(d, l));
}
export function areas(s: StudioHouse, l: number) {
  const rows = s.rain?.areas?.[l];
  return rows?.length ? rows : [s.rain?.air?.[l] ?? freshAir()];
}
export function syncAreas(s: StudioHouse, next = s.design) {
  const r = s.rain!;
  if (!r.air) return;
  const rows = Array.from({ length: next.floors }, (_, l) => {
    const plan = zones(next, l);
    if (plan.rooms.length < 2) return [];
    const prev = l < s.design.floors ? zones(s.design, l) : undefined;
    return plan.rooms.map((zone) => ({
      ...(r.areas?.[l]?.[prev?.index(zone.center) ?? 0] ?? r.air?.[l] ?? freshAir()),
    }));
  });
  if (rows.some((a) => a.length)) r.areas = rows;
  else delete r.areas;
}
export function waterByRoom(s: StudioHouse, l: number) {
  const { rooms, index, openings } = zones(s.design, l),
    sums = rooms.map(() => 0);
  for (const { a, room } of openings) {
    const n = s.rain?.pools[a.key];
    if (!n) continue;
    const p = basin(s, a.key);
    sums[p ? index(p) : room] += n;
  }
  for (const [k, n] of Object.entries(s.rain?.film ?? {})) {
    if (k.startsWith(l + ':')) sums[index(readCell(s.design, k)!)] += n;
  }
  return sums;
}
