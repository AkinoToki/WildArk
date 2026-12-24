import type { StudioDesign } from './studio';

export type Point = { x: number; z: number };
export type Divider = { a: Point; b: Point; door: boolean; level: number; offset?: number };
const cross = (a: Point, b: Point, p: Point) => (b.x - a.x) * (p.z - a.z) - (b.z - a.z) * (p.x - a.x);
const same = (a: Point, b: Point) => a.x === b.x && a.z === b.z;
const between = (n: number, a: number, b: number) => n >= Math.min(a, b) && n <= Math.max(a, b);
const onLine = (a: Point, b: Point, p: Point) =>
  cross(a, b, p) === 0 && between(p.x, a.x, b.x) && between(p.z, a.z, b.z);
export function lerp(a: Point, b: Point, t: number) {
  return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t };
}
function cuts(a: Point, b: Point, c: Point, d: Point) {
  return cross(a, b, c) * cross(a, b, d) < 0 && cross(c, d, a) * cross(c, d, b) < 0;
}
function touches(a: Point, b: Point, c: Point, d: Point) {
  return cuts(a, b, c, d) || onLine(a, b, c) || onLine(a, b, d) || onLine(c, d, a) || onLine(c, d, b);
}
function inside(poly: Point[], p: Point) {
  let odd = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[j],
      b = poly[i];
    if (onLine(a, b, p)) return true;
    if (a.z > p.z !== b.z > p.z && p.x < a.x + ((p.z - a.z) * (b.x - a.x)) / (b.z - a.z)) odd = !odd;
  }
  return odd;
}
// Separating axes of a segment and an axis-aligned footprint. Testing edges as well
// as corners prevents long objects bridging the notch of a concave polygon.
export function lineBox(a: Point, b: Point, x: number, z: number, hx: number, hz: number) {
  const dx = b.x - a.x,
    dz = b.z - a.z;
  if (
    Math.abs(x - (a.x + b.x) / 2) > hx + Math.abs(dx) / 2 ||
    Math.abs(z - (a.z + b.z) / 2) > hz + Math.abs(dz) / 2
  )
    return false;
  return Math.abs(dx * (z - a.z) - dz * (x - a.x)) <= Math.abs(dx) * hz + Math.abs(dz) * hx;
}
export function fitsOutline(poly: Point[], x: number, z: number, hx = 0, hz = hx) {
  if (!inside(poly, { x, z })) return false;
  if (!hx && !hz) return true;
  return !poly.some((a, i) => lineBox(a, poly[(i + 1) % poly.length], x, z, hx - 1e-7, hz - 1e-7));
}
export function outlineArea(poly: Point[]) {
  return poly.reduce((sum, p, i) => sum + cross({ x: 0, z: 0 }, p, poly[(i + 1) % poly.length]), 0) / 2;
}
export function rectangle(d: StudioDesign): Point[] {
  const x = d.width / 2,
    z = d.depth / 2;
  return [
    { x, z },
    { x: -x, z },
    { x: -x, z: -z },
    { x, z: -z },
  ];
}
export const entryEdge = (d: StudioDesign) => [
  { x: 1.25, z: d.depth / 2 },
  { x: -1.25, z: d.depth / 2 },
];
export function rectangularOutline(d: StudioDesign) {
  const p = rectangle(d);
  const expected = [...entryEdge(d), ...p.slice(1), p[0]];
  return (
    Array.isArray(d.outline) &&
    d.outline.length === expected.length &&
    expected.every((v, i) => !!d.outline![i] && same(v, d.outline![i]))
  );
}

