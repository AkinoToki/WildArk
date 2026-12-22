import { receiving, reservedInbound, reserveFor } from '../sim/autoSupply';
import { dispatchBoard } from '../sim/distribution';
import { storageLimit, type NetworkPort, type SupplyRoute } from '../sim/distributionTypes';
import { goods, type Supply } from '../sim/homestead';
import type { RecoverySnapshot } from '../sim/types';

export const lenses = { all: '全网', stock: '可取', free: '空位', need: '待补', jam: '堵点' };
export type Lens = keyof typeof lenses;
export interface PortReading {
  stock: number;
  inbound: number;
  free: number;
  need: number;
  keep: number;
  issue: string;
  match: boolean;
  badge: string;
  hint: string;
}
export interface Survey {
  item: Supply;
  lens: Lens;
  readings: Map<string, PortReading>;
  // Only a dispatchable leg has an origin. A waiting order has candidates.
  origins: Map<number, string>;
  stock: number;
  inbound: number;
  need: number;
  free: number;
  matching: number;
}

/** A paused snapshot. Incoming manifests reserve slots, not withdrawable stock.
 * Multiple orders targeting the same stock level describe a maximum, not a sum. */
export function surveyNetwork(s: RecoverySnapshot, ports: NetworkPort[], item: Supply, lens: Lens, board = dispatchBoard(s, ports)): Survey {
  const routes = s.homestead?.distribution?.routes ?? [];
  const readings = new Map<string, PortReading>();
  const result: Survey = { item, lens, readings, origins: new Map(), stock: 0, inbound: 0, need: 0, free: 0, matching: 0 };
  const jams = new Map<string, string>();
  const byId = new Map(ports.map((p) => [p.id, p]));
  for (const r of routes) {
    if (!r.enabled || r.flight) continue;
    const diagnosis = board.reports.get(r.id)!;
    const jam = byId.get(r.to)?.backpressure;
    if (r.item === item && r.auto?.strategy === 'flow' && jam && diagnosis.status === jam) jams.set(r.to, jam);
    const block = diagnosis.blocked;
    if (r.auto && diagnosis.source && !block) result.origins.set(r.id, diagnosis.source);
    if (block && (block.item === item || r.item === item))
      jams.set(diagnosis.source ?? r.from, byId.get(diagnosis.source ?? r.from)?.kind === 'output'
        ? '成品仓已满 · 可分流' : goods[block.item] + '缺 ' + block.shortage + ' 格');
  }
  for (const p of ports) {
    const stock = p.stock[item] ?? 0;
    const inbound = reservedInbound(routes, p.id, item);
    const canReceive = p.kind === 'store' || (p.kind === 'mill' && item === 'ore');
    const free = canReceive && !p.blocked ? Math.max(0, storageLimit - stock - inbound) : 0;
    const keep = reserveFor(routes, p.id, item);
    let need = 0;
    for (const r of routes) {
      if (!r.enabled || r.to !== p.id || r.item !== item || (!r.repeat && r.flight)) continue;
      const remaining = receiving(routes, p, r, r.filling).demand;
      need = Math.max(need, r.repeat ? remaining : Math.min(r.batch, remaining));
    }
    const applicable = canReceive || (p.kind === 'output' && (item === 'metal' || item === 'brick'));
    const issue = jams.get(p.id) || (applicable && p.blocked) || (canReceive && !free ? '已满' : '');
    const match = { all: true, stock: p.kind !== 'output' && stock > 0, free: free > 0, need: need > 0, jam: !!issue }[lens];
    const badge = lens === 'free' ? '空' + free : lens === 'stock' ? '存' + stock :
      issue ? (issue === '已满' ? '满' : '阻') : need ? '缺' + need :
      inbound ? '途' + inbound : stock ? '存' + stock : '';
    const hint = `${goods[item]} · 现有 ${stock} · 在途 ${inbound} · ${canReceive ? '空位 ' + free : applicable ? '成品口' : '不接收此物资'}` +
      (need ? ' · 待补 ' + need : '') + (keep ? ' · 留存 ' + keep : '') + (issue ? ' · ' + issue : '');
    readings.set(p.id, { stock, inbound, free, keep, need, issue, match, badge, hint });
    result.stock += stock;
    result.inbound += inbound;
    result.need += need;
    result.free += free;
    if (match) result.matching++;
  }
  return result;
}

export function surveyBar(view: Survey) {
  const { item, stock, inbound, need, free, matching, lens } = view;
  const choices = (Object.keys(lenses) as Lens[]).map((key, i) =>
    `<button data-net="lens" data-id="${i}" aria-pressed="${key === lens}">${lenses[key]}</button>`).join('');
  return `<div class="nw-survey-top">
    <strong>${goods[item]}</strong>
    <span>现有 <b>${stock}</b></span><span>在途 <b>${inbound}</b></span>
    <span class="${need ? 'nw-short' : ''}">待补 <b>${need}</b></span><span>空位 <b>${free}</b></span>
  </div><div class="nw-lenses" role="group" aria-label="地图筛选">${choices}
    <small role="status">${matching ? (lens === 'all' ? '共 ' : '匹配 ') + matching + ' 站' : '暂无匹配站点'}</small></div>`;
}

export function routeInLens(r: SupplyRoute, view: Survey) {
  if (view.lens === 'all') return true;
  if (r.item !== view.item) return false;
  const matches = (id: string) => view.readings.get(id)?.match;
  return !!(matches(r.to) || (r.flight ? [r.from] : r.auto?.sources ?? [r.from]).some(matches));
}
