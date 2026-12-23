import { pruneKitRooms } from './kitRoom';
import { studioConflict } from './studio';
import spec from '../../../data/recovery/architecture.json';
import {
  exclusions,
  flat,
  halfSize,
  siteError,
  supplies,
  shortages,
  reach,
  type Cargo,
  type Location,
  type HomesteadState,
} from './homestead';
import type { Vec3Like } from './types';
import { freightUsesCamp } from './freight';
import { span, levelHeight, stairHalfWidth, approachEnd } from './stairLayout';
export { span, levelHeight, stairRun, stairRise, stairStart, stairEnd, landingDepth } from './stairLayout';

export type Part = keyof typeof spec;
export type Side = 'wall' | 'door' | 'window';
export type Roof = 'roof' | 'terrace';
export const parts = Object.keys(spec) as Part[];
export const fittings: Record<Part, { name: string; hint: string; cost: Partial<Cargo> }> = spec;
export const tileLimit = 32;
export type Level = 0 | 1;
export interface Storey {
  sides: (Side | null)[];
  roof: Roof | null;
  ridge: number;
}
export interface Tile extends Storey {
  id: number;
  at: Location;
  // Both fields were absent in S5. The terrace itself is the upper floor.
  upper?: Storey;
  stairs?: number | null;
}
export function builtTiles(h: HomesteadState): Tile[] {
  return h.tiles ?? [];
}
export function campPorts(h: HomesteadState) {
  const ports: { id: number; at: Location; name: string }[] = [];
  for (const p of h.pieces)
    if (p.kind === 'shelter' && p.at) ports.push({ id: p.id, at: p.at, name: '木屋 ' + p.id });
  for (const t of builtTiles(h))
    if (t.roof && t.sides.includes('door')) {
      ports.push({
        id: 100 + t.id,
        at: { ...t.at, turn: t.sides.indexOf('door'), y: t.at.y + 0.16 },
        name: '自建屋 ' + t.id,
      });
    }
  return ports;
}
export function components(t: Tile) {
  const list: { kind: Part; turn: number; level: Level }[] = [{ kind: 'base', turn: t.at.turn, level: 0 }];
  function append(floor: Storey, level: Level) {
    floor.sides.forEach((kind, turn) => {
      if (kind) list.push({ kind, turn, level });
    });
    if (floor.roof) list.push({ kind: floor.roof, turn: floor.ridge, level });
  }
  append(t, 0);
  if (t.stairs != null) list.push({ kind: 'stairs', turn: t.stairs, level: 0 });
  if (t.upper) append(t.upper, 1);
  return list;
}
const axes = [
  [0, 1],
  [1, 0],
  [0, -1],
  [-1, 0],
];
const orient = (i: number) => Number.isInteger(i) && i >= 0 && i <= 3;
export const isSide = (k: Part) => k === 'wall' || k === 'door' || k === 'window';
export function neighbor(t: Tile, turn: number) {
  const [dx, dz] = axes[turn];
  return { ...t.at, x: t.at.x + dx * span, z: t.at.z + dz * span, turn };
}
export function snapBase(h: HomesteadState, x: number, z: number, y: number) {
  let best = 1.22,
    at = { x: Math.round(x * 4) / 4, z: Math.round(z * 4) / 4, y, turn: 0 };
  for (const t of builtTiles(h)) {
    if (Math.abs(t.at.y - y) > 2) continue;
    for (let i = 0; i < 4; i++) {
      const next = neighbor(t, i),
        dist = Math.hypot(next.x - x, next.z - z);
      if (dist < best) {
        at = next;
        best = dist;
      }
    }
  }
  return at;
}
export function atTile(h: HomesteadState, x: number, z: number) {
  return builtTiles(h).find((t) => Math.abs(t.at.x - x) <= span / 2 && Math.abs(t.at.z - z) <= span / 2);
}
export function edgeFor(t: Tile, x: number, z: number) {
  const dx = x - t.at.x,
    dz = z - t.at.z;
  return Math.abs(dx) > Math.abs(dz) ? (dx > 0 ? 1 : 3) : dz > 0 ? 0 : 2;
}
interface Area {
  x: number;
  z: number;
  hx: number;
  hz: number;
}
function stairArea(at: Location, turn: number): Area {
  const [dx, dz] = axes[turn];
  const half = (approachEnd - span / 2) / 2;
  return {
    x: at.x + dx * (span / 2 + half),
    z: at.z + dz * (span / 2 + half),
    hx: dx ? half : stairHalfWidth,
    hz: dz ? half : stairHalfWidth,
  };
}

