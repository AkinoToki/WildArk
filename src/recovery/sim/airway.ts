import { cruiseHeight } from './freight';
import type { Shipment, Waypoint } from './distributionTypes';
import type { Vec3Like } from './types';

export const chartBounds = { minX: -48, maxX: 192, minZ: -48, maxZ: 48 };
const meters = (a: Waypoint, b: Waypoint) => Math.hypot(b.x - a.x, b.z - a.z);
export function routeDistance(from: Vec3Like, to: Vec3Like, via: Waypoint[]) {
  let previous: Waypoint = from,
    length = 0;
  for (const p of via) {
    length += meters(previous, p);
    previous = p;
  }
  return Math.hypot(length + meters(previous, to), to.y - from.y);
}
// 4 s for handling, 10 m/s cruising. Lock in the relay bonus only at takeoff.
export function routeTicks(from: Vec3Like, to: Vec3Like, via: Waypoint[], relay: boolean) {
  return Math.ceil((40 + routeDistance(from, to, via)) / 5) * (relay ? 4 : 5);
}

function lerp(a: Vec3Like, b: Vec3Like, t: number) {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t };
}
function dock(at: Vec3Like & { clearance?: number }) {
  // Use the west side of the street station to clear the low viaduct.
  return { x: at.x === 110 && at.z === 24 ? 104 : at.x, y: at.y + (at.clearance ?? 5.3), z: at.z };
}

const lift = 0.15;
function handling(at: Vec3Like) {
  return dock(at).x === at.x ? 0 : 0.06;
}
export function flightProgress(from: Vec3Like, to: Vec3Like, f: Shipment) {
  const ratio = f.elapsed / f.duration;
  const phase = ratio < lift + handling(from) ? '起飞' : ratio > 1 - lift - handling(to) ? '进场' : '巡航';
  return { phase, ratio, remaining: f.duration - f.elapsed };
}

/** One shared trajectory for the chart, marker and courier. Equal distances
 * along the planned polyline take equal time, including unequal legs. */
export function routePosition(from: Vec3Like, to: Vec3Like, via: Waypoint[], progress: number): Vec3Like {
  const t = Math.min(1, Math.max(0, progress)),
    start = dock(from),
    end = dock(to);
  const left = handling(from), right = handling(to);
  if (t < left) return lerp({ ...start, x: from.x }, start, t / left);
  if (t > 1 - right) return lerp({ ...end, x: to.x }, end, (1 - t) / right);
  const pts = [start, ...via.map((p) => ({ ...p, y: 0 })), end];
  let high = 0,
    distance = 0;
  for (let i = 1; i < pts.length; i++) {
    high = Math.max(high, cruiseHeight(pts[i - 1], pts[i]));
    distance += meters(pts[i - 1], pts[i]);
  }
  // Short local hops don't need the full cruising altitude.
  if (high < 71) high = Math.min(high, Math.max(start.y, end.y) + 2 + distance * 0.42);
  const ease = (n: number) => n * n * (3 - 2 * n);
  if (t < left + lift) return lerp(start, { ...start, y: high }, ease((t - left) / lift));
  if (t > 1 - right - lift) return lerp(end, { ...end, y: high }, ease((1 - right - t) / lift));
  let d = (distance * (t - left - lift)) / (1 - left - right - 2 * lift);
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1],
      b = pts[i],
      leg = meters(a, b);
    if (leg && d <= leg) return { ...lerp(a, b, Math.max(0, d / leg)), y: high };
    d -= leg;
  }
  return { ...end, y: high };
}
