import { neighbours, readCell } from './floorWater';
import type { StudioDesign, StudioHouse } from './studio';
import { controls, type HomeWater } from './homeWater';

export const fittings = {
  pipe: '管段',
  stack: '立管',
  inlet: '地漏',
  valve: '开阀',
  closed: '闭阀',
  filter: '滤芯',
};
export type Fitting = keyof typeof fittings;
export type PipePlan = { manual: boolean[]; tiles: Record<string, Fitting> };
export function validPipes(s: StudioHouse) {
  const net = s.rain?.pipes;
  return (
    net === undefined ||
    (!!net &&
      Array.isArray(net.manual) &&
      net.manual.length === s.design.floors &&
      net.manual.every((b) => typeof b === 'boolean') &&
      !!net.tiles &&
      typeof net.tiles === 'object' &&
      !Array.isArray(net.tiles) &&
      Object.keys(net.tiles).length <= 192 &&
      Object.entries(net.tiles).every(
        ([k, v]) =>
          typeof v === 'string' && Object.hasOwn(fittings, v) && k.length <= 14 && !!readCell(s.design, k),
      ))
  );
}
export function trimPipes(r: HomeWater, next: StudioDesign) {
  const net = r.pipes;
  if (!net) return;
  r.pipes = {
    manual: Array.from({ length: next.floors }, (_, i) => net.manual[i] ?? false),
    tiles: Object.fromEntries(Object.entries(net.tiles).filter(([k]) => readCell(next, k))),
  };
}
export function switchPipes(s: StudioHouse, level: number) {
  const r = controls(s),
    old = r.pipes ?? { tiles: {}, manual: Array(s.design.floors).fill(false) };
  const manual = old.manual.slice();
  manual[level] = !manual[level];
  r.pipes = { ...old, manual };
  return manual[level] ? '已切换手铺 · 地漏须连到立管' : '恢复自动连接 · 手铺图保留';
}
export function layPipe(s: StudioHouse, key: string, tool: Fitting | 'erase') {
  const p = readCell(s.design, key);
  if (!p) return '墙体、楼梯和室外不可铺设';
  const r = controls(s),
    old = r.pipes ?? { tiles: {}, manual: Array(s.design.floors).fill(false) };
  const tiles = { ...old.tiles };
  if (tool === 'erase') delete tiles[key];
  else if (tool === 'valve' && tiles[key] === 'valve') tiles[key] = 'closed';
  else tiles[key] = tool;
  if (Object.keys(tiles).length > 192) return '每宅最多 192 格';
  r.pipes = { ...old, tiles };
  return tool === 'erase' ? '已拆除管件' : '已铺设 · ' + fittings[tiles[key]];
}
export function links(d: StudioDesign, net: PipePlan, key: string) {
  const p = readCell(d, key);
  return p ? neighbours(d, p).filter((n) => net.tiles[n.key]) : [];
}
// Search again after a shared segment saturates. A loop may still have
// another exit. Only the water actually taken consumes pipe capacity.
export function pathToStack(
  d: StudioDesign,
  net: PipePlan,
  source: string,
  used = new Map<string, number>(),
) {
  const room = (k: string) => {
    const part = net.tiles[k];
    return (
      (!part || part === 'closed' ? 0 : part === 'filter' ? 4 : part === 'stack' ? 24 : 12) -
      (used.get(k) ?? 0)
    );
  };
  if (room(source) <= 0) return;
  const queue = [source],
    prev = new Map([[source, '']]);
  for (let i = 0; i < queue.length; i++) {
    const k = queue[i];
    if (net.tiles[k] === 'stack') {
      const path: string[] = [];
      for (let x = k; x; x = prev.get(x)!) path.push(x);
      return { path, limit: Math.min(...path.map(room)) };
    }
    for (const n of links(d, net, k))
      if (!prev.has(n.key) && room(n.key) > 0) {
        prev.set(n.key, k);
        queue.push(n.key);
      }
  }
}
