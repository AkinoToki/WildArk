import spec from '../../../data/recovery/architecture.json';
import {
  flat,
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

export type Part = keyof typeof spec;
export type Side = 'wall' | 'door' | 'window';
export type Roof = 'roof' | 'terrace';
export const parts = Object.keys(spec) as Part[];
export const fittings: Record<Part, { name: string; hint: string; cost: Partial<Cargo> }> = spec;
export const span = 3.5,
  tileLimit = 32;
export interface Tile {
  id: number;
  at: Location;
  sides: (Side | null)[];
  roof: Roof | null;
  ridge: number;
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
  const list: { kind: Part; turn: number }[] = [{ kind: 'base', turn: t.at.turn }];
  t.sides.forEach((kind, turn) => {
    if (kind) list.push({ kind, turn });
  });
  if (t.roof) list.push({ kind: t.roof, turn: t.ridge });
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
function sharedWall(h: HomesteadState, t: Tile, turn: number) {
  const n = neighbor(t, turn);
  return builtTiles(h).some((b) => b !== t && b.at.x === n.x && b.at.z === n.z && b.sides[(turn + 2) % 4]);
}
function unsupported(t: Tile) {
  return t.roof && t.sides.filter(Boolean).length < 2;
}
// Flood from the perimeter. A free edge on one tile can be a solid wall
// on its neighbour, so per-tile checks alone can strand an entire row.
function allRoomsReachOutside(tiles: Tile[]) {
  const key = (at: Location) => at.x + ',' + at.z;
  const grid = new Map(tiles.map((t) => [key(t.at), t]));
  const connected = new Set<Tile>();
  const open = (side: Side | null) => !side || side === 'door';
  const link = (t: Tile, i: number) => grid.get(key(neighbor(t, i)));
  for (const tile of tiles) {
    if (tile.sides.some((side, i) => open(side) && !link(tile, i))) connected.add(tile);
  }
  // Set iteration includes newly reached rooms.
  for (const tile of connected)
    tile.sides.forEach((side, i) => {
      if (!open(side)) return;
      const other = link(tile, i);
      if (other && open(other.sides[(i + 2) % 4])) connected.add(other);
    });
  return connected.size === tiles.length;
}
function blankTile(id: number, at: Location): Tile {
  return { id, at: { ...at }, sides: [null, null, null, null], roof: null, ridge: 0 };
}
export interface KitAction {
  kind: Part;
  at: Location;
  remove?: boolean;
}
export function kitError(h: HomesteadState, op: KitAction, feet: Vec3Like): string {
  const { at, kind, remove } = op;
  if (!parts.includes(kind) || !orient(at.turn)) return '无效构件';
  const tiles = builtTiles(h);
  if (kind === 'base' && !remove) {
    if (tiles.length >= tileLimit) return '地基数量已满';
    const reason = siteError(h, 'base', at, feet);
    if (reason) return reason;
    if (tiles.length >= 4 && !allRoomsReachOutside([...tiles, blankTile(0, at)]))
      return '四面封闭，请先留出入口';
  } else {
    const tile = tiles.find((t) => t.at.x === at.x && t.at.z === at.z && t.at.y === at.y);
    if (!tile) return '先选一块地基，再安装构件';
    if (flat(at, feet) > reach(h) || Math.abs(at.y - feet.y) > 2) return '请靠近地基后操作';
    const side = isSide(kind);
    const next = { ...tile, sides: [...tile.sides] };
    if (remove) {
      if (kind === 'base') {
        if (tile.roof || tile.sides.some(Boolean)) return '请先拆除屋顶与墙体';
        if (Math.abs(feet.x - at.x) < 2.1 && Math.abs(feet.z - at.z) < 2.1) return '请先离开地基';
      } else if (side) {
        if (tile.sides[at.turn] !== kind) return '该边没有这个构件';
        next.sides[at.turn] = null;
        if (unsupported(next)) return '屋顶需要两面支撑，请先拆屋顶';
      } else {
        if (tile.roof !== kind) return '该地基尚未封顶';
        next.roof = null;
      }
      if ((kind === 'door' || !side) && freightUsesCamp(h, 100 + tile.id)) return '请先结束此处货运并收货';
      return '';
    }
    if (side) {
      if (tile.sides[at.turn] || sharedWall(h, tile, at.turn)) return '此边已有墙体，右键可拆除';
      const [dx, dz] = axes[at.turn];
      if (
        Math.abs(feet.x - at.x - dx * 1.68) < (dx ? 0.55 : 2.1) &&
        Math.abs(feet.z - at.z - dz * 1.68) < (dz ? 0.55 : 2.1)
      )
        return '请离开墙体位置';
      next.sides[at.turn] = kind as Side;
      if (!allRoomsReachOutside(tiles.map((t) => (t === tile ? next : t))))
        return '需要留出入口，请改用门框';
      if (kind === 'door' && freightUsesCamp(h, 100 + tile.id)) return '货运中暂不能调整出入口';
    } else {
      if (tile.roof) return '已有屋顶，右键可拆除';
      next.roof = kind as Roof;
      if (unsupported(next)) return '请先在同一地基装两面墙体，门窗也可承重';
    }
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
    const idx = list.findIndex((t) => t.at.x === at.x && t.at.z === at.z),
      tile = list[idx];
    if (kind === 'base') list.splice(idx, 1);
    else if (isSide(kind)) tile.sides[at.turn] = remove ? null : (kind as Side);
    else {
      tile.roof = remove ? null : (kind as Roof);
      tile.ridge = remove ? 0 : at.turn;
    }
  }
  return '';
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
      !Array.isArray(t.sides) ||
      t.sides.length !== 4 ||
      !t.sides.every((k) => k === null || isSide(k)) ||
      !orient(t.ridge) ||
      !['roof', 'terrace', null].includes(t.roof) ||
      (!t.roof && t.ridge !== 0) ||
      unsupported(t) ||
      t.sides.some((s, i) => s && sharedWall({ ...h, tiles: prior }, t, i))
    )
      return false;
    for (const c of components(t)) pay(cargo, c.kind, -1);
    prior.push(t);
  }
  return allRoomsReachOutside(prior);
}
