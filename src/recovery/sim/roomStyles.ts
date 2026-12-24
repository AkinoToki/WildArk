import { voidLoop, atriums } from './upperPlan';
import { rectangle, type Point } from './floorPlan';
import type { StudioDesign, Furnishing, FurnitureKind } from './studio';

export const purposes = {
  lounge: { name: '客厅', color: '#8cd3c8', kinds: ['sofa', 'table', 'rug'] },
  sleep: { name: '卧室', color: '#b3b5ef', kinds: ['bed', 'lamp'] },
  kitchen: { name: '厨房', color: '#f4a67a', kinds: ['stove', 'cabinet'] },
  study: { name: '书房', color: '#9acde6', kinds: ['desk', 'chair', 'lamp'] },
  dining: { name: '餐厅', color: '#e7ce91', kinds: ['table', 'chair', 'chair'] },
  store: { name: '储藏室', color: '#afcf94', kinds: ['cabinet', 'shelf'] },
} satisfies Record<string, { name: string; color: string; kinds: FurnitureKind[] }>;
export type Purpose = keyof typeof purposes;
export const uses = Object.keys(purposes) as Purpose[];
export interface RoomStyle {
  purpose?: Purpose;
  level: number;
  room: number;
  floorStyle?: number;
  wallStyle?: number;
}
interface Cell {
  z0: number;
  z1: number;
  left: number;
  right: number;
  endLeft: number;
  endRight: number;
  group: number;
}
export interface Zone {
  cells: Cell[];
  area: number;
  center: Point;
}
const xAt = (a: Point, b: Point, z: number) => a.x + ((b.x - a.x) * (z - a.z)) / (b.z - a.z);
const area = (c: Cell) => (c.right - c.left + c.endRight - c.endLeft) * (c.z1 - c.z0) * 0.5;
const midpoint = (c: Cell) => ({ x: (c.left + c.right + c.endLeft + c.endRight) / 4, z: (c.z0 + c.z1) / 2 });

// Decompose the plan at every vertex height. Doorways are boundaries for
// decoration, while partitions with a free end still belong to the same room.
// Adjacent trapezoids join only across a positive length of unoccupied edge.
export function roomsOn(d: StudioDesign, level: number): Zone[] {
  const poly = (level ? d.upperOutline : undefined) ?? d.outline ?? rectangle(d);
  const edges = poly.map((a, i) => ({ a, b: poly[(i + 1) % poly.length], outer: true }));
  if (level)
    for (const v of atriums(d)) {
      const loop = voidLoop(v);
      loop.forEach((a, i) => edges.push({ a, b: loop[(i + 1) % 4], outer: true }));
    }
  for (const wall of d.dividers ?? []) if (wall.level === level) edges.push({ ...wall, outer: false });
  const zs = [...new Set(edges.flatMap(({ a, b }) => [a.z, b.z]))].sort((a, b) => a - b);
  const cells: Cell[] = [];
  const parent: number[] = [];
  const root = (i: number): number => (parent[i] === i ? i : (parent[i] = root(parent[i])));
  let prev: Cell[] = [];
  for (let j = 1; j < zs.length; j++) {
    const z0 = zs[j - 1],
      z1 = zs[j],
      z = (z0 + z1) / 2;
    const spans = edges
      .filter(({ a, b }) => a.z > z !== b.z > z)
      .map(({ a, b, outer }) => ({ x: xAt(a, b, z), start: xAt(a, b, z0), end: xAt(a, b, z1), outer }))
      .sort((a, b) => a.x - b.x);
    const blocked = edges
      .filter(({ a, b }) => a.z === z0 && b.z === z0)
      .map(({ a, b }) => [Math.min(a.x, b.x), Math.max(a.x, b.x)])
      .sort((a, b) => a[0] - b[0]);
    const row: Cell[] = [];
    let inside = false;
    for (let i = 1; i < spans.length; i++) {
      const l = spans[i - 1],
        r = spans[i];
      if (l.outer) inside = !inside;
      if (!inside) continue;
      const cell = {
        z0,
        z1,
        left: l.start,
        right: r.start,
        endLeft: l.end,
        endRight: r.end,
        group: cells.length,
      };
      cells.push(cell);
      parent.push(cell.group);
      row.push(cell);
      for (const other of prev) {
        let left = Math.max(other.endLeft, cell.left);
        const right = Math.min(other.endRight, cell.right);
        for (const [a, b] of blocked) {
          if (a > left + 1e-8) break;
          left = Math.max(left, b);
        }
        if (right - left > 1e-8) parent[root(cell.group)] = root(other.group);
      }
    }
    prev = row;
  }
  const zones = new Map<number, Zone>();
  for (const c of cells) {
    const id = root(c.group);
    const zone = zones.get(id) ?? { cells: [], area: 0, center: midpoint(c) };
    zone.cells.push(c);
    zone.area += area(c);
    zones.set(id, zone);
  }
  for (const zone of zones.values()) {
    zone.center = midpoint(zone.cells.reduce((a, b) => (area(a) > area(b) ? a : b)));
  }
  // Front-to-back ordering gives the entrance side priority in the picker.
  return [...zones.values()].sort((a, b) => b.center.z - a.center.z || a.center.x - b.center.x);
}

