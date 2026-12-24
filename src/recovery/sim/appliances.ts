import { atriums, deckDoors } from './upperPlan';
import { lineBox, wallParts, type Point } from './floorPlan';
import type { Furnishing, StudioDesign, StudioHouse } from './studio';
import { footprint, gapSquared, crossesFurniture } from './furniturePose';

// Preserve the lit lamps and embers in pre-switch snapshots. Old records are silent.
export const applianceOn = (f: Furnishing) => f.on ?? (f.kind === 'lamp' || f.kind === 'stove');

export function applianceAction(f: Furnishing): string {
  const on = applianceOn(f);
  switch (f.kind) {
    case 'lamp':
      return on ? '关闭阅读灯' : '点亮阅读灯';
    case 'stove':
      return on ? '熄灭暖炉' : '点亮暖炉';
    case 'radio':
      return on ? '停止唱片机' : '播放唱片机';
    default:
      return '';
  }
}

export function toggleAppliance(items: Furnishing[], target: Furnishing) {
  return items.map((f) => (f === target && applianceAction(f) ? { ...f, on: !applianceOn(f) } : f));
}

type Edge = [Point, Point];
export function walls(d: StudioDesign, level: number): Edge[] {
  const list = (d.dividers ?? []).filter((w) => w.level === level).flatMap(wallParts);
  const bounds = (level ? d.upperOutline : undefined) ?? d.outline;
  const doors = level ? deckDoors(d) : [];
  if (bounds)
    bounds.forEach((p, i) => {
      const end = bounds[(i + 1) % bounds.length];
      const door = doors.find((l) => l.edge === i);
      if (door) {
        const { x, z } = door.center,
          dx = Math.sign(end.x - p.x) * 0.75,
          dz = Math.sign(end.z - p.z) * 0.75;
        list.push([p, { x: x - dx, z: z - dz }], [{ x: x + dx, z: z + dz }, end]);
      } else list.push([p, end]);
    });
  const cut = d.kitPlan?.cut;
  if (cut) {
    const x = cut.x - (Math.sign(cut.x) * cut.width) / 2,
      z = cut.z - (Math.sign(cut.z) * cut.depth) / 2;
    list.push(
      [
        { x, z },
        { x: (Math.sign(cut.x) * d.width) / 2, z },
      ],
      [
        { x, z },
        { x, z: (Math.sign(cut.z) * d.depth) / 2 },
      ],
    );
  }
  return list;
}

export function blocked(edges: Edge[], from: Point, to: Point) {
  const dx = to.x - from.x,
    dz = to.z - from.z;
  for (const [a, b] of edges) {
    const ex = b.x - a.x,
      ez = b.z - a.z;
    const det = dx * ez - dz * ex;
    if (Math.abs(det) < 1e-8) continue;
    const ax = a.x - from.x,
      az = a.z - from.z;
    const t = (ax * ez - az * ex) / det,
      u = (ax * dz - az * dx) / det;
    if (t > 0 && t < 1 && u >= 0 && u <= 1) return true;
  }
  return false;
}

// Distance to the rotated footprint, not its centre. A hand cannot pass through
// another furnishing, a closed divider or the outside of a concave room.
type Room = Pick<StudioHouse, 'design' | 'items'>;
type Candidate = { item: Furnishing; gap: number; appliance: boolean };
function scan(home: Room, p: Point, level: number, results?: Candidate[]) {
  let nearest: Furnishing | undefined;
  let distance = 1.03;
  let edges: Edge[] | undefined;
  for (const f of home.items) {
    if (f.level !== level) continue;
    const appliance = !!applianceAction(f);
    if (!appliance && !(results && ['chair', 'bed', 'sofa', 'bench', 'cabinet', 'hutch', 'table', 'heater', 'sink', 'wc', 'shower'].includes(f.kind))) continue;
    const gap = Math.sqrt(gapSquared(footprint(f), p.x, p.z));
    if (gap >= distance || blocked((edges ??= walls(home.design, level)), p, f)) continue;
    if (level && atriums(home.design).some((v) => lineBox(p, f, v.x, v.z, v.w / 2 + 0.04, v.d / 2 + 0.04)))
      continue;
    if (
      home.items.some((other) => {
        if (other === f || other.level !== level || other.kind === 'rug') return false;
        return crossesFurniture(footprint(other), p, f);
      })
    )
      continue;
    if (results) results.push({ item: f, gap, appliance });
    else {
      distance = gap;
      nearest = f;
    }
  }
  return nearest;
}

export function nearbyAppliance(home: Room, p: Point, level: number) {
  return scan(home, p, level);
}

// Keep R13's nearest switch as the default F action. Let players select the
// remaining visible furniture, even when two footprints share a narrow aisle.
export function reachableFurniture(home: Room, p: Point, level: number) {
  const results: Candidate[] = [];
  scan(home, p, level, results);
  return results
    .sort((a, b) => Number(b.appliance) - Number(a.appliance) || a.gap - b.gap)
    .map((r) => r.item);
}
