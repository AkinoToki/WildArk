import { fitsOutline, lineBox, outlineIssue, type Point } from './floorPlan';
import type { StudioDesign } from './studio';
import { hasStairs, inStairwell, stairPath, stairsFitOutline } from './studioStairs';
import { roomContains } from './roomPlan';

export type Wing = { side: 1 | 2 | 3; depth: number; offset: number };
export type Opening = Point & { w: number; d: number };

// The part of the deck over the ground floor is a terrace. Only the
// projection beyond the original plot needs extra site clearance.
export function deckBox(d: StudioDesign): Opening | undefined {
  const p = d.upperOutline;
  if (!p?.length) return;
  const back = p[0].z;
  const depth = d.depth / 2 - back + (d.balcony ?? 0);
  if (depth <= 0) return;
  const left = p[2]?.z === back ? p[2].x : -1.25;
  const right = p.at(-1)?.z === back ? p.at(-1)!.x : 1.25;
  return {
    x: 0,
    z: back + depth / 2,
    w: 2 * Math.min(-left, right, d.balcony && back === d.depth / 2 ? 2 : 5),
    d: depth,
  };
}

export function atriums(d: StudioDesign): Opening[] {
  return d.atrium ? [d.atrium, ...(d.extraVoids ?? [])] : [];
}
export const normal = (side: number) => ({ x: [0, 1, 0, -1][side], z: [1, 0, -1, 0][side] });
type Landing = { side: number; edge: number; center: Point; box: Opening; projection: number };

export function wingLanding(d: StudioDesign, wing: Wing): Landing | undefined {
  const p = d.upperOutline;
  if (!p) return;
  const { side, offset, depth } = wing;
  const vertical = side % 2 === 1;
  const n = normal(side);
  const center = { x: vertical ? (n.x * d.width) / 2 : offset, z: vertical ? offset : -d.depth / 2 };
  for (let i = 1; i < p.length; i++) {
    const a = p[i],
      b = p[(i + 1) % p.length];
    if (vertical ? a.x !== center.x || b.x !== center.x : a.z !== center.z || b.z !== center.z) continue;
    const s = vertical ? a.z : a.x,
      t = vertical ? b.z : b.x;
    const half = Math.min(2, offset - Math.min(s, t), Math.max(s, t) - offset);
    if (half < 1.25) continue;
    const box = {
      x: center.x + (n.x * depth) / 2,
      z: center.z + (n.z * depth) / 2,
      w: vertical ? depth : half * 2,
      d: vertical ? half * 2 : depth,
    };
    return { side, edge: i, center, box, projection: depth };
  }
}
export function deckDoors(d: StudioDesign): Landing[] {
  const box = deckBox(d);
  const list: Landing[] = box
    ? [{ side: 0, edge: 0, center: { x: 0, z: box.z - box.d / 2 }, box, projection: d.balcony ?? 0 }]
    : [];
  for (const w of d.sideDecks ?? []) {
    const landing = wingLanding(d, w);
    if (landing) list.push(landing);
  }
  return list;
}
export const decks = (d: StudioDesign) => deckDoors(d).map((l) => l.box);
export function extensions(d: StudioDesign) {
  const size = [d.balcony ?? 0, 0, 0, 0];
  for (const w of d.sideDecks ?? []) size[w.side] = w.depth;
  return size;
}

export function voidLoop(v: Opening): Point[] {
  return [-1, 1].flatMap((sign) => [
    { x: v.x - (sign * v.w) / 2, z: v.z + (sign * v.d) / 2 },
    { x: v.x + (sign * v.w) / 2, z: v.z + (sign * v.d) / 2 },
  ]);
}

const overlaps = (v: Opening, x: number, z: number, hx: number, hz: number) =>
  Math.abs(x - v.x) < v.w / 2 + hx && Math.abs(z - v.z) < v.d / 2 + hz;

// A capsule may straddle the threshold. Furniture must sit on one side
// and cannot occupy the doorway, even if its centre is outside the room.
export function upperContains(
  d: StudioDesign,
  x: number,
  z: number,
  hx = 0,
  hz = hx,
  prop = false,
  doors = deckDoors(d),
) {
  const p = d.upperOutline;
  if (!p) return roomContains(d, x, z, hx, hz);
  if (d.atrium && (overlaps(d.atrium, x, z, hx, hz) || d.extraVoids?.some((v) => overlaps(v, x, z, hx, hz))))
    return false;
  for (const { side, center, box } of doors) {
    const n = normal(side);
    const across = Math.abs(side % 2 ? z - center.z : x - center.x);
    const along = (x - center.x) * n.x + (z - center.z) * n.z;
    const lateral = side % 2 ? hz : hx,
      forward = side % 2 ? hx : hz;
    if (prop && across < 0.84 + lateral && Math.abs(along) < 0.6 + forward) return false;
    if (
      along + forward <= 0 ||
      across + lateral > (side % 2 ? box.d : box.w) / 2 ||
      along + forward > (side % 2 ? box.w : box.d)
    )
      continue;
    if (along - forward >= 0) return true;
    if (!prop && across + lateral <= 0.75) return true;
  }
  return fitsOutline(p, x, z, hx, hz);
}

