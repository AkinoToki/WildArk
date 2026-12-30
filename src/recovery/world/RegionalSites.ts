import type { Vec3Like } from '../sim/types';
import { offsetOf, projectPoint, siteRegion, type RegionId } from '../../world/WorldRegistry';
import { span, type Tile } from '../sim/architecture';
import type { HomesteadState } from '../sim/homestead';

/** Adjacent R47 bays form one building even where an old save straddles
 * two regions. Resolve a whole connected component by its first tile ID. */
export function tileRegions(tiles: readonly Tile[]) {
  const result = new Map<number, RegionId>();
  const ordered = [...tiles].sort((a,b) => a.id - b.id);
  for (const first of ordered) {
    if (result.has(first.id)) continue;
    const owner = siteRegion(first.at);
    const queue = [first];
    result.set(first.id, owner);
    for (const tile of queue) for (const next of ordered) {
      if (result.has(next.id)) continue;
      const dx = Math.abs(tile.at.x - next.at.x), dz = Math.abs(tile.at.z - next.at.z);
      if ((dx === 0 && dz === span) || (dz === 0 && dx === span)) {
        result.set(next.id, owner);
        queue.push(next);
      }
    }
  }
  return result;
}

/** View only. Keep stable piece indices and references to live local houses.
 * Never persist this view or pass it to the 100 ms simulation. */
export function localSites(h: HomesteadState, region?: RegionId): HomesteadState {
  if (!region) return h;
  const owners = tileRegions(h.tiles ?? []);
  return {
    ...h,
    pieces: h.pieces.map(p => p.at && siteRegion(p.at) !== region ? { ...p, at: null } : p),
    studios: h.studios?.filter(s => siteRegion(s.at) === region),
    tiles: h.tiles?.filter(t => owners.get(t.id) === region),
    succession: h.succession && {
      ...h.succession, sites: h.succession.sites.filter(s => siteRegion(s.at) === region),
    },
  };
}

/** UI proximity queries use each port's own frame. Routing costs, durations,
 * serialized orders and the integer simulation stay in the R47 survey. */
export function portFeet(h: HomesteadState, feet: Vec3Like, current?: RegionId) {
  const tiles = current ? tileRegions(h.tiles ?? []) : undefined;
  return (port: Port) => current ? projectPoint(feet,current,portOwner(port,tiles)) : feet;
}

type Port = {id:string; at:Vec3Like; kind?:string};
function portOwner(port: Port, tiles?: Map<number,RegionId>) {
  if (port.kind && port.kind !== 'store') return 'outpost07';
  const kit = port.id.startsWith('camp:') ? tiles?.get(Number(port.id.slice(5))-100) : undefined;
  return kit ?? siteRegion(port.at);
}

// The existing flight curves avoid Whitecove's bridge in town coordinates.
// Work on detached port snapshots and rebase only the shared aircraft root.
export function flightPort(port: Port, tiles: Map<number,RegionId>) {
  return { ...port.at, ...projectPoint(port.at, portOwner(port,tiles), 'whitecove') };
}
export function flightOrigin(root: {position:Vec3Like}, region: RegionId) {
  const a = offsetOf('whitecove'), b = offsetOf(region);
  root.position.x = a.x-b.x;
  root.position.z = a.z-b.z;
}
