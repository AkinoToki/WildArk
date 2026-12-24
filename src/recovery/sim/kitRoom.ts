import { craftShortage } from './crafts';
import { filterAccessible, routeError } from './roomRoutes';
import { assembledPlan } from './roomPlan';
import { builtTiles, neighbor, span, stairRise, tileLimit, type Tile, type Side } from './architecture';
import type { HomesteadState } from './homestead';
import { arrange, furnishedError, preset, validLayout, type StudioDesign, type Furnishing, type StudioHouse } from './studio';

export interface KitLayout {
  id: number;
  footprint: string;
  items: Furnishing[];
}

type Room = Omit<StudioHouse, 'items'> & {
  footprint: string;
  legacy?: { design: StudioDesign; footprint: string };
};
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
      design.width = wide * span;
      design.depth = deep * span;
      const plan = assembledPlan(cells, edges, origin, turn, design.width, design.depth);
      if (!plan) continue;
      if (level) delete plan.arrivals;
      design.kitPlan = plan;
      design.windows = Math.max(1, Math.min(3, windows));
      design.roof = floor(cells[0])!.roof === 'terrace' ? 'flat' : 'gable';
      const base = [turn, ...cells.map((t) => [t.id, t.at.x, t.at.y, t.at.z])];
      // R9–R11 rectangular interiors used a clamped scale and a centred, virtual entrance.
      // Their footprint omitted the door list. Keep that exact frame for old save validation.
      const legacy = !plan.cut ? {
        design: { ...design, kitPlan: undefined, width: scale(wide, 10), depth: scale(deep, 8) },
        footprint: JSON.stringify(base),
      } : undefined;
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
        footprint: JSON.stringify([...base, ...doors.map((edge) => [edge.tile.id, edge.turn])]),
        legacy,
      });
    }
  }
  return out;
}
const copy = (items: Furnishing[]) => items.map((item) => ({ ...item }));

/** Preserve the old relative position, then resolve conflicts with real walls,
 * door clearances and the camp arrival. Never mutate a snapshot during inspection. */
function fitRectangle(from: StudioDesign, to: StudioDesign, items: Furnishing[]) {
  const placed: Furnishing[] = [], displaced: Furnishing[] = [];
  const snap = (n: number) => Math.round(n * 4) / 4 || 0;
  for (const f of items) {
    const next = { ...f, x: snap(f.x * to.width / from.width), z: snap(f.z * to.depth / from.depth) };
    (furnishedError(to, placed, next) ? displaced : placed).push(next);
  }
  // Leave every unobstructed piece in place before finding the closest fit for
  // the others. A piece with no room stays available in the reusable catalogue.
  for (const item of displaced) {
    let best: Furnishing | undefined, score = Infinity;
    for (const turn of [item.turn, (item.turn + 1) % 4]) {
      for (let x = -to.width / 2; x <= to.width / 2; x += .25) {
        for (let z = -to.depth / 2; z <= to.depth / 2; z += .25) {
          const distance = (x - item.x) ** 2 + (z - item.z) ** 2 + (turn === item.turn ? 0 : .25);
          if (distance >= score) continue;
          const candidate = { ...item, x, z, turn };
          if (!furnishedError(to, placed, candidate)) {
            best = candidate;
            score = distance;
          }
        }
      }
    }
    if (best) placed.push(best);
  }
  return placed;
}

// A single bay doubles as a travel hub. Use corners instead of the centre
// of each wall, keeping sightlines from the landing to every window and door.
function defaultItems(design: StudioDesign): Furnishing[] {
  if (design.width !== span || design.depth !== span) return arrange(design);
  const out: Furnishing[] = [];
  for (const f of [
    {kind: 'chair', x: -1.25, z: -1.25, level: 0, turn: 0},
    {kind: 'lamp', x: 1.25, z: -1.25, level: 0, turn: 0},
    {kind: 'plant', x: -1.25, z: 1.25, level: 0, turn: 1},
    {kind: 'rug', x: 0, z: 0, level: 0, turn: 0},
  ] as const) if (!furnishedError(design, out, f)) out.push(f);
  return out;
}

function readRooms(h: HomesteadState, live: boolean): StudioHouse[] {
  return rooms(h).map(({ id, design, at, footprint, legacy }) => {
    const saved = h.kitLayouts?.find((l) => l.id === id &&
      (l.footprint === footprint || l.footprint === legacy?.footprint));
    if (!live && legacy && saved?.footprint !== footprint) design = legacy.design;
    let items = saved ? copy(saved.items) : defaultItems(design);
    if (live && saved && legacy && saved.footprint === legacy.footprint)
      items = fitRectangle(legacy.design, design, saved.items);
    if (live && saved?.footprint !== footprint) items = filterAccessible(design, items);
    return { id, design, at, items };
  });
}

/** Historical scaled plans (R9–R11) and old editor imports. */
export const kitRooms = (h: HomesteadState) => readRooms(h, false);
/** World, editor and furniture all use the same full-size grid. */
export const liveKitRooms = (h: HomesteadState) => readRooms(h, true);

function writeRoom(h: HomesteadState, id: number, items: Furnishing[], live: boolean): boolean {
  const room = rooms(h).find((r) => r.id === id);
  if (!room) return false;
  const frame = !live && room.legacy ? room.legacy : room;
  if (!validLayout(frame.design, items) || craftShortage(h, items, id)) return false;
  if (live && routeError(frame.design, items, 0)) return false;
  const layouts = (h.kitLayouts ??= []);
  const layout = { id, footprint: frame.footprint, items: copy(items) };
  const index = layouts.findIndex((l) => l.id === id);
  if (index < 0) layouts.push(layout);
  else layouts[index] = layout;
  return true;
}
export const furnishKitRoom = (h: HomesteadState, id: number, items: Furnishing[]) =>
  writeRoom(h, id, items, false);
export const furnishLiveKitRoom = (h: HomesteadState, id: number, items: Furnishing[]) =>
  writeRoom(h, id, items, true);

function savedFrame(r: Room, footprint: string) {
  if (r.footprint === footprint) return r.design;
  if (r.legacy && r.legacy.footprint === footprint) return r.legacy.design;
}

export function pruneKitRooms(h: HomesteadState) {
  if (!h.kitLayouts) return;
  const live = rooms(h);
  h.kitLayouts = h.kitLayouts.filter((l) => live.some((r) => r.id === l.id && savedFrame(r, l.footprint)));
  if (!h.kitLayouts.length) delete h.kitLayouts;
}

/** Validate after architecture, so grid geometry is already trusted. */
export function validateKitRooms(h: HomesteadState) {
  if (h.kitLayouts === undefined) return true;
  if (!Array.isArray(h.kitLayouts) || h.kitLayouts.length > 2 * tileLimit) return false;
  const live = new Map(rooms(h).map((r) => [r.id, r]));
  for (const layout of h.kitLayouts) {
    const room = live.get(layout?.id);
    const design = room && savedFrame(room, layout.footprint);
    if (!design || !validLayout(design, layout.items)) return false;
    live.delete(layout.id);
  }
  return true;
}