export function zoneAt(zones: Zone[], x: number, z: number) {
  return zones.findIndex((zone) =>
    zone.cells.some((c) => {
      if (z < c.z0 - 1e-7 || z > c.z1 + 1e-7) return false;
      const t = (z - c.z0) / (c.z1 - c.z0);
      return (
        x >= c.left + (c.endLeft - c.left) * t - 1e-7 && x <= c.right + (c.endRight - c.right) * t + 1e-7
      );
    }),
  );
}
export function validRoomStyles(d: StudioDesign) {
  const list = d.roomStyles;
  if (list === undefined) return true;
  if (!Array.isArray(list) || list.length > 18) return false;
  const counts = Array.from({ length: d.floors }, (_, i) => roomsOn(d, i).length);
  const used = new Set<number>();
  const valid = (x: number | undefined) => x === undefined || (Number.isInteger(x) && x >= 0 && x <= 3);
  for (const s of list) {
    if (
      !s ||
      !Number.isInteger(s.level) ||
      s.level < 0 ||
      s.level >= d.floors ||
      !Number.isInteger(s.room) ||
      s.room < 0 ||
      s.room >= counts[s.level] ||
      (s.purpose !== undefined && !uses.includes(s.purpose)) ||
      (s.wallStyle === undefined && s.floorStyle === undefined && !s.purpose) ||
      !valid(s.wallStyle) ||
      !valid(s.floorStyle)
    )
      return false;
    const id = s.room * 2 + s.level;
    if (used.has(id)) return false;
    used.add(id);
  }
  return true;
}
type Paint = 'wallStyle' | 'floorStyle';
export function paintRoom(
  d: StudioDesign,
  level: number,
  room: number,
  key: Paint,
  value: number,
): StudioDesign {
  const result = { ...d };
  const list = (d.roomStyles ?? []).map((s) => ({ ...s }));
  if (room < 0) {
    result[key] = value;
    for (const s of list) delete s[key];
  } else {
    let style = list.find((s) => s.level === level && s.room === room);
    if (!style) list.push((style = { level, room }));
    style[key] = value;
  }
  result.roomStyles = list.filter(
    (s) => s.floorStyle !== undefined || s.wallStyle !== undefined || s.purpose,
  );
  if (!result.roomStyles.length) delete result.roomStyles;
  return result;
}
// A split inherits its previous finish. A merge uses the room under the
// largest remaining cell, so a change on the other floor cannot swap colours.
export function remapStyles(before: StudioDesign, after: StudioDesign) {
  if (!before.roomStyles?.length) return after;
  const next = { ...after };
  delete next.roomStyles;
  // Preserve authoring order across a no-op plan edit and door-only revisions.
  const sources = Array.from({ length: Math.min(before.floors, after.floors) }, (_, level) => {
    const prev = roomsOn(before, level);
    return roomsOn(after, level).map(({ center }) => zoneAt(prev, center.x, center.z));
  });
  const list = before.roomStyles.flatMap((style) =>
    (sources[style.level] ?? []).flatMap((source, room) =>
      source === style.room ? [{ ...style, room }] : [],
    ),
  );
  if (list.length) next.roomStyles = list;
  return next;
}

export function assignPurpose(d: StudioDesign, level: number, room: number, purpose?: Purpose) {
  const result = { ...d };
  const styles = (d.roomStyles ?? []).map((s) => ({ ...s }));
  let style = styles.find((s) => s.level === level && s.room === room);
  if (!style) styles.push((style = { level, room }));
  if (purpose) style.purpose = purpose;
  else delete style.purpose;
  result.roomStyles = styles.filter(
    (s) => s.purpose || s.wallStyle !== undefined || s.floorStyle !== undefined,
  );
  if (!result.roomStyles.length) delete result.roomStyles;
  return result;
}

export function missingPieces(items: Furnishing[], zones: Zone[], style: RoomStyle) {
  const present = items
    .filter((f) => f.level === style.level && zoneAt(zones, f.x, f.z) === style.room)
    .map((f) => f.kind === 'bench' ? (style.purpose === 'lounge' ? 'sofa' : 'chair') : f.kind === 'console' ? 'desk' : f.kind === 'hutch' ? 'cabinet' : f.kind);
  if (!style.purpose) return [];
  return purposes[style.purpose].kinds.filter((k) => {
    const i = present.indexOf(k);
    if (i < 0) return true;
    present.splice(i, 1);
    return false;
  });
}

// Built-home designs are replaced on every edit. Cache subdivision only for the live HUD.
const visited = new WeakMap<StudioDesign, Zone[][]>();
export function roomNameAt(d: StudioDesign, level: number, p: Point) {
  if (!d.roomStyles?.some((s) => s.level === level && s.purpose)) return '';
  let zones = visited.get(d);
  if (!zones) visited.set(d, (zones = []));
  const i = zoneAt((zones[level] ??= roomsOn(d, level)), p.x, p.z);
  const key = d.roomStyles.find((s) => s.level === level && s.room === i)?.purpose;
  return key ? purposes[key].name : '';
}
