import { dispatchBoard, distributionPorts } from '../sim/distribution';
import { flightProgress, routePosition } from '../sim/airway';
import type { SupplyRoute } from '../sim/distributionTypes';
import { goods } from '../sim/homestead';
import type { RecoverySnapshot } from '../sim/types';
import { countdown, flightNo, queueLabel, queueReading } from './DispatchStrip';

const write = (node: Element, value: string) => {
  if (node.textContent !== value) node.textContent = value;
};

// A north-up strip map. All geometry is bounded by the same projected
// waypoints as the real flight, including the sheltered street approach.
export function flightReading(s: RecoverySnapshot, route: SupplyRoute) {
  const ports = distributionPorts(s), flight = route.flight;
  const board = flight ? undefined : dispatchBoard(s, ports);
  const info = board?.reports.get(route.id);
  const queued = board && queueLabel(board, route.id);
  const src = ports.find((p) => p.id === route.from);
  const dst = ports.find((p) => p.id === route.to);
  if (!src || !dst) return;
  const active = flight && flightProgress(src.at, dst.at, flight);
  const pending = !flight && route.auto && route.auto.sources.length > 1 &&
    (!route.delivered || info?.ready || info?.blocked);
  const path = (t: number) => routePosition(src.at, dst.at, route.via, t);
  const points = [path(0), path(.08), ...route.via, path(.92), path(1)];
  const xs = points.map((p) => p.x), zs = points.map((p) => p.z);
  const left = Math.min(...xs), top = Math.min(...zs);
  const w = Math.max(...xs) - left, h = Math.max(...zs) - top;
  const scale = Math.min(210 / Math.max(1, w), 38 / Math.max(1, h));
  const project = (p: { x: number; z: number }) =>
    (120 + (p.x - left - w / 2) * scale).toFixed(1) + ' ' + (28 + (p.z - top - h / 2) * scale).toFixed(1);
  const completed = !flight && route.delivered > 0 && !info?.ready;
  const ratio = active?.ratio ?? (completed ? 1 : 0);
  const name = pending ? '候选仓 ×' + route.auto!.sources.length : completed ? '上趟 ' + src.name : src.name;
  const label = active ? active.phase + ' · 余 ' + countdown(active.remaining) :
    queued && board ? queued + ' · ' + queueReading(board, route.id).detail :
    completed && (!route.repeat || info?.status === '目标已满足') ? '已送达' : info?.status ?? '';
  return {
    caption: flightNo(route.id) + '　' + goods[route.item] + (flight ? ' ×' + flight.amount : ''),
    stops: name + ' → ' + dst.name, label, ratio, queued: !!queued,
    points: points.map(project).join(' '), from: project(points[0]), to: project(points.at(-1)!),
    at: project(path(ratio)), visible: !pending,
  };
}

export class FlightWatch {
  readonly node = document.createElement('aside');
  private last?: SupplyRoute;
  private tick = -1;
  private readonly path: SVGPolylineElement;
  private readonly markers: NodeListOf<SVGGElement>;
  private readonly fields: NodeListOf<HTMLElement>;
  private readonly bar: HTMLElement;

  constructor() {
    this.node.className = 'wa-flight-watch';
    this.node.hidden = true;
    this.node.innerHTML = `<header><b></b><strong></strong></header><div></div>
      <svg viewBox="0 0 240 56" aria-hidden="true">
        <polyline fill="none" stroke="#87eedc" stroke-width="1.8" stroke-dasharray="4 3"/>
        <g><rect x="-4" y="-4" width="8" height="8" fill="#83ffdb"/></g>
        <g><circle r="5" stroke-width="2" stroke="white" fill="#172e30"/></g>
        <g><circle r="8" stroke="#fae638" fill="#ffdc0036"/><circle r="4" fill="#ffe119"/></g>
      </svg><i></i><footer><span></span>Shift + L　调度</footer>`;
    this.fields = this.node.querySelectorAll('b,strong,div,span');
    this.path = this.node.querySelector('polyline')!;
    this.markers = this.node.querySelectorAll('g');
    this.bar = this.node.querySelector('i')!;
  }

  update(s: RecoverySnapshot, r?: SupplyRoute) {
    if (!r) {
      this.node.hidden = true;
      this.last = undefined;
      return;
    }
    if (r === this.last && s.header.tick === this.tick) return;
    this.last = r;
    this.tick = s.header.tick;
    const view = flightReading(s, r);
    this.node.hidden = !view;
    if (!view) return;
    this.node.classList.toggle('waiting', view.queued);
    write(this.fields[0], view.caption);
    write(this.fields[1], view.label);
    write(this.fields[2], view.stops);
    write(this.fields[3], '累计送达 ' + r.delivered + ' 件');
    this.bar.style.width = (100 * view.ratio) + '%';
    this.path.ownerSVGElement!.style.display = view.visible ? '' : 'none';
    if (this.path.getAttribute('points') !== view.points) this.path.setAttribute('points', view.points);
    [view.from, view.to, view.at].forEach((pt, i) => this.markers[i].setAttribute('transform', 'translate(' + pt + ')'));
  }
}
