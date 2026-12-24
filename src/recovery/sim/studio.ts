import { craftShortage } from './crafts';
import {hangingError,type Hanging} from './hangings';
import { surfaceIssue,type Ornament,type Beam } from './surface';
import { openingIssue } from './openings';
import {
  footprint,
  outerSize,
  itemsOverlap,
  fitsUpperFurniture,
  fitsWallLoop,
  crossesPartition,
} from './furniturePose';
import { decorIssue, type Decor } from './decor';
import {
  deckDoors,
  normal,
  type Wing,
  upperIssue,
  upperDividerIssue,
  upperContains,
  type Opening,
} from './upperPlan';
import { validRoomStyles, type RoomStyle } from './roomStyles';
import { outlineIssue, dividerIssue, lineBox, entrances, entryFrame, rectangularOutline } from './floorPlan';
import { filterAccessible, routeError } from './roomRoutes';
import {
  inStairwell,
  stairZones,
  hasStairs,
  stairLimits,
  stairsFitOutline,
  studioStairs,
  validStairPlacement,
} from './studioStairs';
import { blocksDoor, roomContains, roomDoor, type KitPlan } from './roomPlan';
import type { HomesteadState, Location, Cargo } from './homestead';

export type StudioKind = 'cabin' | 'atelier' | 'lodge' | 'gallery' | 'fence';
export interface StudioDesign {
  kind: StudioKind;
  width: number;
  depth: number;
  floors: 1 | 2;
  seed: number;
  palette: 0 | 1 | 2 | 3;
  roof: 'gable' | 'flat' | 'shed';
  windows: number;
  awning: boolean;
  lamps: boolean;
  bend: number;
  spacing: number;
  stairMirror?: boolean;
  stairInset?: number;
  stairForward?: number;
  decor?: Decor;
  upperOutline?: import('./floorPlan').Point[];
  sideDecks?: Wing[];
  extraVoids?: Opening[];
  exits?: { edge: number; at: number }[];
  entryX?: number;
  entryWall?: { edge: number; at: number };
  windowPlan?: import('./openings').Pane[];
  balcony?: number;
  atrium?: Opening;
  outline?: import('./floorPlan').Point[];
  dividers?: import('./floorPlan').Divider[];
  floorStyle?: number;
  wallStyle?: number;
  roomStyles?: RoomStyle[];
  hangings?: Hanging[];
  lighting?: 0 | 1 | 2;
  path?: number[];
  smooth?: boolean;
  /** Derived from assembled kit tiles only, never accepted in a portable blueprint. */
  kitPlan?: KitPlan;
}
export const furniture = {
  bed: { name: '绒被单床', w: 1.5, d: 2 },
  sofa: { name: '双人沙发', w: 2, d: 1 },
  table: { name: '橡木茶几', w: 1.5, d: 1 },
  chair: { name: '靠背椅', w: 0.75, d: 0.75 },
  shelf: { name: '藏书架', w: 1.5, d: 0.5 },
  plant: { name: '青叶盆栽', w: 0.75, d: 0.75 },
  lamp: { name: '阅读灯', w: 0.5, d: 0.5 },
  rug: { name: '编织地毯', w: 2.5, d: 1.5 },
  desk: { name: '制图桌', w: 1.5, d: 0.75 },
  heater: { name: '储水热水器', w: 0.75, d: 0.75 },
  sink: { name: '净水盥洗台', w: 1, d: 0.75 },
  shower: { name: '淋浴间', w: 1, d: 1 },
  wc: { name: '节水坐便', w: 0.75, d: 1 },
  stove: { name: '铸铁暖炉', w: 1, d: 0.75 },
  cabinet: { name: '餐边柜', w: 1.5, d: 0.75 },
  bench: { name: '窗边长凳', w: 1.5, d: 0.75 },
  console: { name: '黄铜案台', w: 1.5, d: 0.75 },
  hutch: { name: '巡林高柜', w: 1.5, d: 0.75 },
  radio: { name: '唱片机', w: 0.75, d: 0.5 },
};
export type FurnitureKind = keyof typeof furniture;
export interface Furnishing {
  surface?:Ornament[];
  beam?:Beam;
  bundle?: number;
  /** Extra yaw in degrees after the saved quarter turn. Absent for cardinal poses. */
  angle?: number;
  on?: boolean;
  kind: FurnitureKind;
  x: number;
  z: number;
  turn: number;
  level: number;
}
import { remapWater, type HomeWater } from './homeWater';
export interface StudioHouse {
  rain?: HomeWater;
  /** Missing on R9/R10 houses, whose furniture predates the stairwell. */
  stairs?: 1;
  id: number;
  at: Location;
  design: StudioDesign;
  items: Furnishing[];
}

