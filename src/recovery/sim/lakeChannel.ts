import plan from '../../../data/recovery/homestead.json';
import type { HomesteadState } from './homestead';
import type { Vec3Like } from './types';

// This shallow spill fan begins just beyond the original spring. The same
// ellipse controls the painted silt edge, placement feedback and irrigation.
export const silt = { x: -8.5, z: 20.5, rx: 3.12, rz: 2.65 } as const;
export const springRadius = 12;
export function onSilt(at: Vec3Like) {
  return Math.abs(at.y - plan.stations[0].y) <= 1.4 &&
    ((at.x - silt.x) / silt.rx) ** 2 + ((at.z - silt.z) / silt.rz) ** 2 <= 1;
}

export function channelFlowing(h?: HomesteadState) {
  return !!h?.stops[0].restored && h.channelCleared === true;
}

export function lakeIrrigates(h: HomesteadState, at: Vec3Like) {
  const source = plan.stations[0];
  if (!h.stops[0].restored || Math.abs(at.y - source.y) > 1.4) return false;
  return Math.hypot(at.x - source.x, at.z - source.z) <= springRadius ||
    (h.channelCleared === true && onSilt(at));
}