export function upperIssue(d: StudioDesign): string {
  const p = d.upperOutline;
  if (
    p === undefined &&
    d.atrium === undefined &&
    d.balcony === undefined &&
    d.sideDecks === undefined &&
    d.extraVoids === undefined
  )
    return '';
  if (!hasStairs(d) || !d.outline || !Array.isArray(p) || !p[0]) return '请先启用独立二层轮廓';
  const setback = d.depth / 2 - p[0].z;
  if (setback !== 0 && setback !== 1.25) return '露台需退进 1.25 米';
  if (d.balcony !== undefined && ![1.25, 1.5, 2].includes(d.balcony)) return '阳台深度无效';
  const issue = outlineIssue({ ...d, outline: p }, true);
  if (issue) return '二层 · ' + issue;
  if (p.some((v) => v.z > p[0].z)) return '二层外墙不能越过露台前缘';
  if (!stairsFitOutline(d, true)) return '二层外墙与梯井或上层平台相撞';
  if (d.sideDecks !== undefined) {
    if (!Array.isArray(d.sideDecks) || d.sideDecks.length > 3) return '侧面阳台参数无效';
    const seen = new Set<number>();
    for (const wing of d.sideDecks) {
      if (
        !wing ||
        ![1, 2, 3].includes(wing.side) ||
        seen.has(wing.side) ||
        ![1.25, 1.5, 2].includes(wing.depth) ||
        !Number.isFinite(wing.offset) ||
        !Number.isInteger(wing.offset * 4)
      )
        return '同一朝向只支持一座阳台';
      seen.add(wing.side);
      const l = wingLanding(d, wing);
      if (!l) return '阳台需要至少 2.5 米连续直墙，请调整位置';
      const n = normal(l.side);
      if (inStairwell(d, l.center.x - n.x * 0.55, l.center.z - n.z * 0.55, 0.6))
        return '阳台出口与梯井相撞，请调整楼梯或阳台';
    }
  }
  if (d.extraVoids !== undefined && (!d.atrium || !Array.isArray(d.extraVoids) || d.extraVoids.length > 3))
    return '每栋至多四处挑空';
  if (d.atrium !== undefined && !d.atrium) return '挑空参数无效';
  const prev: Opening[] = [];
  for (const v of atriums(d)) {
    if (
      !v ||
      ![v.x, v.z, v.w, v.d].every((n) => Number.isFinite(n) && Number.isInteger(n * 8)) ||
      ![v.x - v.w / 2, v.x + v.w / 2, v.z - v.d / 2, v.z + v.d / 2].every((n) => Number.isInteger(n * 4)) ||
      v.w < 1 ||
      v.d < 1 ||
      v.w > d.width ||
      v.d > d.depth
    )
      return '挑空宽深至少 1 米，位置需吸附网格';
    const hx = v.w / 2 + 0.14,
      hz = v.d / 2 + 0.14;
    if (![p, d.outline].every((poly) => fitsOutline(poly, v.x, v.z, hx, hz)))
      return '挑空须在上下层外墙内，并留出栏杆';
    if (prev.some((o) => overlaps(o, v.x, v.z, hx, hz))) return '挑空不能交叠，请留出护栏间距';
    prev.push(v);
    const top = stairPath(d)[2];
    if (inStairwell(d, v.x, v.z, hx, hz) || overlaps(v, top.x, top.z, 0.65, 0.65))
      return '挑空不能覆盖梯井或平台';
  }
  return '';
}
export function upperDividerIssue(d: StudioDesign) {
  if (!d.upperOutline) return '';
  for (const { a, b, level } of d.dividers ?? []) {
    if (!level) continue;
    for (const { center, side } of deckDoors(d))
      if (lineBox(a, b, center.x, center.z, side % 2 ? 0.7 : 0.9, side % 2 ? 0.9 : 0.7))
        return '请留出通往户外的门洞';
    for (const v of atriums(d))
      if (lineBox(a, b, v.x, v.z, v.w / 2 + 0.12, v.d / 2 + 0.12)) return '隔断与挑空栏杆冲突';
  }
  return '';
}