import { exclusions, flat, halfSize, reach, shortages, supplies } from './homestead';
import { stairConflict } from './architecture';
import type { Vec3Like } from './types';

export const templates = {
  cabin: '松风小屋',
  atelier: '河畔工坊',
  lodge: '驿站公馆',
  gallery: '候风长廊',
  fence: '牧场围栏',
};
export const plans = {
  lodge: { name: '驿站公馆', seeds: 2 },
  upper: { name: '二层结构', seeds: 2 },
  shed: { name: '单坡屋面', seeds: 1 },
} as const;
export type Plan = keyof typeof plans;
export const studioLimit = 12;
export const itemLimit = 24;
const int = (n: number, lo: number, hi: number) => Number.isSafeInteger(n) && n >= lo && n <= hi;
const record = (v: unknown) => !!v && typeof v === 'object' && !Array.isArray(v);
const own = (obj: object, name: string) => typeof name === 'string' && Object.hasOwn(obj, name);
export const enclosed = (d: StudioDesign) => d.kind !== 'fence' && d.kind !== 'gallery';
export function preset(kind: StudioKind = 'cabin', seed = 2418): StudioDesign {
  const large = kind === 'lodge',
    industrial = kind === 'atelier';
  return {
    kind,
    seed,
    width: large ? 8 : industrial ? 7 : 6,
    depth: large ? 6 : 5,
    floors: 1,
    palette: large ? 2 : industrial ? 1 : 0,
    roof: industrial ? 'flat' : 'gable',
    windows: large ? 3 : 2,
    lamps: true,
    awning: true,
    bend: kind === 'fence' ? 1 : 0,
    spacing: 2,
  };
}
// A legacy entrance faces local +Z. Rotating the
// surveyed plot also rotates the door, dividers, furniture and stair path.
export function planIssue(d: StudioDesign): string {
  const decorError = decorIssue(d);
  if (decorError) return decorError;
  if (!enclosed(d))
    return d.upperOutline !== undefined ||
      d.sideDecks !== undefined ||
      d.extraVoids !== undefined ||
      d.exits !== undefined ||
      d.entryWall !== undefined ||
      d.entryX !== undefined ||
      d.windowPlan !== undefined ||
      d.balcony !== undefined ||
      d.atrium !== undefined ||
      d.outline !== undefined ||
      d.dividers !== undefined ||
      d.roomStyles !== undefined ||
      d.lighting !== undefined ||
      d.wallStyle !== undefined ||
      d.floorStyle !== undefined
      ? '长廊和围栏无室内'
      : '';
  if (
    d.exits !== undefined &&
    (!d.outline ||
      !Array.isArray(d.exits) ||
      d.exits.length > 3 ||
      Array.from(d.exits).some(
        (v) => !v || !int(v.edge, 0, 31) || !Number.isSafeInteger(v.at * 4) || !Number.isFinite(v.at),
      ))
  )
    return '最多三扇副门，请检查位置';
  if (d.outline !== undefined) {
    if (d.roof !== 'flat' && (d.upperOutline || !rectangularOutline(d))) return '自由轮廓采用平顶';
    const problem = outlineIssue(d);
    if (problem) return problem;
    if (!stairsFitOutline(d)) return '楼梯或平台超出外墙，请调整位置或修改轮廓';
  }
  const problem = upperIssue(d) || dividerIssue(d) || upperDividerIssue(d) || openingIssue(d);
  if (problem) return problem;
  const sites = entrances(d);
  const used = new Set<number>();
  for (const site of sites) {
    const gate = entryFrame(site);
    if (used.has(gate.edge)) return '同一墙段仅能设置一扇入户门';
    used.add(gate.edge);
    if (site !== d) {
      if (
        site.entryWall &&
        d.outline?.[gate.edge]?.z === d.depth / 2 &&
        d.outline[(gate.edge + 1) % d.outline.length].z === d.depth / 2
      )
        return '正面请使用连续直墙坐标';
      const issue = outlineIssue(site) || openingIssue(site) || dividerIssue(site);
      if (issue) return issue;
      if (
        sites.slice(0, sites.indexOf(site)).some((other) => {
          const prev = entryFrame(other);
          return Math.hypot(prev.x - gate.x, prev.z - gate.z) < 2.5;
        })
      )
        return '两扇入户门中心至少相距 2.5 米';
    }
    if (!site.entryWall || !hasStairs(d)) continue;
    for (const distance of [0.1, 0.45, 0.9]) {
      const p = gate.point(0, -distance);
      if (inStairwell(d, p.x, p.z, 0.45)) return '入户门与楼梯相撞，请换墙或调整梯位';
    }
  }
  if (d.dividers?.length && hasStairs(d)) {
    const { innerX, outerX, innerZ, outerZ, side, a, b } = studioStairs(d);
    for (const wall of d.dividers) {
      const crosses = (l: number, r: number, back: number, front: number) =>
        lineBox(
          wall.a,
          wall.b,
          ((l + r) * side) / 2,
          (back + front) / 2,
          (r - l) / 2 + 0.18,
          (front - back) / 2 + 0.18,
        );
      if (crosses(innerX, outerX, outerZ, b) || crosses(-a, outerX, outerZ, innerZ))
        return '隔断与楼梯或平台相撞';
    }
  }
  if (d.outline || d.dividers?.length)
    for (let i = 0; i < d.floors; i++) {
      const error = routeError(d, [], i);
      if (error) return error;
    }
  return '';
}
export function validDesign(d: StudioDesign) {
  return (
    record(d) &&
    d.kitPlan === undefined &&
    own(templates, d.kind) &&
    int(d.seed, 0, 999999) &&
    int(d.width, 4, 10) &&
    int(d.depth, 4, 8) &&
    int(d.floors, 1, enclosed(d) ? 2 : 1) &&
    validStairPlacement(d) &&
    (d.wallStyle === undefined || int(d.wallStyle, 0, 3)) &&
    (d.floorStyle === undefined || int(d.floorStyle, 0, 3)) &&
    (d.lighting === undefined || int(d.lighting, 0, 2)) &&
    !planIssue(d) &&
    !hangingError(d) &&
    validRoomStyles(d) &&
    int(d.palette, 0, 3) &&
    ['gable', 'flat', 'shed'].includes(d.roof) &&
    int(d.windows, 1, 3) &&
    typeof d.awning === 'boolean' &&
    typeof d.lamps === 'boolean' &&
    int(d.bend, -2, 2) &&
    int(d.spacing, 1, 3) &&
    (d.smooth === undefined || typeof d.smooth === 'boolean') &&
    (d.path === undefined ||
      (!enclosed(d) &&
        Array.isArray(d.path) &&
        d.path.length === 5 &&
        Array.from(d.path).every((n) => Number.isFinite(n) && int(n * 4, -8, 8))))
  );
}
/** Search only on an explicit edit. Imported plans and saves are validated
 * exactly as stored. Try the original hand and its reflection at each offset,
 * in order of total 25 cm steps from the current position. */
