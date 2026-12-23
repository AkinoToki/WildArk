import { elbowPlan } from './roomPlan';
import { builtTiles, neighbor, span, stairRise, tileLimit, type Tile, type Side } from './architecture';
import type { HomesteadState } from './homestead';
import { arrange, preset, validLayout, type Furnishing, type StudioHouse } from './studio';

export interface KitLayout {
  id: number;
  footprint: string;
  items: Furnishing[];
}

type Room = Omit<StudioHouse, 'items'> & { footprint: string };
const key = ({ x, z }: { x: number; z: number }) => x + ',' + z;
const scale = (cells: number, limit: number) => Math.min(limit, Math.max(4, Math.round(cells * span)));

/** The kit's camp ports keep their original rules. This stricter room check is
 * only for furnishing, and treats a shared wall/door as a partition on both sides. */
function rooms(h: HomesteadState) {
  const tiles = builtTiles(h);
  const grid = new Map(tiles.map((t) => [key(t.at), t]));
  const out: Room[] = [];
  for (const level of [0, 1]) {
    const floor = (t: Tile) => (level ? t.upper : t);
    const visited = new Set<Tile>();
    for (const first of tiles) {
      if (visited.has(first) || !floor(first)?.roof) continue;
      const group = new Set([first]);
      const edges: { tile: Tile; turn: number; kind: Side }[] = [];
      const separated = new Set<Tile>();
      let closed = true,
        windows = 0;
      for (const tile of group) {
        visited.add(tile);
        for (let turn = 0; turn < 4; turn++) {
          const adjacent = grid.get(key(neighbor(tile, turn)));
          const other = adjacent && Math.abs(adjacent.at.y - tile.at.y) <= 0.12 ? adjacent : undefined;
          const boundary = floor(tile)!.sides[turn] ?? (other && floor(other)?.sides[(turn + 2) % 4]);
          if (boundary) {
            if (other) separated.add(other);
            edges.push({ tile, turn, kind: boundary });
            if (boundary === 'window') windows++;
          } else if (other && floor(other)?.roof) group.add(other);
          else closed = false;
        }
      }
      // An internal partial divider would be lost in an exterior contour.
      const doors = edges.filter((edge) => edge.kind === 'door');
      if (!closed || !doors.length || [...separated].some((t) => group.has(t))) continue;
      const cells = [...group].sort((a, b) => a.id - b.id);
      const xs = cells.map((t) => t.at.x),
        zs = cells.map((t) => t.at.z);
      const left = Math.min(...xs),
        right = Math.max(...xs),
        back = Math.min(...zs),
        front = Math.max(...zs);
      const cols = 1 + (right - left) / span,
        rows = 1 + (front - back) / span;
      const origin = { x: (left + right) / 2, z: (back + front) / 2 };
      const { turn } = doors.sort((a, b) => a.tile.id - b.tile.id || a.turn - b.turn)[0];
      const id = 1000 + 100 * level + cells[0].id;
      const design = preset('cabin', id);
      const wide = turn % 2 ? rows : cols, deep = turn % 2 ? cols : rows;
      // Preserve the exact frame used in R9 saves. L rooms have no legacy
      // coordinates, so retain full tile spans including the recessed walls.
      if (cols * rows === cells.length) {
        design.width = scale(wide, 10);
        design.depth = scale(deep, 8);
      } else {
        design.width = wide * span;
        design.depth = deep * span;
        design.kitPlan = elbowPlan(cells, edges, origin, turn, design.width, design.depth);
        if (!design.kitPlan) continue;
      }
      design.windows = Math.max(1, Math.min(3, windows));
      design.roof = floor(cells[0])!.roof === 'terrace' ? 'flat' : 'gable';
      out.push({
        id,
        design,
        at: {
          ...origin,
          y: cells[0].at.y + (level ? stairRise : 0.16),
          turn,
        },
        // Numeric tile IDs are recycled. Also bind the saved layout to its
        // actual footprint so splitting and joining rooms cannot reuse an old plan.
        footprint: JSON.stringify([
          turn, ...cells.map((t) => [t.id, t.at.x, t.at.y, t.at.z]),
          ...(design.kitPlan ? doors.map((edge) => [edge.tile.id, edge.turn]) : []),
        ]),
      });
    }
  }
  return out;
}
const copy = (items: Furnishing[]) => items.map((item) => ({ ...item }));

export function kitRooms(h: HomesteadState): StudioHouse[] {
  return rooms(h).map(({ id, design, at, footprint }) => {
    const saved = h.kitLayouts?.find((l) => l.id === id && l.footprint === footprint);
    return { id, design, at, items: saved ? copy(saved.items) : arrange(design) };
  });
}

export function furnishKitRoom(h: HomesteadState, id: number, items: Furnishing[]): boolean {
  const room = rooms(h).find((r) => r.id === id);
  if (!room || !validLayout(room.design, items)) return false;
  const layouts = (h.kitLayouts ??= []);
  const layout = { id, footprint: room.footprint, items: copy(items) };
  const index = layouts.findIndex((l) => l.id === id);
  if (index < 0) layouts.push(layout);
  else layouts[index] = layout;
  return true;
}

export function pruneKitRooms(h: HomesteadState) {
  if (!h.kitLayouts) return;
  const live = rooms(h);
  h.kitLayouts = h.kitLayouts.filter((l) => live.some((r) => r.id === l.id && r.footprint === l.footprint));
  if (!h.kitLayouts.length) delete h.kitLayouts;
}

/** Validate after architecture, so grid geometry is already trusted. */
export function validateKitRooms(h: HomesteadState) {
  if (h.kitLayouts === undefined) return true;
  if (!Array.isArray(h.kitLayouts) || h.kitLayouts.length > 2 * tileLimit) return false;
  const live = new Map(rooms(h).map((r) => [r.id, r]));
  for (const layout of h.kitLayouts) {
    const room = live.get(layout?.id);
    if (!room || room.footprint !== layout.footprint || !validLayout(room.design, layout.items)) return false;
    live.delete(room.id);
  }
  return true;
}