// Directed walls enclose a positive area in plan space. Local +Z faces
// outside, local +X points back to the first vertex. Retain R15 front snaps.
export function entryFrame(d: StudioDesign) {
  const wall = d.entryWall;
  const a = wall && d.outline?.[wall.edge];
  const b = wall && d.outline?.[(wall.edge + 1) % (d.outline?.length || 1)];
  const length = a && b ? Math.hypot(a.x - b.x, a.z - b.z) : 0;
  const c = a && b && length ? (a.x - b.x) / length : 1;
  const s = a && b && length ? (b.z - a.z) / length : 0;
  const x = a && wall ? a.x - wall.at * c : (d.entryX ?? 0);
  const z = a && wall ? a.z + wall.at * s : d.depth / 2;
  const point = (u: number, v: number) => ({ x: x + u * c + v * s, z: z - u * s + v * c });
  const local = (p: Point) => ({ x: (p.x - x) * c - (p.z - z) * s, z: (p.x - x) * s + (p.z - z) * c });
  return { x, z, c, s, yaw: Math.atan2(s, c), point, local, length, edge: wall?.edge ?? 0 };
}
// Edge zero denotes the continuous front run, measured from its centre.
export function entrances(d: StudioDesign): StudioDesign[] {
  if (!d.exits?.length) return [d];
  return [
    d,
    ...d.exits.map(({ edge, at }) => ({
      ...d,
      exits: undefined,
      entryX: edge === 0 ? at : undefined,
      entryWall: edge === 0 ? undefined : { edge, at },
    })),
  ];
}
const coordinate = (n: number, limit: number) =>
  Number.isFinite(n) && Number.isInteger(n * 4) && Math.abs(n) <= limit / 2;
