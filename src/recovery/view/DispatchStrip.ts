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

// Estimate only from occupied slots. Anything beyond this wave depends
// on new senders, fresh bids and flight durations that do not exist yet.
export function queueReading(board: Board, id: number) {
  const slot = board.queue.indexOf(id) - board.free;
  const release = slot >= 0 ? board.releases[slot] : undefined;
  const estimate = release === undefined ? '' : '约 ' + countdown(release);
  const loan = board.loans.get(id);
  const turn = board.repaid.has(id) ? 'due' : loan !== undefined ? 'relief' : '';
  const reason = turn === 'due' ? '补位' : turn === 'relief' ?
    ['', '', '补缺', '久缺', '断料', '腾仓'][board.reports.get(id)?.rank ?? 0] : '';
  const detail = [reason, estimate].filter(Boolean).join(' · ') || '等待下一轮';
  const note = loan !== undefined ? `${reason}优先，${flightNo(loan)} 同级补位` :
    turn === 'due' ? '上次让行，同级优先补位' : '顺序发运';
  return { turn, reason, estimate, detail, note };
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
    const q = queueReading(board, id);
    const caption = `${flightNo(id)} ${goods[r.item]}`;
    return `<button ${follow(r)} data-turn="${q.turn}" title="${q.note} · 按当前在途班次估计，调度可能变化"
      aria-label="追踪 ${caption}，${q.note}，${q.estimate || '等待下一轮'}">${caption}${q.reason ? ' ' + q.reason : ''}${q.estimate ? ` <em>${q.estimate}</em>` : ''}</button>`;
  });
  const release = !board.free ? '下一空位 ' + countdown(board.release) : board.free + ' 架空闲';
  return `<div class="nw-fleet">
    <div class="nw-manifests">${lanes.join('')}</div>
    <div class="nw-queue"><b>${release}</b>
    ${waiting.length ? '候发顺序　' + waiting.join('<span>›</span>') : '无排队'}
    ${watched ? `<button data-net="watch" data-id="${watched}" class="nw-clear">取消追踪 ${flightNo(watched)} ×</button>` :
      '<small>点运单追踪</small>'}</div></div>`;
}
