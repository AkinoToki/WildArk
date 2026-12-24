import { rectangle, type Point } from './floorPlan';
import { footprint, outerSize } from './furniturePose';
import { purposes, type Purpose } from './roomStyles';
import { furnishedError, type StudioDesign, type Furnishing } from './studio';

// Relative coordinates stay on the save's quarter-metre lattice. The first
// item is the grip of a new set. When lifting a set any member can be the grip.
const slots: Record<Purpose, number[][]> = {
  lounge: [
    [0, 0],
    [0, 1.5],
    [0, 1.5],
  ],
  sleep: [
    [0, 0],
    [1.25, -0.75],
  ],
  kitchen: [
    [0, 0],
    [1.5, 0],
  ],
  study: [
    [0, 0],
    [0, 1, 2],
    [1.25, 0],
  ],
  dining: [
    [0, 0],
    [0, -1.25],
    [0, 1.25, 2],
  ],
  store: [
    [0, 0],
    [1.75, 0],
  ],
};
export function freeSet(items: Furnishing[], level: number) {
  const used = new Set(items.filter((f) => f.level === level).map((f) => f.bundle));
  let n = 1;
  while (used.has(n)) n++;
  return n;
}
export function roomSet(key: Purpose, level: number, items: Furnishing[]): Furnishing[] {
  const bundle = freeSet(items, level);
  return purposes[key].kinds.map((kind, i) => {
    const [x, z, turn = 0] = slots[key][i];
    return { kind, x, z, turn, level, bundle };
  });
}
export const sameSet = (a: Furnishing, b: Furnishing) =>
  !!a.bundle && a.bundle === b.bundle && a.level === b.level;
export function grouping(items: Furnishing[], indices: number[], remove = false) {
  const level = items[indices[0]]?.level;
  if (
    level === undefined ||
    indices.some((i) => items[i]?.level !== level) ||
    (!remove && new Set(indices).size < 2)
  )
    return items;
  const bundle = freeSet(items, level);
  return items.map((f, i) => {
    if (!indices.includes(i)) return f;
    const next = { ...f };
    if (remove) delete next.bundle;
    else next.bundle = bundle;
    return next;
  });
}
export function moveSet(source: Furnishing[], grip: Furnishing) {
  const first = source[0];
  const turn = (grip.turn - first.turn + 4) % 4;
  const c = [1, 0, -1, 0][turn],
    s = [0, 1, 0, -1][turn];
  return source.map((f, i) => {
    const x = f.x - first.x,
      z = f.z - first.z;
    return i
      ? { ...f, x: grip.x + c * x + s * z, z: grip.z - s * x + c * z, turn: (f.turn + turn) % 4 }
      : grip;
  });
}
export function setIssue(d: StudioDesign, rest: Furnishing[], group: Furnishing[]) {
  const checked = rest.slice();
  for (const f of group) {
    const error = furnishedError(d, checked, f);
    if (error) return error;
    checked.push(f);
  }
  return '';
}

// Evaluate an adjacent grid cell in each direction. Rank alignment and clear
// edges rather than forcing a snap through another item or a doorway.
export function snapSet(
  d: StudioDesign,
  rest: Furnishing[],
  source: Furnishing[],
  grip: Furnishing,
  p: Point,
) {
  const x = Math.round(p.x * 4) / 4,
    z = Math.round(p.z * 4) / 4;
  const poly = (grip.level ? d.upperOutline : undefined) ?? d.outline ?? rectangle(d);
  const walls = poly.map((a, i) => ({ a, b: poly[(i + 1) % poly.length] }));
  walls.push(...(d.dividers ?? []).filter((v) => v.level === grip.level));
  const props = rest
    .filter((v) => v.level === grip.level && v.kind !== 'rug')
    .map((f) => ({ ...f, ...outerSize(footprint(f)) }));
  let best = { x, z, hint: '' },
    cost = Math.hypot(x - p.x, z - p.z);
  for (const dx of [0, -0.25, 0.25])
    for (const dz of [0, -0.25, 0.25]) {
      const pos = { x: x + dx, z: z + dz };
      const distance = Math.hypot(pos.x - p.x, pos.z - p.z);
      if (distance > 0.36) continue;
      const moved = moveSet(source, { ...grip, ...pos });
      let bonus = 0,
        hint = '';
      const rank = (value: number, name: string) => {
        if (value > bonus) {
          bonus = value;
          hint = name;
        }
      };
      for (const item of moved) {
        const f = footprint(item);
        for (const { a, b } of walls) {
          const l = Math.hypot(b.x - a.x, b.z - a.z);
          if (!l) continue;
          const u = (b.x - a.x) / l,
            v = (b.z - a.z) / l;
          const along = (f.x - a.x) * u + (f.z - a.z) * v;
          if (along < 0 || along > l) continue;
          const gap =
            Math.abs((f.x - a.x) * v - (f.z - a.z) * u) -
            Math.abs(v * f.c + u * f.s) * f.hx -
            Math.abs(v * f.s - u * f.c) * f.hz;
          if (gap >= -1e-7 && gap < 0.35) rank(0.32 - gap * 0.68, '贴墙');
        }
        const size = outerSize(f);
        for (const other of props) {
          const x = Math.abs(other.x - item.x),
            z = Math.abs(other.z - item.z);
          const gx = x - (size.w + other.w) / 2,
            gz = z - (size.d + other.d) / 2;
          if (Math.max(gx, gz) > 0.85) continue;
          const contact = Math.max(gx, gz);
          const aligned = Math.min(x, z) < 0.001;
          if (contact >= 0 && contact < 0.25)
            rank(0.23 - contact * 0.5 + (aligned ? 0.13 : 0), aligned ? '靠齐' : '贴边');
          else if (aligned) rank(0.22, '中线');
        }
      }
      if (bonus && distance - bonus < cost && !setIssue(d, rest, moved)) {
        best = { ...pos, hint };
        cost = distance - bonus;
      }
    }
  return best;
}

// Prioritise a back against a wall, then distance to the room centre. This
// prevents the first flood-fill budget being spent entirely in the doorway.
export function setCandidates(d: StudioDesign, grip: Furnishing, center: Point) {
  const poses: { pose: Furnishing; score: number }[] = [];
  const poly = (grip.level ? d.upperOutline : undefined) ?? d.outline ?? rectangle(d);
  const walls = poly.map((a, i) => ({ a, b: poly[(i + 1) % poly.length] }));
  walls.push(...(d.dividers ?? []).filter((v) => v.level === grip.level));
  for (let turn = 0; turn < 4; turn++) {
    const { s, c, hz } = footprint({ ...grip, turn });
    for (let x = -d.width / 2; x <= d.width / 2; x += 0.25)
      for (let z = -d.depth / 2; z <= d.depth / 2; z += 0.25) {
        const flush = walls.some(({ a, b }) => {
          const delta = (x - a.x) * s + (z - a.z) * c - hz;
          return (
            delta >= 0.08 &&
            delta <= 0.33 &&
            (b.x - a.x) * s + (b.z - a.z) * c === 0 &&
            ((x - a.x) * c - (z - a.z) * s) * ((x - b.x) * c - (z - b.z) * s) <= 0
          );
        });
        poses.push({
          pose: { ...grip, turn, x, z },
          score: (x - center.x) ** 2 + (z - center.z) ** 2 - (flush ? 3 : 0),
        });
      }
  }
  return poses.sort((a, b) => a.score - b.score).map((v) => v.pose);
}
