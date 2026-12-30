import { projectPoint, siteRegion, type RegionId } from '../world/WorldRegistry';
import type { Vector3 } from 'three';
import type { CompassLandmark } from '../sandbox/SandboxArena';

export function landmarkRegion(id: string, p: CompassLandmark['position'] & { regionId?: RegionId }): RegionId | undefined {
  switch (id) {
    case 'lake': return 'frostlake';
    case 'combat': return 'singularity';
    case 'tower': case 'golf': case 'sky': case 'slope': case 'ember': return 'highlands';
    case 'east': case 'passage': case 'lastRun': return 'whitecove';
    case 'garden': return 'maplevale';
    case 'quarry04': return 'quarry04';
    case 'relay': return p.x < 0 ? 'frostlake' : 'quarry04';
    case 'recovery': return 'outpost07';
    case 'window': return siteRegion(p);
    case 'homestead': return p.regionId ?? siteRegion(p);
  }
}

/** The HUD can project a quest or field pin without changing its interaction point. */
export function projectLandmark(mark: CompassLandmark, regionId: RegionId): CompassLandmark {
  const owner = landmarkRegion(mark.id, mark.position);
  if (!owner || owner === regionId) return mark;
  return { ...mark, position: projectPoint(mark.position, owner, regionId) };
}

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