function overlaps(a: Area, b: { x: number; z: number }, hx: number, hz: number) {
  return Math.abs(a.x - b.x) < a.hx + hx && Math.abs(a.z - b.z) < a.hz + hz;
}

/** Called during ordinary placement and while checking a save, before all
 * imported tile records can be trusted. Keep the lower landing free too. */
export function stairConflict(h: HomesteadState, at: Location, size: { x: number; z: number }) {
  if (!Array.isArray(h.tiles)) return false;
  return h.tiles.some(
    (t) =>
      t?.at &&
      t.stairs != null &&
      orient(t.stairs) &&
      overlaps(stairArea(t.at, t.stairs), at, size.x, size.z),
  );
}

function stairError(h: HomesteadState, tile: Tile): string {
  const turn = tile.stairs!;
  if (tile.roof !== 'terrace') return '先给一层安装平顶露台';
  if (tile.sides[turn] === 'door') return '楼梯会挡住一层门框，请按 R 换边';
  if (tile.upper?.sides[turn] && tile.upper.sides[turn] !== 'door') return '二层梯口需留空或安装门框';
  const a = stairArea(tile.at, turn);
  if (studioConflict(h,a,{x:a.hx,z:a.hz})) return '请避开图纸建筑和门前通道';
  if (a.x - a.hx < -48 || a.x + a.hx > 192 || Math.abs(a.z) + a.hz > 48) return '楼梯超出施工范围';
  for (const [x, z, w, d, name] of exclusions) {
    if (overlaps(a, { x, z }, w, d)) return name + '需保留通道';
  }
  for (const piece of h.pieces)
    if (piece.at) {
      const size = halfSize(piece.kind, piece.at.turn);
      if (overlaps(a, piece.at, size.x, size.z)) return '请先移开楼梯和落脚处的设施';
    }
  for (const other of builtTiles(h)) {
    if (other.id === tile.id) continue;
    if (overlaps(a, other.at, span / 2, span / 2)) return '请为楼梯留出六米空地';
    if (other.stairs != null) {
      const b = stairArea(other.at, other.stairs);
      if (overlaps(a, b, b.hx, b.hz)) return '两段楼梯或落脚处相交';
    }
  }
  return '';
}

function sharedWall(tiles: Tile[], t: Tile, turn: number, level: Level) {
  const n = neighbor(t, turn);
  return tiles.some(
    (b) => b.id !== t.id && b.at.x === n.x && b.at.z === n.z && (level ? b.upper : b)?.sides[(turn + 2) % 4],
  );
}
function unsupported(floor: Storey) {
  return floor.roof != null && floor.sides.filter(Boolean).length < 2;
}
function empty(floor: Storey) {
  return !floor.roof && !floor.sides.some(Boolean);
}

