import { entrances, entryEdge, lerp, rectangle, type Point } from './floorPlan';
import type { StudioDesign } from './studio';
import { deckDoors } from './upperPlan';

/** Directed edge distance in metres, measured from the original outline vertex.
 * Keep the automatic layout at full precision when the first edit freezes it. */
export type Pane = { level: number; edge: number; at: number; width: number };
const snap = (v: number) => Math.round(v * 4) / 4;
function points(d: StudioDesign, level: number) {
  if (level && d.upperOutline) return d.upperOutline;
  if (d.outline) return d.outline;
  const corners = rectangle(d);
  return [...entryEdge(d), ...corners.slice(1), corners[0]];
}

function segment(a: Point, b: Point) {
  const dx = b.x - a.x,
    dz = b.z - a.z;
  const length = Math.hypot(dx, dz);
  const along = (p: Point) => ((p.x - a.x) * dx + (p.z - a.z) * dz) / (length || 1);
  const point = (v: number) => lerp(a, b, v / (length || 1));
  const project = (p: Point) => {
    const at = Math.max(0, Math.min(length, along(p))),
      q = point(at);
    return { at, distance: Math.hypot(p.x - q.x, p.z - q.z) };
  };
  return { length, along, point, project };
}

function edgeOf(poly: Point[], i: number) {
  return segment(poly[i], poly[(i + 1) % poly.length]);
}

/** Collinear entrance runs can straddle the original ±1.25 m control points.
 * Keep those vertices (and all upper-level edge indices) stable as the door moves. */
export function frontRange(d: StudioDesign) {
  const poly = points(d, 0),
    front = d.depth / 2;
  let left = -1.25,
    right = 1.25;
  for (let i = 2; i < poly.length && poly[i].z === front; i++) left = poly[i].x;
  for (let i = poly.length - 1; i > 1 && poly[i].z === front; i--) right = poly[i].x;
  return { left, right };
}

/** Local exterior frame points from the second vertex towards the first.
 * A ground door may be outside this particular run yet cut part of it. */
export function gateOffset(d: StudioDesign, level: number, edge: number): number | undefined {
  const poly = points(d, level);
  const a = poly[edge],
    b = poly[(edge + 1) % poly.length];
  if (!a || !b) return;
  if (!level) {
    for (const site of entrances(d)) {
      if (site.entryWall) {
        if (edge === site.entryWall.edge) return Math.hypot(a.x - b.x, a.z - b.z) / 2 - site.entryWall.at;
      } else if (a.z === d.depth / 2 && a.z === b.z) return (site.entryX ?? 0) - (a.x + b.x) / 2;
    }
    return;
  }
  const door = deckDoors(d).find((v) => v.edge === edge);
  if (!door) return;
  const run = segment(a, b);
  return run.length / 2 - run.along(door.center);
}

function clearDoor(d: StudioDesign, p: Pane, length: number) {
  const gate = gateOffset(d, p.level, p.edge);
  return gate === undefined || Math.abs(length / 2 - p.at - gate) >= p.width / 2 + 1.28 - 1e-7;
}

export function panes(d: StudioDesign): Pane[] {
  if (d.windowPlan !== undefined) return Array.isArray(d.windowPlan) ? d.windowPlan : [];
  const list: Pane[] = [];
  for (let level = 0; level < d.floors; level++) {
    const poly = points(d, level);
    for (let edge = 0; edge < poly.length; edge++) {
      const { length } = edgeOf(poly, edge);
      if ((!level && !edge && !d.entryWall) || length < 1.45) continue;
      const count = Math.min(d.windows, Math.max(1, Math.floor(length / 2.15)));
      const pitch = length / count;
      for (let i = 0; i < count; i++) {
        const p = { level, edge, at: pitch * (i + 0.5), width: Math.min(2.1, pitch - 0.64) };
        if (clearDoor(d, p, length)) list.push(p);
      }
    }
  }
  return list;
}

export function paneEnds(d: StudioDesign, p: Pane): [Point, Point] {
  const poly = points(d, p.level);
  // During a redraw the old custom windows can temporarily lose their host.
  if (!poly[p.edge])
    return [
      { x: 0, z: 0 },
      { x: 0, z: 0 },
    ];
  const { point } = edgeOf(poly, p.edge);
  return [point(p.at - p.width / 2), point(p.at + p.width / 2)];
}

