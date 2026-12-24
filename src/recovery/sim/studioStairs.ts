import { fitsOutline } from './floorPlan';
import type { StudioDesign } from './studio';

export const studioFloor = 0.11;
export const upperFloor = 3;
export const hasStairs = (d: StudioDesign) =>
  d.floors === 2 && !d.kitPlan && d.kind !== 'gallery' && d.kind !== 'fence';

const laneWidth = (d: StudioDesign) => Math.min(1.2, 1 + 0.08 * (d.width + d.depth - 8));

/** Insetting the corner shortens one or both flights. Reserve a turn for the
 * capsule, a clear front door, and 3 m total run for the 2.89 m climb. */
export function stairLimits(d: StudioDesign) {
  const lane = laneWidth(d);
  const runX = d.width - 0.46 - 2 * lane;
  const runZ = d.depth - 0.46 - 2 * lane;
  const spare = runX + runZ - 3;
  const quantize = (n: number) => Math.max(0, Math.floor(n * 4 + 1e-8) / 4);
  return {
    inset: quantize(Math.min(d.width / 2 - 1 - lane, runX - 1.3, spare - (d.stairForward ?? 0))),
    forward: quantize(Math.min(runZ - 1.3, spare - (d.stairInset ?? 0))),
  };
}

export function validStairPlacement(d: StudioDesign) {
  if (d.stairMirror !== undefined && typeof d.stairMirror !== 'boolean') return false;
  const legal = (v: number | undefined, max: number) =>
    v === undefined || (typeof v === 'number' && Number.isInteger(v * 4) && v >= 0 && v <= max);
  if (!legal(d.stairInset, d.width) || !legal(d.stairForward, d.depth)) return false;
  if (!hasStairs(d)) return !d.stairMirror && !d.stairInset && !d.stairForward;
  const { inset, forward } = stairLimits(d);
  return legal(d.stairInset, inset) && legal(d.stairForward, forward);
}

/** Canonical right-hand frame. Reflect X by side once at the room boundary.
 * The R11 design runs into its two walls, so only freestanding runs need
 * additional strips of floor and extra outer guards. */
export function studioStairs(d: StudioDesign) {
  const a = d.width / 2,
    b = d.depth / 2;
  const side = d.stairMirror ? -1 : 1;
  const lane = laneWidth(d);
  const landing = lane + 0.21;
  const innerX = a - 0.25 - lane - (d.stairInset ?? 0),
    innerZ = -b + 0.25 + lane + (d.stairForward ?? 0);
  const outerX = d.stairInset ? innerX + lane : a,
    outerZ = d.stairForward ? innerZ - lane : -b;
  const startZ = b - landing,
    endX = -a + landing;
  const cx = innerX + lane / 2,
    cz = innerZ - lane / 2;
  const rise = upperFloor - studioFloor;
  const mid = (rise * (startZ - innerZ)) / (startZ - innerZ + innerX - endX);
  return { a, b, lane, innerX, innerZ, outerX, outerZ, startZ, endX, cx, cz, rise, mid, side };
}

/** Actual room-local coordinates, from the ground landing to the upper landing. */
export function stairPath(d: StudioDesign) {
  const { a, b, cx, cz, startZ, endX, side } = studioStairs(d);
  return [
    { x: side * cx, z: (startZ + b - 0.26) / 2 },
    { x: side * cx, z: cz },
    { x: (side * (endX - a + 0.26)) / 2, z: cz },
  ];
}

/** Check complete flights and turning pads against concavities, not just
 * their centre lines. An inset run also needs space for its outer rail.
 * On flush sides the room edge itself is the guard and may touch the opening. */
export function stairsFitOutline(d: StudioDesign, upper = false): boolean {
  const outline = upper ? d.upperOutline : d.outline;
  if (!outline || !hasStairs(d)) return true;
  const { innerX, innerZ, outerX, outerZ, startZ, endX, side } = studioStairs(d);
  const [base, , top] = stairPath(d);
  const pad = 0.16;
  const right = outerX + (d.stairInset ? pad : 0);
  const back = outerZ - (d.stairForward ? pad : 0);
  const fits = (left: number, front: number) =>
    fitsOutline(
      outline,
      (side * (left + right)) / 2,
      (back + front) / 2,
      (right - left) / 2,
      (front - back) / 2,
    );
  return (
    fits(innerX - pad, startZ + pad) &&
    fits(endX - pad, innerZ + pad) &&
    (upper || fitsOutline(outline, base.x, base.z, 0.52)) &&
    fitsOutline(outline, top.x, top.z, 0.52)
  );
}

/** Slab and finish use the very same opening; padding only affects the outside edges. */
export function upperPanels(d: StudioDesign, pad = 0) {
  const { a, b, innerX, innerZ, outerX, outerZ, startZ, endX, side } = studioStairs(d);
  const panel = (left: number, right: number, back: number, front: number) => ({
    x: (side * (left + right)) / 2,
    z: (front + back) / 2,
    w: right - left,
    d: front - back,
  });
  const panels = [
    panel(-a - pad, endX, -b - pad, innerZ),
    panel(-a - pad, innerX, innerZ, startZ),
    panel(-a - pad, a + pad, startZ, b + pad),
  ];
  if (d.stairInset) panels.push(panel(outerX, a + pad, -b - pad, startZ));
  if (d.stairForward) panels.push(panel(endX, d.stairInset ? outerX : a + pad, -b - pad, outerZ));
  return panels;
}

export function inStairwell(d: StudioDesign, x: number, z: number, hx = 0, hz = hx) {
  const { innerX, innerZ, outerX, outerZ, endX, startZ, side } = studioStairs(d);
  x *= side;
  if (x - hx >= outerX || z + hz <= outerZ) return false;
  return (x + hx > innerX && z - hz < startZ) || (x + hx > endX && z - hz < innerZ);
}

/** Both step-offs need room to turn a full-size capsule. Keep the front door
 * connected to the lower flight and the upper landing connected to the room. */
export function stairZones(d: StudioDesign, level: number) {
  if (!hasStairs(d)) return [];
  const { a, b, innerX, innerZ, outerX, outerZ, endX, startZ, side } = studioStairs(d);
  // Bounds extend beyond the room so the landing cannot be obstructed from
  // an overhanging platform. Reflect the finished rectangles only once.
  const left = -a - 3,
    front = b + 3;
  const zone = (l: number, r: number, back: number, z: number) => ({
    x: (side * (l + r)) / 2,
    z: (back + z) / 2,
    hx: (r - l) / 2,
    hz: (z - back) / 2,
    c: 1,
    s: 0,
  });
  const back = outerZ - 0.06,
    right = outerX + 0.06;
  return [
    zone(innerX - 0.035, outerX + 0.035, outerZ - 0.035, startZ + 0.035),
    zone(endX - 0.035, outerX + 0.035, outerZ - 0.035, innerZ + 0.035),
    ...(level
      ? [zone(left, right, back, innerZ + 0.02), zone(left, endX + 0.06, back, innerZ + 1.05)]
      : [zone(innerX - 0.035, right, back, startZ + 0.04), zone(-0.65, right, startZ - 0.06, front)]),
  ];
}
export function blocksStairs(d: StudioDesign, level: number, x: number, z: number, hx: number, hz: number) {
  return stairZones(d, level).some(
    (r) => Math.abs(r.x - x) < r.hx + hx - 1e-8 && Math.abs(r.z - z) < r.hz + hz - 1e-8,
  );
}