// Flood the ground floor from open exterior edges, and the upper floor from
// landings. Adjacent terraces may share a staircase if both edges are open.
function reachable(tiles: Tile[], level: Level) {
  const key = (at: Location) => at.x + ',' + at.z;
  const grid = new Map(tiles.map((t) => [key(t.at), t]));
  const connected = new Set<Tile>();
  const link = (t: Tile, i: number) => grid.get(key(neighbor(t, i)));
  const open = (t: Tile, i: number) => {
    const side = (level ? t.upper : t)?.sides[i];
    return (!side || side === 'door') && (level === 1 || t.stairs !== i);
  };
  for (const t of tiles) {
    if (level ? t.stairs != null && open(t, t.stairs) : axes.some((_, i) => open(t, i) && !link(t, i)))
      connected.add(t);
  }
  for (const t of connected)
    for (let i = 0; i < axes.length; i++) {
      if (!open(t, i)) continue;
      const other = link(t, i);
      if (!other || !open(other, (i + 2) % 4)) continue;
      if (level && (other.roof !== 'terrace' || Math.abs(other.at.y - t.at.y) > 0.12)) continue;
      connected.add(other);
    }
  return connected;
}
function routesError(tiles: Tile[]) {
  if (reachable(tiles, 0).size < tiles.length) return '需要留出入口，请改用门框';
  if (tiles.some((t) => t.upper)) {
    const accessible = reachable(tiles, 1);
    if (tiles.some((t) => t.upper && !accessible.has(t))) return '请保留一条从楼梯通往二层的路线';
  }
  return '';
}
function blankFloor(): Storey {
  return { sides: [null, null, null, null], roof: null, ridge: 0 };
}
function blankTile(id: number, at: Location): Tile {
  return { id, at: { ...at }, ...blankFloor() };
}
export interface KitAction {
  kind: Part;
  at: Location;
  level?: Level;
  remove?: boolean;
}
function applyPart(tile: Tile, op: KitAction) {
  const { at, kind, remove, level } = op;
  if (kind === 'stairs') {
    if (remove) delete tile.stairs;
    else tile.stairs = at.turn;
    return;
  }
  const floor = level ? (tile.upper ??= blankFloor()) : tile;
  if (isSide(kind)) floor.sides[at.turn] = remove ? null : kind;
  else {
    floor.roof = remove ? null : (kind as Roof);
    floor.ridge = remove ? 0 : at.turn;
  }
  if (level && empty(floor)) delete tile.upper;
}

export function kitError(h: HomesteadState, op: KitAction, feet: Vec3Like): string {
  const { at, kind, remove, level = 0 } = op;
  if (!parts.includes(kind) || !orient(at.turn) || (level !== 0 && level !== 1)) return '无效构件';
  if (level && (kind === 'base' || kind === 'stairs')) return '地基与楼梯请在一层安装';
  const tiles = builtTiles(h);
  if (kind === 'base' && !remove) {
    if (tiles.length >= tileLimit) return '地基数量已满';
    const reason = siteError(h, 'base', at, feet);
    if (reason) return reason;
    if (tiles.length >= 4 && routesError([...tiles, blankTile(0, at)])) return '四面封闭，请先留出入口';
  } else {
    const tile = tiles.find((t) => t.at.x === at.x && t.at.z === at.z && t.at.y === at.y);
    if (!tile) return '先选一块地基，再安装构件';
    const height = feet.y - at.y;
    if (flat(at, feet) > reach(h) || height < -2 || height > (level || kind === 'stairs' ? 4.8 : 2))
      return '请靠近地基后操作';
    if (level && tile.roof !== 'terrace') return '先给一层安装平顶露台';
    const side = isSide(kind),
      floor = level ? (tile.upper ?? blankFloor()) : tile;
    const inside = Math.abs(feet.x - at.x) < 2.14 && Math.abs(feet.z - at.z) < 2.14;
    if (kind === 'stairs') {
      if (remove ? tile.stairs !== at.turn : tile.stairs != null) return remove ? '此边没有楼梯' : '已有楼梯';
      if (overlaps(stairArea(at, at.turn), feet, 0.42, 0.42)) return '请离开楼梯和落脚处再操作';
      if (remove && height > 2.3) return '请先下楼再拆除楼梯';
    } else if (remove) {
      if (kind === 'base') {
        if (!empty(tile) || tile.stairs != null || tile.upper) return '请先拆除屋顶与墙体';
        if (inside) return '请先离开地基';
      } else if (side) {
        if (floor.sides[at.turn] !== kind) return '该边没有这个构件';
      } else {
        if (floor.roof !== kind) return '该地基尚未封顶';
        if (!level && (tile.stairs != null || tile.upper)) return '请先拆除二层构件与楼梯';
        if (inside && height >= 2.4 + level * levelHeight) return '请先离开屋顶';
      }
      if (!level && (kind === 'door' || !side) && freightUsesCamp(h, 100 + tile.id))
        return '请先收货、清空营地仓库并移除关联货运线路';
    } else if (side) {
      if (floor.sides[at.turn] || sharedWall(tiles, tile, at.turn, level)) return '此边已有墙体，右键可拆除';
      const [dx, dz] = axes[at.turn];
      if (
        height + 2.03 > level * levelHeight + 0.16 &&
        height < level * levelHeight + 2.66 &&
        Math.abs(feet.x - at.x - dx * 1.68) < (dx ? 0.55 : 2.1) &&
        Math.abs(feet.z - at.z - dz * 1.68) < (dz ? 0.55 : 2.1)
      )
        return '请离开墙体位置';
      if (!level && kind === 'door' && freightUsesCamp(h, 100 + tile.id))
        return '营地有存货或货运线路，暂不能调整出入口';
    } else {
      if (floor.roof) return '已有屋顶，右键可拆除';
      if (inside && height + 2.04 >= 2.66 + level * levelHeight) return '请先离开屋顶施工位置';
    }

    const next: Tile = { ...tile, sides: [...tile.sides] };
    if (tile.upper) next.upper = { ...tile.upper, sides: [...tile.upper.sides] };
    if (kind !== 'base') applyPart(next, op);
    if (unsupported(next) || (next.upper && unsupported(next.upper))) {
      return remove ? '屋顶需要两面支撑，请先拆屋顶' : '请先在同一地基装两面墙体，门窗也可承重';
    }
    if (next.stairs != null) {
      const reason = stairError(h, next);
      if (reason) return reason;
    }
    const result =
      kind === 'base' ? tiles.filter((t) => t !== tile) : tiles.map((t) => (t === tile ? next : t));
    const reason = routesError(result);
    if (reason) return reason;
    if (remove) return '';
  }
  const lack = shortages(h.cargo, fittings[kind].cost);
  return lack ? '还缺' + lack : '';
}
function pay(c: Cargo, k: Part, n: number) {
  for (const key of supplies) c[key] += n * (fittings[k].cost[key] ?? 0);
}
export function editKit(h: HomesteadState, op: KitAction, feet: Vec3Like) {
  const error = kitError(h, op, feet);
  if (error) return error;
  const { at, kind, remove } = op,
    list = (h.tiles ??= []);
  pay(h.cargo, kind, remove ? 1 : -1);
  if (kind === 'base' && !remove) {
    let id = 1;
    while (list.some((t) => t.id === id)) id++;
    list.push(blankTile(id, at));
  } else {
    const idx = list.findIndex((t) => t.at.x === at.x && t.at.z === at.z);
    if (kind === 'base') list.splice(idx, 1);
    else applyPart(list[idx], op);
  }
  pruneKitRooms(h);
  return '';
}