const point = (p: Point, d: StudioDesign) => p && coordinate(p.x, d.width) && coordinate(p.z, d.depth);
export function outlineIssue(d: StudioDesign, upper = false): string {
  const p = d.outline;
  if (p === undefined) return '';
  if (!Array.isArray(p) || p.length < 3 || p.length > 32 || !Array.from(p).every((v) => point(v, d)))
    return '轮廓需有 3–32 个网格顶点';
  if (!entryEdge(d).every((v, i) => same(p[i], upper ? { ...v, z: p[0].z } : v)))
    return '请保留正面轮廓基准点';
  for (let i = 0; i < p.length; i++) {
    const a = p[i],
      b = p[(i + 1) % p.length],
      c = p[(i + 2) % p.length];
    if (Math.hypot(b.x - a.x, b.z - a.z) < 0.5) return '外墙每段至少 0.5 米';
    if (onLine(a, b, c) || onLine(b, c, a)) return '外墙不可原路折返';
    for (let j = i + 2; j < p.length; j++) {
      if (i === 0 && j === p.length - 1) continue;
      if (touches(a, b, p[j], p[(j + 1) % p.length])) return '外墙不可相交或重叠';
    }
  }
  if (outlineArea(p) < 6) return '请围出至少 6 平方米的室内';
  if (!upper && d.entryWall !== undefined) {
    const w = d.entryWall;
    if (
      !w ||
      d.entryX !== undefined ||
      !Number.isInteger(w.edge) ||
      w.edge <= 0 ||
      w.edge >= p.length ||
      !Number.isFinite(w.at) ||
      !Number.isSafeInteger(w.at * 4)
    )
      return '入户门墙段或位置无效';
    const door = entryFrame(d);
    if (Math.min(w.at, door.length - w.at) < 1.25 - 1e-7) return '门心距墙角至少 1.25 米';
    const loop = p.map(door.local);
    if (!fitsOutline(loop, 0, -0.85, 0.84, 0.74)) return '入户门内需要 1.5 米净深';
    if (loop.some((v, i) => lineBox(v, loop[(i + 1) % loop.length], 0, 0.94, 0.84, 0.91)))
      return '门外需要留出落脚空间';
  } else if (!fitsOutline(p, upper ? 0 : (d.entryX ?? 0), p[0].z - 0.85, 0.84, 0.74))
    return '入户门内需要 1.5 米净深';
  return '';
}
export function doorCenter(w: Divider): Point {
  const length = Math.hypot(w.a.x - w.b.x, w.a.z - w.b.z);
  return lerp(w.a, w.b, 0.5 + (w.offset ?? 0) / length);
}
export function wallParts(w: Divider): [Point, Point][] {
  if (!w.door) return [[w.a, w.b]];
  const length = Math.hypot(w.a.x - w.b.x, w.a.z - w.b.z);
  const t = 0.75 / length,
    center = 0.5 + (w.offset ?? 0) / length;
  return [
    [w.a, lerp(w.a, w.b, center - t)],
    [lerp(w.a, w.b, center + t), w.b],
  ];
}
export function hitsDivider(
  d: StudioDesign,
  level: number,
  x: number,
  z: number,
  hx: number,
  hz = hx,
  opening = false,
) {
  return (
    d.dividers?.some(
      (w) =>
        w.level === level &&
        (opening
          ? lineBox(w.a, w.b, x, z, hx + 0.08, hz + 0.08)
          : wallParts(w).some(([a, b]) => lineBox(a, b, x, z, hx + 0.06, hz + 0.06))),
    ) ?? false
  );
}
export function dividerIssue(d: StudioDesign): string {
  const list = d.dividers;
  if (list === undefined) return '';
  if (!Array.isArray(list) || list.length > 16) return '最多绘制 16 段隔断';

  for (let i = 0; i < list.length; i++) {
    const w = list[i];
    if (
      !w ||
      !point(w.a, d) ||
      !point(w.b, d) ||
      !Number.isInteger(w.level) ||
      w.level < 0 ||
      w.level >= d.floors ||
      typeof w.door !== 'boolean'
    )
      return '隔断坐标或楼层无效';
    const poly = (w.level ? d.upperOutline : undefined) ?? d.outline ?? rectangle(d);
    const { a, b } = w;
    if (Math.hypot(a.x - b.x, a.z - b.z) < (w.door ? 2 : 0.5))
      return w.door ? '带门隔断至少 2 米' : '隔断至少 0.5 米';
    if (
      w.offset !== undefined &&
      (!w.door ||
        !Number.isFinite(w.offset) ||
        !Number.isInteger(w.offset * 4) ||
        Math.abs(w.offset) + 1 > Math.hypot(a.x - b.x, a.z - b.z) / 2)
    )
      return '内门中心需在隔断上，距两端至少 1 米';
    if (!w.level) {
      const { local } = entryFrame(d);
      if (lineBox(local(a), local(b), 0, -0.7, 0.8, 0.76)) return '请给入户门留出空间';
    }
    if (!inside(poly, a) || !inside(poly, b) || !inside(poly, lerp(a, b, 0.5))) return '隔断超出了外墙';
    for (let j = 0; j < poly.length; j++) {
      const c = poly[j],
        e = poly[(j + 1) % poly.length];
      if (
        cuts(a, b, c, e) ||
        (onLine(a, b, c) && !same(c, a) && !same(c, b)) ||
        (onLine(c, e, a) && onLine(c, e, b))
      )
        return '请勿穿过或覆盖外墙';
    }
    for (const other of list.slice(0, i)) {
      if (other.level !== w.level) continue;
      const { a: c, b: e } = other;
      if (cuts(a, b, c, e)) return '隔断交会处请用端点相接';
      if (!cross(a, b, c) && !cross(a, b, e)) {
        const axis = a.x === b.x ? 'z' : 'x';
        if (
          Math.max(Math.min(a[axis], b[axis]), Math.min(c[axis], e[axis])) <
          Math.min(Math.max(a[axis], b[axis]), Math.max(c[axis], e[axis]))
        )
          return '隔断不能重叠';
      }
      for (const [u, v] of [
        [w, other],
        [other, w],
      ])
        if (u.door) {
          const mid = doorCenter(u);
          if (lineBox(v.a, v.b, mid.x, mid.z, 0.76, 0.76)) return '内门不能被另一道隔断堵住';
        }
    }
  }
  return '';
}
