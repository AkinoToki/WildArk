import { blocksStairs, hasStairs } from './studioStairs';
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
  stove: { name: '铸铁暖炉', w: 1, d: 0.75 },
  cabinet: { name: '餐边柜', w: 1.5, d: 0.75 },
  radio: { name: '唱片机', w: 0.75, d: 0.5 },
};
export type FurnitureKind = keyof typeof furniture;
export interface Furnishing {
  kind: FurnitureKind;
  x: number;
  z: number;
  turn: number;
  level: number;
}
export interface StudioHouse {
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
export function validDesign(d: StudioDesign) {
  return (
    record(d) &&
    d.kitPlan === undefined &&
    own(templates, d.kind) &&
    int(d.seed, 0, 999999) &&
    int(d.width, 4, 10) &&
    int(d.depth, 4, 8) &&
    int(d.floors, 1, enclosed(d) ? 2 : 1) &&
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
    wood: 3 + Math.ceil((d.width * d.depth) / 12) + 2 * (d.floors - 1),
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
export function studioDoor({ design, at }: Pick<StudioHouse, 'design' | 'at'>): Vec3Like {
  const door = roomDoor(design);
  const dx = [0, 1, 0, -1][at.turn],
    dz = [1, 0, -1, 0][at.turn];
  const dist = door.z + 0.85;
  return { x: at.x + dx * dist + dz * door.x, z: at.z + dz * dist - dx * door.x, y: at.y };
}
type Area = { x: number; z: number };
function footprints(d: StudioDesign, at: Location) {
  const areas = [{ at: at as Vec3Like, size: studioSize(d, at.turn) }];
  if (enclosed(d)) areas.push({ at: studioDoor({ design: d, at }), size: { x: 0.77, z: 0.77 } });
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
  const { w, d } = furniture[f.kind];
  return f.turn % 2 ? { w: d, d: w } : { w, d };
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
    !int(f.level, 0, d.floors - 1) ||
    !int(f.turn, 0, 3) ||
    ![f.x, f.z].every((n) => Number.isFinite(n) && Number.isSafeInteger(n * 4))
  )
    return '家具或楼层无效';
  const { w, d: depth } = furnitureSize(f);
  if (!roomContains(d, f.x, f.z, w / 2, depth / 2)) return '家具超出墙边';
  if (!legacy && blocksStairs(d, f.level, f.x, f.z, w / 2, depth / 2)) return '楼梯和平台需要留出通道';
  if ((!f.level || legacy) && f.kind !== 'rug' && blocksDoor(d, f.x, f.z, w / 2, depth / 2))
    return '入口需要留出通道';
  let n = 0;
  for (let i = 0; i < items.length; i++) {
    const other = items[i];
    if (i === omit || other.level !== f.level) continue;
    n++;
    if ((other.kind === 'rug') !== (f.kind === 'rug')) continue;
    const size = furnitureSize(other);
    if (2 * Math.abs(f.x - other.x) < w + size.w && 2 * Math.abs(f.z - other.z) < depth + size.d)
      return '这里已有家具';
  }
  return n >= itemLimit ? '每层最多布置 ' + itemLimit + ' 件' : '';
}
// One reusable furnishing set is part of the building cost. Moving a chair
// never creates field materials. Only the layout is stored in the save.
export function arrange(d: StudioDesign, level = 0, variant = d.seed) {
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
    mirror = !hasStairs(d) && (variant + level) % 2 ? -1 : 1;
  function put(kind: FurnitureKind, x: number, z: number, turn = 0) {
    const f = { kind, x: x * mirror || 0, z, turn: mirror < 0 ? (4 - turn) % 4 : turn, level };
    if (!furnishedError(d, out, f)) out.push(f);
  }
  if (hasStairs(d)) {
    // Orient the sitting area away from the entrance and the bed away from the stair opening.
    if (level) {
      if (a < 2.5 || b < 2.5) put('bed', a - 2.5, b - 0.75, 1);
      else put('bed', a - 2.5, b - 1.25, 2);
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
  return true;
}
// Called only after the original, pre-stair layout has passed validation. Keep
// every unaffected piece fixed. Unplaceable pieces remain available in the catalogue.
export function fitLegacyStairs(d: StudioDesign, items: Furnishing[]) {
  if (!hasStairs(d)) return items;
  const placed: Furnishing[] = [],
    displaced: Furnishing[] = [];
  for (const f of items) {
    const size = furnitureSize(f);
    (blocksStairs(d, f.level, f.x, f.z, size.w / 2, size.d / 2) ? displaced : placed).push(f);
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
  const list = (h.studios ??= []);
  let id = 1;
  while (list.some((s) => s.id === id)) id++;
  for (const key of supplies) h.cargo[key] -= cost[key] ?? 0;
  list.push({
    id,
    ...(hasStairs(d) ? { stairs: 1 as const } : {}),
    at: { ...at },
    design: { ...d },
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
      !validLayout(s.design, s.items, s.stairs === undefined)
    )
      return false;
    const cost = studioCost(s.design);
    for (const k of supplies) cargo[k] -= cost[k] ?? 0;
    prior.push(s);
  }
  return true;
}