export function fitPlanStairs(d: StudioDesign): StudioDesign | undefined {
  if (!hasStairs(d) || !int(d.width, 4, 10) || !int(d.depth, 4, 8)) return;
  if (validDesign(d)) return d;
  if (outlineIssue(d) || dividerIssue(d)) return;
  const offsets: { stairInset: number; stairForward: number; distance: number }[] = [];
  const maxInset = stairLimits({ ...d, stairForward: 0 }).inset;
  for (let x = 0; x <= maxInset; x += 0.25) {
    const maxForward = stairLimits({ ...d, stairInset: x }).forward;
    for (let z = 0; z <= maxForward; z += 0.25) {
      const distance = Math.abs(x - (d.stairInset ?? 0)) + Math.abs(z - (d.stairForward ?? 0));
      offsets.push({ stairInset: x, stairForward: z, distance });
    }
  }
  offsets.sort((a, b) => a.distance - b.distance);
  for (const { stairInset, stairForward } of offsets) {
    for (const stairMirror of [!!d.stairMirror, !d.stairMirror]) {
      const next = { ...d, stairInset, stairForward, stairMirror };
      if (stairsFitOutline(next) && validDesign(next)) return next;
    }
  }
}
export function needPlan(h: HomesteadState, d: StudioDesign): Plan | undefined {
  if (d.kind === 'lodge' && !h.plans?.includes('lodge')) return 'lodge';
  if (d.floors === 2 && !h.plans?.includes('upper')) return 'upper';
  if (d.roof === 'shed' && !h.plans?.includes('shed')) return 'shed';
}
export function study(h: HomesteadState, key: Plan) {
  if (!own(plans, key) || h.plans?.includes(key) || h.cargo.seed < plans[key].seeds) return false;
  h.cargo.seed -= plans[key].seeds;
  (h.plans ??= []).push(key);
  return true;
}
export function studioCost(d: StudioDesign): Partial<Cargo> {
  if (d.kind === 'fence') return { wood: Math.ceil(d.width / 3) };
  if (d.kind === 'gallery') return { wood: Math.ceil(d.width / 2) + 1, metal: 1 };
  return {
    wood:
      (d.sideDecks?.length ?? 0) +
      (d.balcony ? 1 : 0) +
      3 +
      Math.ceil((d.width * d.depth) / 12) +
      2 * (d.floors - 1),
    brick: d.floors,
    metal: (d.windows === 3 ? 2 : 1) + (d.kind === 'atelier' ? 1 : 0),
  };
}
export function studioSize(d: StudioDesign, turn: number) {
  const w = (d.width + (enclosed(d) ? 0 : 0.6)) / 2;
  const l = enclosed(d)
    ? d.depth / 2
    : (d.path ? Math.max(...d.path.map(Math.abs)) : Math.abs(d.bend)) + (d.kind === 'gallery' ? 1.3 : 0.3);
  return turn % 2 ? { x: l, z: w } : { x: w, z: l };
}
export function studioDoor({ design, at }: Pick<StudioHouse, 'design' | 'at'>, outward = 0.85): Vec3Like {
  const door = design.kitPlan ? roomDoor(design) : entryFrame(design).point(0, outward);
  const dx = [0, 1, 0, -1][at.turn],
    dz = [1, 0, -1, 0][at.turn];
  const dist = door.z + (design.kitPlan ? outward : 0);
  return { x: at.x + dx * dist + dz * door.x, z: at.z + dz * dist - dx * door.x, y: at.y };
}
type Area = { x: number; z: number };
// Elevated construction occupies only the actual front projection. It
// must clear rooftops but need not rest on flat, supported ground.
export function projections(d: StudioDesign, at: Location) {
  const axis = normal(at.turn);
  return deckDoors(d)
    .filter((l) => l.projection > 0)
    .map(({ side, center, box, projection: depth }) => {
      const n = normal(side);
      const x = center.x + n.x * (side ? depth / 2 : box.d - depth / 2);
      const z = center.z + n.z * (side ? depth / 2 : box.d - depth / 2);
      const half = (side % 2 ? box.d : box.w) / 2 + 0.06,
        along = depth / 2 + 0.06;
      return {
        at: { ...at, x: at.x + axis.z * x + axis.x * z, z: at.z + axis.z * z - axis.x * x },
        size: (side + at.turn) % 2 ? { x: along, z: half } : { x: half, z: along },
      };
    });
}
export const projection = (d: StudioDesign, at: Location) => projections(d, at)[0];
function footprints(d: StudioDesign, at: Location) {
  const areas = [{ at: at as Vec3Like, size: studioSize(d, at.turn) }];
  areas.push(...projections(d, at));
  if (enclosed(d))
    for (const design of entrances(d))
      areas.push({ at: studioDoor({ design, at }), size: { x: 0.77, z: 0.77 } });
  return areas;
}
function overlaps(a: Area, b: Area, sa: Area, sb: Area) {
  return Math.abs(a.x - b.x) < sa.x + sb.x + 0.08 && Math.abs(a.z - b.z) < sa.z + sb.z + 0.08;
}
export function studioConflict(h: HomesteadState, at: Area, size: Area) {
  return (
    h.studios?.some((s) => footprints(s.design, s.at).some((b) => overlaps(at, b.at, size, b.size))) ?? false
  );
}
export function studioSiteError(h: HomesteadState, d: StudioDesign, at: Location, feet?: Vec3Like): string {
  if (
    !validDesign(d) ||
    !record(at) ||
    !int(at.turn, 0, 3) ||
    !Number.isFinite(at.y) ||
    at.y < -0.05 ||
    at.y > 38 ||
    ![at.x, at.z].every((n) => Number.isFinite(n) && Number.isSafeInteger(n * 4))
  )
    return '无效的建筑参数或坐标';
  if (feet && (flat(at, feet) > reach(h) || Math.abs(at.y - feet.y) > 2)) return '请在施工范围内选址';
  if (feet && overlaps(at, feet, studioSize(d, at.turn), { x: 0.45, z: 0.45 })) return '请给自己留出站位';
  for (const { at: p, size } of footprints(d, at)) {
    if (p.x - size.x < -48 || p.x + size.x > 192 || Math.abs(p.z) + size.z > 48) return '越过施工边界';
    for (const [x, z, w, l, name] of exclusions)
      if (overlaps(p, { x, z }, size, { x: w, z: l })) return name + '需保留通道';
    if (
      studioConflict(h, p, size) ||
      h.tiles?.some((t) => overlaps(p, t.at, size, { x: 1.75, z: 1.75 })) ||
      h.pieces.some((t) => t.at && overlaps(p, t.at, size, halfSize(t.kind, t.at.turn)))
    )
      return '建筑或门前与已有设施重叠';
    if (stairConflict(h, { ...p, turn: 0 }, size)) return '请为外梯留出空间';
  }
  return '';
}
export function furnitureSize(f: Furnishing) {
  return outerSize(footprint(f));
}
export function furnishedError(
  d: StudioDesign,
  items: Furnishing[],
  f: Furnishing,
  omit = -1,
  legacy = false,
): string {
  if (
    !enclosed(d) ||
    !record(f) ||
    !own(furniture, f.kind) ||
    (f.bundle !== undefined && !int(f.bundle, 1, itemLimit)) ||
    (f.on !== undefined && (typeof f.on !== 'boolean' || !['lamp', 'radio', 'stove'].includes(f.kind))) ||
    !int(f.level, 0, d.floors - 1) ||
    !int(f.turn, 0, 3) ||
    (f.angle !== undefined && ((legacy && hasStairs(d)) || !int(f.angle, 0, 89))) ||
    ![f.x, f.z].every((n) => Number.isFinite(n) && Number.isSafeInteger(n * 4))
  )
    return '家具或楼层无效';
  const topIssue=surfaceIssue(f);
  if(topIssue)return topIssue;
  const shape = footprint(f);
  const { w, d: depth } = outerSize(shape);
  const contains =
    f.level && d.upperOutline
      ? (s: StudioDesign, x: number, z: number, hx: number, hz: number) =>
          upperContains(s, x, z, hx, hz, true)
      : roomContains;
  if (f.angle && f.level && d.upperOutline) {
    // Keep every previously legal clearance, then test the actual orientation
    // when the axis-aligned envelope touches a corner or the edge of a void.
    if (!contains(d, f.x, f.z, w / 2 + 0.1, depth / 2 + 0.1) && !fitsUpperFurniture(d, shape))
      return '请避开二层外墙、挑空和阳台门';
  } else if (f.angle && d.outline) {
    if (!fitsWallLoop(shape, d.outline, 0.1)) return '请与外墙留出距离';
  } else {
    if (!contains(d, f.x, f.z, w / 2, depth / 2)) return '家具超出墙边';
    if (d.outline && !contains(d, f.x, f.z, w / 2 + 0.1, depth / 2 + 0.1)) return '请与外墙留出距离';
  }
  if (crossesPartition(d, f, shape)) return '家具碰到隔断或门洞';
  if (!legacy && stairZones(d, f.level).some((rect) => itemsOverlap(shape, rect)))
    return '楼梯和平台需要留出通道';
  if ((!f.level || legacy) && f.kind !== 'rug') {
    if (d.entryWall || d.exits?.length)
      for (const site of entrances(d)) {
        const gate = entryFrame(site);
        if (itemsOverlap(shape, { ...gate.point(0, -0.75), c: gate.c, s: gate.s, hx: 0.75, hz: 0.75 }))
          return '入口需要留出通道';
      }
    else if (blocksDoor(d, f.x, f.z, w / 2, depth / 2)) return '入口需要留出通道';
  }
  let n = 0;
  for (let i = 0; i < items.length; i++) {
    const other = items[i];
    if (i === omit || other.level !== f.level) continue;
    n++;
    if ((other.kind === 'rug') !== (f.kind === 'rug')) continue;
    if (itemsOverlap(shape, footprint(other))) return '这里已有家具';
  }
  return n >= itemLimit ? '每层最多布置 ' + itemLimit + ' 件' : '';
}
// One reusable furnishing set is part of the building cost. Moving a chair
// never creates field materials. Only the layout is stored in the save.
// When the original rectangular set no longer fits, try wall-facing seats,
// a sleeping area and a work surface around the envelope before smaller props.
// Each accepted object must leave all portals reachable, even in a concave room.
function furnishPlan(d: StudioDesign, level: number, variant: number) {
  const items: Furnishing[] = [];
  const a = d.width / 2,
    b = d.depth / 2;
  const facing = variant % 2 ? -1 : 1;
  const offer = (kind: FurnitureKind, slots: number[][]) => {
    for (const [x, z, turn = 0] of slots) {
      const f = { kind, x, z, turn, level };
      if (furnishedError(d, items, f)) continue;
      items.push(f);
      if (kind === 'rug' || !routeError(d, items, level, undefined, true)) return true;
      items.pop();
    }
    return false;
  };
  const corners = (x: number, z: number) => [
    [-a + x, -b + z],
    [a - x, -b + z],
    [-a + x, b - z, 2],
    [a - x, b - z, 2],
  ];
  // In a duplex both rear corners are often cut away or occupied by the
  // stairwell. Face a bed away from the opening at the front of the upper floor.
  const side = d.stairMirror ? -1 : 1;
  const frontBeds = [
    [side * (a - 2.5), b - 1.25, 2],
    [0, b - 1, 1],
    [side * (1.25 - a), b - 1, 1],
    [side * (a - 1.25), b - 1, 3],
  ];
  offer(level || (d.kind === 'cabin' && d.floors === 1) ? 'bed' : 'cabinet', [
    ...(level ? frontBeds : []),
    [-a + 2, -b + 1.25],
    [-a + 1, -b + 1.25],
    [a - 1, -b + 1.25],
    [-a + 1.25, -b + 1, 1],
  ]);
  offer('sofa', [
    [-a + 0.75, b - 1.25, 1],
    [a - 0.75, b - 1.25, 3],
    [-a + 1.25, b - 0.75, 2],
    [-a + 1.25, -b + 0.75],
  ]);
  offer('desk', [
    [a - 0.5, -b + 1.25, 3],
    [a - 1, -b + 0.5],
    [a - 1, b - 0.5, 2],
    [-a + 0.5, -b + 1, 1],
  ]);
  offer('rug', [
    [0, b - 1],
    [0, 1.25],
    [0, -b + 1],
    [0, 0],
  ]);
  offer('table', [
    [a - 1.25, b - 0.75],
    [-a + 1.25, b - 0.75],
    [0, 0],
  ]);
  offer('chair', [
    [a - 1, b - 1.75, 2],
    [-a + 1, b - 1.75, 2],
    [a - 1.5, -b + 1.25, 3],
    [1, 0, 3],
  ]);
  offer('plant', [[a - 0.5, -1], ...corners(0.5, 0.5).map(([x, z]) => [x * facing, z])]);
  offer(
    variant % 3 === 0 ? 'radio' : 'lamp',
    corners(0.5, 0.5).concat([
      [0, -b + 0.5],
      [a - 0.5, 0.75],
      [-a + 0.5, 0.75],
    ]),
  );
  offer('shelf', [
    [0, -b + 0.5],
    [-a + 1, -b + 0.5],
    [a - 1, -b + 0.5],
  ]);
  return items;
}
export function arrange(d: StudioDesign, level = 0, variant = d.seed) {
  if (d.outline || d.dividers?.some((w) => w.level === level)) return furnishPlan(d, level, variant);
  const layout = suggest(d, level, variant);
  return !layout.length || d.kitPlan ? layout : filterAccessible(d, layout);
}
function suggest(d: StudioDesign, level: number, variant: number) {
  const out: Furnishing[] = [];
  if (!enclosed(d)) return out;
  if (d.kitPlan) {
    // Keep a clear path down the centre of each 3.5 m wing. Alternate the two
    // wall directions, so even a long wing cannot consume the entire allowance.
    const palette: FurnitureKind[] = ['sofa', 'desk', 'shelf', 'bed', 'plant', 'lamp', 'cabinet', 'radio'];
    const bays = d.kitPlan.bays.filter((b) => b.kind !== 'door');
    const groups = [0, 1].map((axis) => bays.filter((b) => b.side % 2 === axis));
    for (let i = 0; i < Math.max(...groups.map((g) => g.length)); i++) {
      for (const group of groups) {
        const bay = group[i];
        if (!bay || out.length >= itemLimit) continue;
        const nx = [0, 1, 0, -1][bay.side],
          nz = [1, 0, -1, 0][bay.side];
        const pick = (kind: FurnitureKind, distance: number, quarter = 0) => {
          const f = {
            kind,
            x: bay.x - nx * distance,
            z: bay.z - nz * distance,
            turn: (bay.side + 2 + quarter) % 4,
            level,
          };
          if (furnishedError(d, out, f)) return false;
          out.push(f);
          return true;
        };
        const kind = palette[(variant + out.length) % palette.length];
        if (kind === 'bed') pick(kind, 0.75, 1);
        else pick(kind, 0.5);
        if (kind === 'sofa' || kind === 'bed') pick('rug', 1.75);
      }
    }
    return out;
  }
  const a = d.width / 2,
    b = d.depth / 2,
    mirror = hasStairs(d) && d.stairMirror ? -1 : !hasStairs(d) && (variant + level) % 2 ? -1 : 1;
  function put(kind: FurnitureKind, x: number, z: number, turn = 0) {
    const f = { kind, x: x * mirror || 0, z, turn: mirror < 0 ? (4 - turn) % 4 : turn, level };
    if (!furnishedError(d, out, f)) out.push(f);
  }
  if (hasStairs(d)) {
    // Orient the sitting area away from the entrance and the bed away from the stair opening.
    if (level) {
      if (a < 2.5 || b < 2.5) put('bed', a - 2.5, b - 0.75, 1);
      else put('bed', a - 2.5, b - 1.25, 2);
      if (!out.some((item) => item.kind === 'bed')) put('bed', -a + 1.25, b - 0.75, 1);
      put('desk', -a + 1, b - 0.5, 2);
      put('lamp', -a + 0.5, b - 1.5);
      put('plant', a - 0.5, b - 0.5);
      // Keep the view down the flight open from the landing.
      put(variant % 2 ? 'cabinet' : 'lamp', a - 2.5, -b + 2);
      put('radio', -a + 1.5, b - 1.5);
    } else {
      put(d.kind === 'atelier' ? 'desk' : 'sofa', -a + 1.25, -b + 0.75);
      put('shelf', -a + 0.5, 0, 1);
      put('stove', -a + 0.5, b - 0.75, 1);
      put('cabinet', a - 2.5, -b + 0.5);
      put('table', -a + 1.75, -b + 2);
    }
    put('rug', level ? 0.25 : -0.5, level ? b - 1 : 0);
    put(variant % 2 ? 'lamp' : 'plant', -a + 0.5, b - 0.5);
    put(variant % 2 ? 'plant' : 'radio', 0, b - 0.5);
    put('chair', 0, 0);
    return out;
  }
  const sleep = level === 1 || (d.kind === 'cabin' && d.floors === 1 && variant % 3 === 1);
  put('rug', 0, 0);
  put(sleep ? 'bed' : 'sofa', -a + (sleep ? 1 : 1.25), -b + (sleep ? 1.25 : 0.75));
  put(d.kind === 'atelier' ? 'desk' : 'shelf', a - 1, -b + 0.5);
  put('plant', a - 0.5, b - 0.5);
  put(variant % 3 === 2 ? 'radio' : 'lamp', -a + 0.5, b - 0.5);
  put('table', 0, 0);
  put('chair', a - 0.5, 0, 3);
  put('stove', -a + 0.5, 0.5, 1);
  put('cabinet', 0, -b + 0.5);
  return out;
}
export function validLayout(d: StudioDesign, items: Furnishing[], legacy = false) {
  if (!Array.isArray(items) || items.length > d.floors * itemLimit) return false;
  const seen: Furnishing[] = [];
  for (const f of items) {
    if (furnishedError(d, seen, f, -1, legacy)) return false;
    seen.push(f);
  }
  if (
    items.some((f) => f.bundle && !items.some((v) => v !== f && v.bundle === f.bundle && v.level === f.level))
  )
    return false;
  if (d.outline || d.dividers?.length || items.some((f) => f.bundle))
    for (let level = 0; level < d.floors; level++) if (routeError(d, items, level)) return false;
  return true;
}
// Called only after the original, pre-stair layout has passed validation. Keep
// every unaffected piece fixed. Unplaceable pieces remain available in the catalogue.
export function fitLegacyStairs(d: StudioDesign, items: Furnishing[]) {
  if (!hasStairs(d)) return items;
  const placed: Furnishing[] = [],
    displaced: Furnishing[] = [];
  for (const f of items) {
    const shape = footprint(f);
    (stairZones(d, f.level).some((zone) => itemsOverlap(shape, zone)) ? displaced : placed).push(f);
  }
  for (const f of displaced) {
    let best: Furnishing | undefined,
      score = Infinity;
    for (const turn of [f.turn, (f.turn + 1) % 4]) {
      for (let x = -d.width / 2; x <= d.width / 2; x += 0.25)
        for (let z = -d.depth / 2; z <= d.depth / 2; z += 0.25) {
          const cost = (x - f.x) ** 2 + (z - f.z) ** 2 + (turn === f.turn ? 0 : 0.5);
          if (cost >= score) continue;
          const candidate = { ...f, x, z, turn };
          if (!furnishedError(d, placed, candidate)) {
            best = candidate;
            score = cost;
          }
        }
    }
    if (best) placed.push(best);
  }
  return placed;
}

