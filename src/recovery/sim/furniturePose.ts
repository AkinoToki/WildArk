import { atriums, deckDoors, type Opening } from './upperPlan';
import { fitsOutline, lineBox, wallParts, type Point } from './floorPlan';
import { furniture, type Furnishing, type StudioDesign } from './studio';

type Orientation = { turn: number; angle?: number };
// Old saves keep the quarter turn. Only the remainder needs an extra field.
export const furnitureDegrees = (f: Orientation) => 90 * f.turn + (f.angle ?? 0);
export const furnitureYaw = (f: Orientation) => (Math.PI / 180) * furnitureDegrees(f);
export function setFurnitureDegrees(f: Orientation, value: number) {
  if (!Number.isFinite(value)) return;
  const degrees = ((Math.round(value) % 360) + 360) % 360;
  f.turn = Math.floor(degrees / 90);
  if (degrees % 90) f.angle = degrees % 90;
  else delete f.angle;
}

// The axes of a local rectangle are (c,-s) and (s,c) in Three's XZ plane.
// Build once per item for a whole flood fill. Cardinal rotations stay exact.
export function footprint(f: Furnishing & Orientation) {
  const size = furniture[f.kind];
  const yaw = furnitureYaw(f);
  const c = f.angle ? Math.cos(yaw) : [1, 0, -1, 0][f.turn];
  const s = f.angle ? Math.sin(yaw) : [0, 1, 0, -1][f.turn];
  return { x: f.x, z: f.z, hx: size.w / 2, hz: size.d / 2, c, s };
}
type Footprint = ReturnType<typeof footprint>;

export function outerSize(b: Footprint) {
  return {
    w: 2 * (Math.abs(b.c) * b.hx + Math.abs(b.s) * b.hz),
    d: 2 * (Math.abs(b.s) * b.hx + Math.abs(b.c) * b.hz),
  };
}

export function gapSquared(b: Footprint, x: number, z: number) {
  const dx = x - b.x,
    dz = z - b.z;
  const u = Math.max(0, Math.abs(dx * b.c - dz * b.s) - b.hx);
  const v = Math.max(0, Math.abs(dx * b.s + dz * b.c) - b.hz);
  return u * u + v * v;
}

function local(b: Footprint, p: Point) {
  const x = p.x - b.x,
    z = p.z - b.z;
  return { x: x * b.c - z * b.s, z: x * b.s + z * b.c };
}
export function crossesFurniture(b: Footprint, start: Point, end: Point, pad = 0) {
  return lineBox(local(b, start), local(b, end), 0, 0, b.hx + pad, b.hz + pad);
}

// Separating axes on both boxes, allowing exact edge contact.
export function itemsOverlap(a: Footprint, b: Footprint) {
  const dx = b.x - a.x,
    dz = b.z - a.z;
  const dot = Math.abs(a.c * b.c + a.s * b.s),
    cross = Math.abs(a.s * b.c - a.c * b.s);
  const separated = (u: Footprint, v: Footprint) =>
    Math.abs(dx * u.c - dz * u.s) + 1e-8 >= u.hx + dot * v.hx + cross * v.hz ||
    Math.abs(dx * u.s + dz * u.c) + 1e-8 >= u.hz + cross * v.hx + dot * v.hz;
  return !separated(a, b) && !separated(b, a);
}

export function fitsWallLoop(b: Footprint, poly: Point[], margin: number) {
  return (
    fitsOutline(poly, b.x, b.z) &&
    !poly.some((a, i) => crossesFurniture(b, a, poly[(i + 1) % poly.length], margin - 1e-7))
  );
}

export function crossesPartition(d: StudioDesign, f: Furnishing, b: Footprint) {
  return (
    d.dividers?.some(
      (w) =>
        w.level === f.level &&
        (f.kind === 'rug'
          ? wallParts(w).some(([a, c]) => crossesFurniture(b, a, c, 0.06))
          : crossesFurniture(b, w.a, w.b, 0.08)),
    ) ?? false
  );
}

// The entire object must lie on one continuous floor or a single deck.
// For concave rooms checking four corners alone would bridge narrow notches.
export function fitsUpperFurniture(d: StudioDesign, b: Footprint) {
  const padding = 0.1;
  const enters = (rect: Opening) =>
    itemsOverlap(b, { x: rect.x, z: rect.z, hx: rect.w / 2 + padding, hz: rect.d / 2 + padding, c: 1, s: 0 });
  if (atriums(d).some(enters)) return false;
  const doors = deckDoors(d);
  for (const { side, center } of doors) {
    if (enters({ ...center, w: side % 2 ? 1.2 : 1.68, d: side % 2 ? 1.68 : 1.2 })) return false;
  }
  const { w, d: depth } = outerSize(b);
  return (
    doors.some(
      ({ box }) =>
        Math.abs(b.x - box.x) + w / 2 + padding <= box.w / 2 + 1e-8 &&
        Math.abs(b.z - box.z) + depth / 2 + padding <= box.d / 2 + 1e-8,
    ) || fitsWallLoop(b, d.upperOutline!, padding)
  );
}
