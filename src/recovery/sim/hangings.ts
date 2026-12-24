import type { StudioDesign } from './studio';
import { rectangle, type Point } from './floorPlan';
import { gateOffset, panes } from './openings';
import { hasStairs } from './studioStairs';
import { integer, validBeam, type Beam } from './surface';
export const motifs = {
  view: { name: '湖景画', w: 1.04, h: 0.72 },
  dial: { name: '壁钟', w: 0.66, h: 0.66 },
  sconce: { name: '壁灯', w: 0.34, h: 0.52 },
};
export type Motif = keyof typeof motifs;
// Nonnegative indices address exterior runs. Negative indices identify a divider.
// Along and height are measured in decimetres. Both divider faces are usable.
export type Hanging = {
  level: number;
  edge: number;
  at: number;
  height: number;
  kind: Motif;
  reverse?: boolean;
  beam?: Beam;
};
export function hangingWalls(d: StudioDesign, level: number) {
  const poly = (level ? d.upperOutline : undefined) ?? d.outline ?? rectangle(d);
  const list = poly.map((a, edge) => ({ a, b: poly[(edge + 1) % poly.length], edge }));
  d.dividers?.forEach((v, i) => {
    if (v.level === level) list.push({ a: v.a, b: v.b, edge: -1 - i });
  });
  return list;
}
type Run = ReturnType<typeof hangingWalls>[number];
export function hanger(run: Run, p: Pick<Hanging, 'at' | 'reverse'>) {
  const { a, b } = run;
  const len = Math.hypot(b.x - a.x, b.z - a.z);
  const x = (b.x - a.x) / len,
    z = (b.z - a.z) / len;
  const sign = p.reverse ? -1 : 1;
  const nx = -sign * z,
    nz = sign * x;
  const point = (depth: number) => ({
    x: a.x + (x * p.at) / 10 + nx * depth,
    z: a.z + (z * p.at) / 10 + nz * depth,
  });
  return { len, point, yaw: Math.atan2(nx, nz) };
}
export function wallPoint(d: StudioDesign, h: Hanging, depth = 0.21) {
  const wall = hangingWalls(d, h.level).find((w) => w.edge === h.edge)!;
  return hanger(wall, h).point(depth);
}
export function projectWall(w: Run, p: Point) {
  const { a, b } = w;
  const len = Math.hypot(b.x - a.x, b.z - a.z);
  return Math.round((10 * ((p.x - a.x) * (b.x - a.x) + (p.z - a.z) * (b.z - a.z))) / len);
}
export function reserved(d: StudioDesign, level: number, wall: Run) {
  const { edge, a, b } = wall;
  const length = Math.hypot(b.x - a.x, b.z - a.z);
  const gaps: { at: number; half: number }[] = [];
  if (edge < 0) {
    const div = d.dividers![-1 - edge];
    if (div.door) gaps.push({ at: length / 2 + (div.offset ?? 0), half: 0.9 });
  } else if (d.outline) {
    const gate = gateOffset(d, level, edge);
    if (gate !== undefined) gaps.push({ at: length / 2 - gate, half: 1.17 });
    for (const pane of panes(d))
      if (pane.level === level && pane.edge === edge) gaps.push({ at: pane.at, half: pane.width / 2 + 0.11 });
  } else {
    const width = length + 0.25;
    if (edge === 0) {
      if (!level || hasStairs(d)) gaps.push({ at: length / 2, half: 1.22 });
    } else if (edge === 1 || edge === 2) {
      const count = Math.max(1, Math.min(d.windows, Math.floor(width / 1.75)));
      const pitch = width / count;
      for (let i = 0; i < count; i++)
        gaps.push({
          at: length / 2 + (i + 0.5 - count / 2) * pitch,
          half: Math.min(2.15, pitch - 0.56) / 2 + 0.14,
        });
    } else {
      gaps.push(
        { at: length / 2 - 0.13 * width, half: Math.min(2.15, width * 0.405) / 2 + 0.1 },
        { at: length / 2 + 0.287 * width, half: 0.36 },
      );
    }
    if (d.lamps && (edge === 0 || edge === 3))
      for (const at of [0.21, length - 0.21]) gaps.push({ at, half: 0.15 });
  }
  for (const other of hangingWalls(d, level)) {
    if (other.edge === edge) continue;
    for (const p of [other.a, other.b]) {
      const at = projectWall(wall, p);
      const q = hanger(wall, { at }).point(0);
      if (Math.hypot(q.x - p.x, q.z - p.z) < 0.16) gaps.push({ at: at / 10, half: 0.17 });
    }
  }
  return gaps;
}
export function hangingIssue(d: StudioDesign, h: Hanging, others: Hanging[]) {
  if (
    !h ||
    !integer(h.level, 0, d.floors - 1) ||
    !integer(h.edge, -16, 31) ||
    !integer(h.height, 13, 22) ||
    !integer(h.at, 1, 140) ||
    typeof h.kind !== 'string' ||
    !Object.hasOwn(motifs, h.kind) ||
    (h.reverse !== undefined && (typeof h.reverse !== 'boolean' || h.edge >= 0)) ||
    (h.beam !== undefined && (h.kind !== 'sconce' || !validBeam(h.beam))) ||
    Object.keys(h).some((k) => !['level', 'edge', 'height', 'at', 'kind', 'reverse', 'beam'].includes(k))
  )
    return '挂饰数据无效';
  const wall = hangingWalls(d, h.level).find((w) => w.edge === h.edge);
  if (!wall) return '墙面已移除';
  const m = motifs[h.kind],
    half = m.w / 2;
  const length = hanger(wall, h).len;
  if (
    Math.min(h.at / 10, length - h.at / 10) < half + 0.12 ||
    h.height / 10 + m.h / 2 > (h.edge < 0 ? 2.46 : 2.59)
  )
    return '太靠近墙角或顶梁';
  if (reserved(d, h.level, wall).some((v) => Math.abs(h.at / 10 - v.at) < half + v.half))
    return '请避开门窗、固定陈设和隔断端点';
  if (
    others.some(
      (o) =>
        h.level === o.level &&
        o.edge === h.edge &&
        !!h.reverse === !!o.reverse &&
        Math.abs(o.at - h.at) / 10 < (motifs[o.kind].w + m.w) / 2 + 0.05 &&
        Math.abs(o.height - h.height) / 10 < (motifs[o.kind].h + m.h) / 2 + 0.05,
    )
  )
    return '挂饰重叠';
  return '';
}
export function hangingError(d: StudioDesign) {
  if (d.hangings === undefined) return '';
  if (
    !Array.isArray(d.hangings) ||
    d.hangings.length > 24 ||
    d.kitPlan ||
    d.kind === 'gallery' ||
    d.kind === 'fence'
  )
    return '工坊住宅最多挂 24 件';
  for (let i = 0; i < d.hangings.length; i++) {
    const error = hangingIssue(d, d.hangings[i], d.hangings.slice(0, i));
    if (error) return error;
  }
  return '';
}
// Re-anchor to the same oriented line after a split or a wall index change.
export function refitHangings(before: StudioDesign, after: StudioDesign) {
  if (!before.hangings?.length) return after;
  const next = { ...after };
  delete next.hangings;
  const kept: Hanging[] = [];
  for (const h of before.hangings) {
    if (h.level >= after.floors) continue;
    const point = wallPoint(before, h, 0),
      normal = wallPoint(before, h, 1);
    for (const w of hangingWalls(after, h.level)) {
      if (h.edge < 0 !== w.edge < 0) continue;
      const candidate = { ...h, edge: w.edge, at: projectWall(w, point) };
      const frame = hanger(w, candidate);
      const near = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z) < 0.051;
      if (
        near(frame.point(0), point) &&
        near(frame.point(1), normal) &&
        !hangingIssue(next, candidate, kept)
      ) {
        kept.push(candidate);
        break;
      }
    }
  }
  if (kept.length) next.hangings = kept;
  return next;
}
