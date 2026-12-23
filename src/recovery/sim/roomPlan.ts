import type { Side, Tile } from './architecture';
import type { StudioDesign } from './studio';
import { span } from './stairLayout';

type Point = { x: number; z: number };
export type RoomBay = Point & { side: number; kind: Side };
export interface KitPlan {
  // Local coordinates centred on the envelope, front door facing +Z.
  cut: Point & { width: number; depth: number };
  bays: RoomBay[];
  entry: Point;
}

const axes = [[0, 1], [1, 0], [0, -1], [-1, 0]];

/** Construct an L only if the entire missing area is one rectangle in a corner.
 * U, T, zigzag and ring layouts cannot be represented by this contour. */
export function elbowPlan(
  cells: Tile[],
  edges: { tile: Tile; turn: number; kind: Side }[],
  origin: Point,
  turn: number,
  width: number,
  depth: number,
): KitPlan | undefined {
  const [sin, cos] = axes[turn];
  const local = (tile: Tile) => {
    const x = tile.at.x - origin.x, z = tile.at.z - origin.z;
    return { x: cos * x - sin * z, z: sin * x + cos * z };
  };
  const occupied = new Set(cells.map((tile) => {
    const { x, z } = local(tile);
    return x + ',' + z;
  }));
  let left = width, right = -width, back = depth, front = -depth;
  for (let x = (span - width) / 2; x < width / 2; x += span) {
    for (let z = (span - depth) / 2; z < depth / 2; z += span) {
      if (occupied.has(x + ',' + z)) continue;
      left = Math.min(left, x - span / 2);
      right = Math.max(right, x + span / 2);
      back = Math.min(back, z - span / 2);
      front = Math.max(front, z + span / 2);
    }
  }
  if ((left !== -width / 2 && right !== width / 2) ||
      (back !== -depth / 2 && front !== depth / 2) ||
      (right - left) * (front - back) !== width * depth - cells.length * span * span)
    return;

  // Rely on tile identity, not the flood-fill iteration order, for a stable doorway.
  const bays = edges.sort((a, b) => a.tile.id - b.tile.id || a.turn - b.turn).map((edge) => {
    const { x, z } = local(edge.tile);
    const side = (edge.turn + 4 - turn) % 4;
    const [dx, dz] = axes[side];
    return { side, kind: edge.kind, x: x + dx * span / 2, z: z + dz * span / 2 };
  });
  const entry = bays.find((bay) => bay.kind === 'door');
  if (!entry || entry.side !== 0) return;
  return {
    cut: { x: (left + right) / 2, z: (back + front) / 2, width: right - left, depth: front - back },
    bays,
    entry: { x: entry.x, z: entry.z },
  };
}

export const roomDoor = (d: StudioDesign): Point => d.kitPlan?.entry ?? { x: 0, z: d.depth / 2 };

/** Containment of the whole body or rotated furnishing, including the inside elbow. */
export function roomContains(d: StudioDesign, x: number, z: number, hx = 0, hz = hx): boolean {
  if (Math.abs(x) + hx > d.width / 2 || Math.abs(z) + hz > d.depth / 2) return false;
  const cut = d.kitPlan?.cut;
  return !cut || Math.abs(x - cut.x) >= hx + cut.width / 2 || Math.abs(z - cut.z) >= hz + cut.depth / 2;
}

export function blocksDoor(d: StudioDesign, x: number, z: number, hx: number, hz: number) {
  if (!d.kitPlan) return Math.abs(x) < hx + .75 && z + hz > d.depth / 2 - 1.5;
  return d.kitPlan.bays.some((bay) => {
    if (bay.kind !== 'door') return false;
    const [dx, dz] = axes[bay.side];
    return Math.abs(x - bay.x + dx * .75) < hx + .75 && Math.abs(z - bay.z + dz * .75) < hz + .75;
  });
}
