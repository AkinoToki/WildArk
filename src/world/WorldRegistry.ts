// World metres, +X east and +Z south. Elevation is the survey datum from
// MainStory_v2.wa, not a Y translation of the authored floors and ramps.
export type RegionId =
  | 'frostlake'
  | 'outpost07'
  | 'maplevale'
  | 'highlands'
  | 'quarry04'
  | 'singularity'
  | 'whitecove';

export interface RegionSpec {
  id: RegionId;
  code: string;
  nameZh: string;
  nameEn: string;
  anchor: [number, number, number];
  boundsRadius: number;
  elevationM: number;
  showcase: {
    durationSec: number;
    eyeSpline: [number, number, number][];
    lookAtSpline: [number, number, number][];
  };
  stationId: string;
}

type XZ = { x: number; z: number };
type XYZ = XZ & { y: number };

function sector(id: RegionId, code: string, nameZh: string, nameEn: string,
                x: number, z: number, elevationM: number, boundsRadius: number): RegionSpec {
  return {
    id, code: 'SECTOR ' + code, nameZh, nameEn, anchor: [x, 0, z], elevationM, boundsRadius,
    stationId: id,
    // M1 supplies the individual camera paths. No first-visit effects in M0.
    showcase: { durationSec: 4.2, eyeSpline: [], lookAtSpline: [] },
  };
}

export const REGIONS: readonly RegionSpec[] = [
  sector('frostlake', '01', '寒湖观测谷', 'FROSTLAKE BASIN', -420, -140, 18, 90),
  sector('outpost07', '02', '07 号前哨工业区', 'OUTPOST 07', -120, -260, 26, 75),
  sector('maplevale', '03', '枫蜜河谷农庄', 'MAPLEVALE FARMS', 180, -320, 14, 70),
  sector('highlands', '04', '风蚀裂谷与观测高地', 'RIFT HIGHLANDS', -380, 220, 68, 100),
  sector('quarry04', '05', '04 号深井巨构', 'DEEP QUARRY 04', 460, -140, -12, 120),
  sector('singularity', '06', '蓝晶奇点废墟', 'SINGULARITY RUINS', -60, 340, 54, 90),
  sector('whitecove', '07', '白汀湾旧城聚落', 'WHITECOVE TOWN', 380, 260, 42, 100),
];

// One R47 reference point per region. Old snapshots, physical interactions and
// procedural geometry keep these metre coordinates without rescaling.
const localCenters: Record<RegionId, [number, number]> = {
  frostlake: [-26, -2], outpost07: [52, 6], maplevale: [56, 20], highlands: [0, 0],
  quarry04: [52, -10], singularity: [-20, 24], whitecove: [120, 0],
};
const sectors = new Map(REGIONS.map(spec => {
  const [x, z] = localCenters[spec.id];
  const offset = Object.freeze({ x: spec.anchor[0] - x, z: spec.anchor[2] - z });
  return [spec.id, { spec, offset }] as const;
}));

export function getRegion(id: RegionId): RegionSpec {
  return sectors.get(id)!.spec;
}

export function offsetOf(id: RegionId): Readonly<XZ> {
  return sectors.get(id)!.offset;
}

function translate(p: XZ | XYZ, dx: number, dz: number): XZ | XYZ {
  const x = p.x + dx, z = p.z + dz;
  return 'y' in p ? { x, y: p.y, z } : { x, z };
}

export function toWorld(id: RegionId, point: XYZ): XYZ;
export function toWorld(id: RegionId, point: XZ): XZ;
export function toWorld(id: RegionId, point: XZ | XYZ) {
  const offset = offsetOf(id);
  return translate(point, offset.x, offset.z);
}

export function toLocal(id: RegionId, point: XYZ): XYZ;
export function toLocal(id: RegionId, point: XZ): XZ;
export function toLocal(id: RegionId, point: XZ | XYZ) {
  const offset = offsetOf(id);
  return translate(point, -offset.x, -offset.z);
}

function distanceSquared(p: XZ, region: RegionSpec) {
  return (p.x - region.anchor[0]) ** 2 + (p.z - region.anchor[2]) ** 2;
}

/** Wilderness still needs a simulation frame. Ties favour sector order. */
export function nearestRegion(p: XZ): RegionId {
  let closest = REGIONS[0], best = distanceSquared(p, closest);
  for (let i = 1; i < REGIONS.length; ++i) {
    const distance = distanceSquared(p, REGIONS[i]);
    if (distance < best) {
      best = distance;
      closest = REGIONS[i];
    }
  }
  return closest.id;
}

/** Unlike the simulation frame, a region's footprint ends at its radius. */
export function regionAt(p: XZ): RegionId | undefined {
  return REGIONS.find(region => distanceSquared(p, region) <= region.boundsRadius ** 2)?.id;
}

/** Express another region's local point in the player's current frame. */
export function projectPoint(point: XYZ, owner: RegionId, current?: RegionId): XYZ {
  if (!current || current === owner) return point;
  return toLocal(current, toWorld(owner, point));
}

/** R47 placements have no region column. Partition that single survey once,
 * independently of the player's current frame, so a hut never moves on reload.
 * Authored objectives have explicit owners (the two mine entrances overlap). */
export function siteRegion(p: XZ): RegionId {
  if (p.x >= 62 || (p.x >= 59 && p.z >= 26)) return 'whitecove';
  if (p.x >= 36) {
    if (p.z < -18) return 'quarry04';
    return p.z > 16 ? 'maplevale' : 'outpost07';
  }
  if (p.x < -12 && p.z > 19) return 'singularity';
  if (p.x < 0 || (p.x <= 3 && Math.abs(p.z - 5) <= 12)) return 'frostlake';
  return 'highlands';
}