function validStorey(floor: Storey) {
  return (
    floor &&
    Array.isArray(floor.sides) &&
    floor.sides.length === 4 &&
    floor.sides.every((k) => k === null || isSide(k)) &&
    orient(floor.ridge) &&
    ['roof', 'terrace', null].includes(floor.roof) &&
    (floor.roof !== null || floor.ridge === 0) &&
    !unsupported(floor)
  );
}
export function validateArchitecture(h: HomesteadState, cargo: Cargo) {
  if (h.tiles === undefined) return true;
  if (!Array.isArray(h.tiles) || h.tiles.length > tileLimit) return false;
  const prior: Tile[] = [];
  for (const t of h.tiles) {
    if (
      !t ||
      typeof t !== 'object' ||
      !Number.isInteger(t.id) ||
      t.id < 1 ||
      t.id > tileLimit ||
      prior.some((p) => p.id === t.id) ||
      !t.at ||
      siteError({ ...h, tiles: prior }, 'base', t.at) ||
      !validStorey(t) ||
      t.sides.some((s, i) => s && sharedWall(prior, t, i, 0)) ||
      (t.stairs != null && !orient(t.stairs))
    )
      return false;
    if (
      t.upper !== undefined &&
      (t.roof !== 'terrace' ||
        !validStorey(t.upper) ||
        empty(t.upper) ||
        Object.keys(t.upper).some((key) => !['sides', 'roof', 'ridge'].includes(key)) ||
        t.upper.sides.some((s, i) => s && sharedWall(prior, t, i, 1)))
    )
      return false;
    prior.push(t);
  }
  if (prior.some((t) => t.stairs != null && stairError(h, t)) || routesError(prior)) return false;
  for (const tile of prior) for (const c of components(tile)) pay(cargo, c.kind, -1);
  return true;
}