export function buildStudio(
  h: HomesteadState,
  d: StudioDesign,
  at: Location,
  feet: Vec3Like,
  items?: Furnishing[],
): string {
  const issue = studioSiteError(h, d, at, feet);
  if (issue) return issue;
  if (needPlan(h, d)) return '请先解锁所选图纸';
  if ((h.studios?.length ?? 0) >= studioLimit) return '建筑数量已达上限';
  const cost = studioCost(d),
    lack = shortages(h.cargo, cost);
  if (lack) return '还缺' + lack;
  const layout = items ?? Array.from({ length: d.floors }, (_, i) => arrange(d, i)).flat();
  if (!validLayout(d, layout)) return '请检查家具位置';
  const missing = craftShortage(h, layout);
  if (missing) return missing;
  if (enclosed(d))
    for (let level = 0; level < d.floors; level++) {
      const error = routeError(d, layout, level);
      if (error) return error;
    }
  const list = (h.studios ??= []);
  let id = 1;
  while (list.some((s) => s.id === id)) id++;
  for (const key of supplies) h.cargo[key] -= cost[key] ?? 0;
  list.push({
    id,
    ...(hasStairs(d) ? { stairs: 1 as const } : {}),
    at: { ...at },
    design: structuredClone(d),
    items: layout.map((i) => ({ ...i })),
  });
  return '';
}
export function dismantle(h: HomesteadState, id: number, feet: Vec3Like) {
  const list = h.studios,
    s = list?.find((t) => t.id === id);
  if (!list || !s || flat(feet, s.at) > reach(h) || Math.abs(feet.y - s.at.y) > 2) return false;
  const cost = studioCost(s.design);
  for (const k of supplies) h.cargo[k] += cost[k] ?? 0;
  remapWater(h,s);
  list.splice(list.indexOf(s), 1);
  return true;
}
// Validate shapes before the other placement systems query their footprints.
export function validateStudioData(h: HomesteadState, cargo: Cargo) {
  if (h.plans !== undefined) {
    if (!Array.isArray(h.plans) || h.plans.length > 3 || new Set(h.plans).size !== h.plans.length)
      return false;
    for (const k of h.plans) {
      if (!own(plans, k)) return false;
      cargo.seed -= plans[k].seeds;
    }
  }
  if (h.studios === undefined) return true;
  if (!Array.isArray(h.studios) || h.studios.length > studioLimit) return false;
  const prior: StudioHouse[] = [];
  for (const s of h.studios) {
    if (
      !record(s) ||
      !int(s.id, 1, studioLimit) ||
      prior.some((p) => p.id === s.id) ||
      studioSiteError({ ...h, pieces: [], tiles: [], studios: prior }, s.design, s.at) ||
      needPlan(h, s.design) ||
      (s.stairs !== undefined && (s.stairs !== 1 || !hasStairs(s.design))) ||
      !validLayout(
        s.design,
        s.items,
        s.stairs === undefined &&
          !s.design.outline &&
          !s.design.dividers &&
          !s.design.stairInset &&
          !s.design.stairForward &&
          !s.design.stairMirror,
      )
    )
      return false;
    const cost = studioCost(s.design);
    for (const k of supplies) cargo[k] -= cost[k] ?? 0;
    prior.push(s);
  }
  return true;
}
