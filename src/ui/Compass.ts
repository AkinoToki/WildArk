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

/** Keep the two shared-bearing rows, including the floating deck directly above Z-01. */
export function compassX(bearing: number, yaw: number, width: number) {
  const delta = ((bearing - yaw) % 360 + 540) % 360 - 180;
  if (Math.abs(delta) > 70 || width <= 88) return -1;
  return 50 + delta * (100 - 8800 / width) / 140;
}

export function compassLane(rows: number[][], x: number, width: number) {
  if (x < 0 || x > 100) return -1;
  const lane = rows.findIndex(row => row.every(other => Math.abs(other - x) * width >= 8600));
  if (lane >= 0) rows[lane].push(x);
  return lane;
}
