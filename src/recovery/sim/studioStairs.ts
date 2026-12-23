import type { StudioDesign } from './studio';

export const studioFloor = 0.11;
export const upperFloor = 3;
export const hasStairs = (d: StudioDesign) =>
  d.floors === 2 && !d.kitPlan && d.kind !== 'gallery' && d.kind !== 'fence';

/** Local coordinates. Climb towards -Z, turn left on a level corner, then climb towards -X.
 * Short houses use narrower flights so even a 4m square stays below the traversal slope limit. */
export function studioStairs(d: StudioDesign) {
  const a = d.width / 2,
    b = d.depth / 2;
  const lane = Math.min(1.2, 1 + 0.08 * (d.width + d.depth - 8));
  const landing = lane + 0.21;
  const innerX = a - 0.25 - lane,
    innerZ = -b + 0.25 + lane;
  const startZ = b - landing,
    endX = -a + landing;
  const cx = innerX + lane / 2,
    cz = innerZ - lane / 2;
  const rise = upperFloor - studioFloor;
  const mid = (rise * (startZ - innerZ)) / (startZ - innerZ + innerX - endX);
  return { a, b, lane, innerX, innerZ, startZ, endX, cx, cz, rise, mid };
}

/** Slab and finish use the very same opening; padding only affects the outside edges. */
export function upperPanels(d: StudioDesign, pad = 0) {
  const { a, b, innerX, innerZ, startZ, endX } = studioStairs(d);
  const panel = (left: number, right: number, back: number, front: number) => ({
    x: (left + right) / 2,
    z: (front + back) / 2,
    w: right - left,
    d: front - back,
  });
  return [
    panel(-a - pad, endX, -b - pad, innerZ),
    panel(-a - pad, innerX, innerZ, startZ),
    panel(-a - pad, a + pad, startZ, b + pad),
  ];
}

export function inStairwell(d: StudioDesign, x: number, z: number, hx = 0, hz = hx) {
  const { innerX, innerZ, endX, startZ } = studioStairs(d);
  return (x + hx > innerX && z - hz < startZ) || (x + hx > endX && z - hz < innerZ);
}

/** Both step-offs need room to turn a full-size capsule. Keep the front door
 * connected to the lower flight and the upper landing connected to the room. */
export function blocksStairs(d: StudioDesign, level: number, x: number, z: number, hx: number, hz: number) {
  if (!hasStairs(d)) return false;
  const { innerX, innerZ, endX, startZ } = studioStairs(d);
  if (inStairwell(d, x, z, hx + 0.035, hz + 0.035)) return true;
  return level
    ? z - hz < innerZ + 0.02 || (x - hx < endX + 0.06 && z - hz < innerZ + 1.05)
    : (x + hx > innerX - 0.035 && z - hz < startZ + 0.04) || (x + hx > -0.65 && z + hz > startZ - 0.06);
}
