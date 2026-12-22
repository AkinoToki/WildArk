import { flightProgress } from '../sim/airway';
import type { dispatchBoard } from '../sim/distribution';
import { convoyLimit, type NetworkPort, type SupplyRoute } from '../sim/distributionTypes';
import { goods } from '../sim/homestead';
import { TICK_MS } from '../sim/types';

export const flightNo = (id: number) => String(id).padStart(2, '0');
export const countdown = (ticks: number) => (ticks * TICK_MS / 1000).toFixed(1) + ' s';
type Board = ReturnType<typeof dispatchBoard>;

export function queueLabel(board: Board, id: number) {
  const place = board.queue.indexOf(id) + 1;
  return place > board.free ? '候发 ' + (place - board.free) : '';
}

// This is a paused view. All times refer to actual outstanding manifests,
// never to a promise that a particular shipment will still win that slot.
export function dispatchStrip(routes: SupplyRoute[], ports: NetworkPort[], board: Board, watched?: number) {
  if (!routes.length) return '';
  const list = new Map(ports.map((p) => [p.id, p]));
  const active = routes.filter((r) => r.flight)
    .sort((a,b) => (a.flight!.duration - a.flight!.elapsed) - (b.flight!.duration - b.flight!.elapsed));
  const follow = (r: SupplyRoute) => `data-net="watch" data-id="${r.id}" aria-pressed="${watched === r.id}"`;
  const lanes = active.map((r) => {
    const f = r.flight!, a = list.get(r.from)!, b = list.get(r.to)!;
    const { phase, ratio, remaining } = flightProgress(a.at, b.at, f);
    return `<button ${follow(r)} title="${watched === r.id ? '取消追踪' : '追踪'} · ${a.name} → ${b.name}">
      <span><b>${flightNo(r.id)}</b> ${goods[r.item]} ×${f.amount}</span>
      <span>${phase} · 余 <strong>${countdown(remaining)}</strong></span>
      <i style="width:${ratio * 100}%"></i></button>`;
  });
  while (lanes.length < convoyLimit) lanes.push('<span class="nw-idle">空闲机位</span>');
  const waiting = board.queue.slice(board.free).map((id) => {
    const r = routes.find((route) => route.id === id)!;
    return `<button ${follow(r)} title="追踪候发线路 ${id}">${flightNo(id)} ${goods[r.item]}</button>`;
  });
  const release = !board.free ? '下一空位 ' + countdown(board.release) : board.free + ' 架空闲';
  return `<div class="nw-fleet">
    <div class="nw-manifests">${lanes.join('')}</div>
    <div class="nw-queue"><b>${release}</b>
    ${waiting.length ? '候发顺序　' + waiting.join('<span>›</span>') : '无排队'}
    ${watched ? `<button data-net="watch" data-id="${watched}" class="nw-clear">取消追踪 ${flightNo(watched)} ×</button>` :
      '<small>点运单追踪</small>'}</div></div>`;
}