export function paneAt(d: StudioDesign, level: number, p: Point, width = 1.25): Pane | undefined {
  const poly = points(d, level);
  let nearest: Pane | undefined,
    best = 0.55;
  for (let edge = 0; edge < poly.length; edge++) {
    const run = edgeOf(poly, edge);
    const { at, distance } = run.project(p);
    if (distance > best) continue;
    best = distance;
    const margin = width / 2 + 0.25;
    nearest =
      run.length < margin * 2
        ? undefined
        : { level, edge, at: Math.max(margin, Math.min(run.length - margin, snap(at))), width };
  }
  return nearest;
}

export function moveDoor(d: StudioDesign, level: number, p: Point): StudioDesign | undefined {
  let next: StudioDesign | undefined,
    best = 0.55;
  if (!level) {
    const { left, right } = frontRange(d);
    const distance = Math.abs(d.depth / 2 - p.z);
    if (distance <= best && p.x >= left && p.x <= right) {
      best = distance;
      next = { ...d, entryX: snap(p.x) };
      delete next.entryWall;
    }
    const poly = points(d, 0);
    for (let edge = 1; edge < poly.length; edge++) {
      const a = poly[edge],
        b = poly[(edge + 1) % poly.length];
      if (a.z === b.z && a.z === d.depth / 2 && Math.min(a.x, b.x) >= left && Math.max(a.x, b.x) <= right)
        continue;
      const run = edgeOf(poly, edge),
        { at, distance } = run.project(p);
      if (distance > best) continue;
      best = distance;
      next = { ...d, entryWall: { edge, at: snap(at) } };
      delete next.entryX;
    }
  }
  for (const wall of d.dividers ?? []) {
    if (!wall.door || wall.level !== level) continue;
    const run = segment(wall.a, wall.b),
      { at, distance } = run.project(p);
    if (distance > best) continue;
    best = distance;
    const offset = snap(at - run.length / 2);
    next = { ...d, dividers: d.dividers!.map((w) => (w === wall ? { ...wall, offset } : w)) };
  }
  return next;
}

export function hasTrim(d: StudioDesign, edge: number) {
  return entrances(d).some((v) => (v.entryWall?.edge ?? 0) === edge);
}
export function setExit(d: StudioDesign, p: Point, index = d.exits?.length ?? 0) {
  const next = moveDoor({ ...d, dividers: undefined }, 0, p);
  if (!next || index < 0 || index >= 3 || index > (d.exits?.length ?? 0)) return;
  const exits = [...(d.exits ?? [])];
  exits[index] = next.entryWall ?? { edge: 0, at: next.entryX! };
  return { ...d, exits };
}
export function openingIssue(d: StudioDesign): string {
  if (d.entryX === undefined && d.entryWall === undefined && d.windowPlan === undefined) return '';
  if (!d.outline) return '请在自由轮廓中编辑门窗';
  if (d.entryX !== undefined) {
    const { left, right } = frontRange(d);
    if (
      !Number.isFinite(d.entryX) ||
      !Number.isInteger(d.entryX * 4) ||
      d.entryX < left + 1.25 ||
      d.entryX > right - 1.25
    )
      return '入户门需在南侧连续直墙上，中心距墙角至少 1.25 米';
  }
  const list = d.windowPlan;
  if (list === undefined) return '';
  if (!Array.isArray(list) || list.length > 96) return '每栋住宅最多设置 96 扇窗';
  for (let i = 0; i < list.length; i++) {
    const pane = list[i];
    if (
      !pane ||
      !Number.isInteger(pane.level) ||
      pane.level < 0 ||
      pane.level >= d.floors ||
      !Number.isInteger(pane.edge) ||
      !Number.isFinite(pane.at) ||
      !Number.isFinite(pane.width) ||
      pane.width < 0.6 ||
      pane.width > 2.1
    )
      return '窗位、层数或窗宽无效';
    const poly = points(d, pane.level);
    if (!poly[pane.edge]) return '窗所在的外墙已移除';
    const { length } = edgeOf(poly, pane.edge);
    if (Math.min(pane.at, length - pane.at) < pane.width / 2 + 0.25 - 1e-7) return '窗边距墙端至少 25 厘米';
    if (!clearDoor(d, pane, length)) return '窗与门框或壁灯重叠';
    for (const other of list.slice(0, i)) {
      if (
        other.level === pane.level &&
        other.edge === pane.edge &&
        Math.abs(other.at - pane.at) < (other.width + pane.width) / 2 + 0.4 - 1e-7
      )
        return '相邻两窗之间至少留 40 厘米';
    }
  }
  return '';
}
