import type { Vector3 } from 'three';
import type { CompassLandmark } from '../sandbox/SandboxArena';

/** Ground stations use walking distance on the map. SKY is a point you
 * must reach in 3D, so keep it centered when it is directly above/below. */
export function readLandmark(lm: CompassLandmark, feet: Vector3, yaw: number, collected: boolean) {
  const sky = lm.id === 'sky';
  if (sky && collected && !lm.refreshed) return null;
  const dx = lm.position.x - feet.x, dz = lm.position.z - feet.z;
  const dy = lm.position.y - feet.y;
  const flat = Math.hypot(dx, dz);
  const distance = sky ? Math.hypot(flat, dy) : flat;
  const vertical = sky && Math.abs(dy) > 2;
  const bearing = vertical && flat < 3 ? yaw : Math.atan2(dx, -dz) * 180 / Math.PI;
  const arrow = vertical ? (dy > 0 ? '↑' : '↓') : '';
  return { bearing, label: `${lm.complete ? '✓' : ''}${lm.shortCode}${lm.refreshed ? '+' : ''} ${arrow}${Math.round(distance)}m` };
}
