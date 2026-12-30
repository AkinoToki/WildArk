import {
  collectFreight,
  dispatchFreight,
  freightCollectionError,
  freightContracts,
  freightError,
  freightLimit,
  freightPorts,
  freightPosition,
  freightQuote,
  freightTrips,
  stopFreight,
  type FreightPort,
  type FreightQuote,
  type FreightTrip,
} from '../sim/freight';
import type { RegionId } from '../../world/WorldRegistry';
import { portFeet } from '../world/RegionalSites';
import { describe, flat, goods, supplies, within, type Cargo, type HomesteadState } from '../sim/homestead';
import { TICK_MS, type Vec3Like } from '../sim/types';
import './freightDesk.css';

const seconds = (ticks: number) => Math.ceil(ticks * TICK_MS / 1000);
const meters = (a: Vec3Like, b: Vec3Like) => Math.round(Math.hypot(flat(a, b), a.y - b.y));
const code = (n: number) => String(n).padStart(2, '0');
const icon = (path: string) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>`;
const navigate = icon('M4 12 21 3l-8 18-2-7-7-2Z');
const send = icon('M3 9 21 3l-6 18-4-8-8-4Zm8 4 10-10');
const box = icon('m3 7 9-5 9 5v10l-9 5-9-5Zm0 0 9 5 9-5m-9 5v10M7 5l9 5v5');
const time = icon('M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM12 6v6l4 2');
const cycle = icon('M4 10V8a3 3 0 0 1 3-3h12l-3-3m3 3-3 3m4 6v2a3 3 0 0 1-3 3H5l3-3m-3 3 3 3');

// North is -Z. Use the same scale on both axes for the range bar and every
// live position. Background relief is a schematic of the lake, town and ridge.
function project(at: Vec3Like) {
  return { x: 176 + at.x * 3.25, y: 200 + at.z * 3.25 };
}
function point(at: Vec3Like) {
  const { x, y } = project(at);
  return x + ',' + y;
}

function relief() {
  const ridges = [
    [-26, 34, 1.2, 0.9, 21], [152, -15, 1.3, 0.94, 10], [353, 3, 1.72, 0.72, -9],
    [537, 58, 1.21, 0.71, -41], [685, -56, 1.38, 1.28, 64], [816, 146, 1.55, 0.82, 91],
    [672, 381, 1.5, 0.8, -31], [837, 331, 1.32, 1.21, -9], [305, 401, 1.62, 0.8, 3],
    [54, 383, 1.27, 0.78, -7], [232, 206, 0.7, 0.47, 76],
  ];
  const contour = Array.from({ length: 19 }, (_, i) => {
    const r = (1 - i * 0.049).toFixed(3);
    return `<use href="#wa-air-contour" transform="translate(${i * .48} ${-i * .56}) scale(${r})"
      stroke="${i % 4 ? '#a9b1ac' : '#8d9892'}" stroke-width="${i % 4 ? '.65' : '1.25'}"/>`;
  }).join('');
  const hills = ridges.map(([x, y, w, h, a]) =>
    `<use href="#wa-air-hill" transform="translate(${x} ${y}) rotate(${a}) scale(${w} ${h})"/>`
  ).join('');
  return `<defs>
    <linearGradient id="wa-air-shade" x2=".32" y2="1">
      <stop stop-color="#e7e9e6"/><stop offset=".48" stop-color="#fff"/>
      <stop offset=".54" stop-color="#c2c9c6"/><stop offset=".92" stop-color="#f5f6f3"/>
    </linearGradient>
    <path id="wa-air-contour" d="M-110 -10Q-119 -29-90 -47T-32 -63Q-19 -54 0 -61T33 -53Q51 -44 66 -46T99 -25Q92 -9 101 -2T104 16Q88 26 83 41T56 47Q37 40 25 58T-15 58Q-42 42-52 48T-89 32Q-90 21-102 17T-110 -10Z"/>
    <g id="wa-air-hill">
      <use href="#wa-air-contour" fill="url(#wa-air-shade)" opacity=".65"/>
      <g fill="none" opacity=".68">${contour}</g>
    </g>
    <pattern id="wa-air-grid" width="65" height="65" patternUnits="userSpaceOnUse" x="46" y="5">
      <path d="M0 65V0H65" fill="none" stroke="#6f7973" opacity=".29"/>
      <path d="M0 6V0H6M59 0H65V6M0 59V65H6M59 65H65V59" fill="none" stroke="#57605e" opacity=".5"/>
    </pattern>
    <pattern id="wa-air-hatch" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(37)">
      <path d="M0 0V5" stroke="#445052" stroke-width="2"/>
    </pattern>
    <pattern id="wa-air-dots" width="5" height="5" patternUnits="userSpaceOnUse">
      <circle cx="1" cy="1" r=".65" fill="#5f6b66"/>
    </pattern>
  </defs>
  <g opacity=".74">${hills}</g>
  <path d="M-10 65Q2 80 21 64T56 74Q58 112 79 120T92 155Q111 180 94 198T102 244Q71 256 73 282T29 295L-10 305Z" fill="#c7dfe4" stroke="#8ea2a4"/>
  <path d="M0 89Q31 68 43 85Q49 120 66 125T84 171Q98 176 84 196T89 239Q59 252 61 273T3 293M0 103Q35 79 38 102T60 140Q80 154 68 189T68 236Q52 248 49 265T0 278" stroke="#9cbec6" fill="none"/>
  <g fill="none" stroke-linecap="square">
    <path d="M175 68V325M146 277L286 297 376 277H731V94M353 204V282M429 127V277M480 176H680M602 176V331" stroke="#b7bfba" stroke-width="4"/>
    <path d="M175 68V325M146 277L286 297 376 277H731V94M353 204V282M429 127V277M480 176H680M602 176V331" stroke="#f6f7f2" stroke-width="2"/>
  </g>
  <g fill="#cdd2cf" stroke="#afb8b3" opacity=".74">
    <path d="M377 183h94v61h-94zM481 186h56v53h-56zM553 198h57v31h-57zM627 193h38v40h-38zM474 302h61v46h-61zM565 302h30v44h-30zM612 302h51v42h-51zM319 157h39v40h-39z"/>
    <path d="M342 215v-57m36 48h93m48-20v52m34-30h57m-99 94v46m143-155v38" fill="none"/>
  </g>
  <rect width="820" height="400" fill="url(#wa-air-dots)" opacity=".25"/>
  <rect width="820" height="400" fill="url(#wa-air-grid)"/>
  <g font-weight="800" font-size="12" fill="#455150">
    <text x="20" y="28">N</text><path d="M25 34L18 58 25 53 32 58Z"/>
    <path fill="white" d="M25 38V52L30 55Z"/>
    <path d="M31 374H96V378H31Z"/><path d="M63 375h32v2H63z" fill="white"/>
    <text x="31" y="367">20 m</text>
  </g>`;
}

function building(x: number, y: number, w: number, d: number, h: number, stripe = false) {
  return `<g transform="translate(${x} ${y})">
    <path d="M0 0h${w}v-${h}H0Z" fill="#d5d9d9"/>
    <path d="M${w} 0l${d} -${d * .65}v-${h}l-${d} ${d * .65}Z" fill="#657077"/>
    <path d="M0 -${h}h${w}l${d} -${d * .65}H${d}Z" fill="#fafaf7"/>
    ${stripe ? `<path d="M1 ${-h + 1}h${w - 2}v4H1Z" stroke="none" fill="#ffdf00"/>` : ''}
  </g>`;
}

// Small technical elevations stand in for each landmark on the chart.
const landmarks: Record<string, string> = {
  depot: building(-42, -6, 58, 24, 6) + building(-28, -15, 40, 16, 19, true) +
    building(-32, -13, 9, 7, 42) + building(-13, -8, 13, 6, 10) +
    `<path fill="#324047" d="M-19 -27H6v7h-25Z"/><path fill="#ffdf00" d="M-31 -44h7v7h-7ZM18 -18h12v4H18Z"/>
      <path fill="none" d="M-27 -56v-14m-7 9h14"/><circle cx="-27" cy="-70" r="2" fill="#ffdf00"/>`,
  'post:shore': building(-41, -7, 58, 22, 7) + building(-37, -15, 46, 18, 10) +
    `<path d="M-37 -25Q-32 -47 -21 -35L-4 -47Q-14 -59 -19 -37Z" fill="#9eadae"/>
      <path d="M-37 -25Q-27 -49 -15 -25Q-4 -49 8 -25l18 -12Q14 -61 3 -37Q-8 -61 -19 -37Z" fill="#f8f9f6"/>
      <path d="M-30 -30q8-17 18-3m4 3q9-17 19-3m-34-2q8-17 17-3m5 3q9-17 17-3" fill="none" stroke="#899893"/>
      <path fill="#494" d="M-33 -21h39v4h-39Z"/>` + building(12, -11, 11, 7, 18, true),
  'post:street': building(-43, -7, 61, 23, 7) + building(-39, -15, 16, 11, 35) +
    building(0, -24, 18, 9, 47, true) + building(-21, -14, 25, 10, 28, true) +
    building(10, -11, 13, 9, 14) +
    `<path fill="none" stroke-width="3" d="M-36 -45h10m-10 8h10m-10 8h10m9-5H0m-17 7H0m-17 7H0M4 -60h11M4 -53h11M4 -46h11"/>
      <path d="M11 -76v-10M-34 -51v-8" fill="none"/>`,
  'post:cloud': building(-42, -5, 56, 22, 8) + building(-11, -14, 28, 15, 13, true) +
    `<path fill="#68747a" d="M-28 -17l5-32h4l5 32ZM17 -26l3-25h4l3 25Z"/>
    <g transform="translate(-23 -54) rotate(-22)"><ellipse fill="#f8faf6" rx="22" ry="16"/>
      <path d="M-22 0h44M0-16v32M-16 11 16-11M-16 -11l32 22M-4 14l9-14 6 13M5 0l7-21" fill="none"/>
      <circle cx="12" cy="-21" r="2" fill="#ffea00"/></g>
    <g transform="translate(22 -51) rotate(28)"><ellipse fill="#eff3f2" rx="14" ry="11"/>
      <path d="M-14 0h28M0 -11v22M-7 10 0 0 8 9M0 0l-4-14" fill="none"/></g>`,
};

const chartPaper = relief();
const shortNames: Record<string, string> = {
  depot: '检修院', 'post:shore': '寒湖', 'post:street': '旧城', 'post:cloud': '逐云',
};

function stationDiagram(port: FreightPort, selected: boolean) {
  const art = landmarks[port.id];
  if (!art) {
    return `<g transform="translate(${point(port.at)})"><title>${port.name}</title>
      <path d="M-6 5V-1l6-6 6 6V5Z" stroke="#182226" fill="${selected ? '#ffea00' : '#fff'}"/></g>`;
  }
  return `<g transform="translate(${point(port.at)})">
    ${selected ? `<g fill="none" stroke="#1b252a">
      <ellipse cy="-16" rx="68" ry="38" stroke-dasharray="3 2"/>
      <ellipse cy="-16" rx="63" ry="34" stroke-width="1.5"/>
      <path d="M-76 -16h20m112 0h20M0 8v22M0 -61v18"/>
    </g>` : ''}
    <path d="M-45 -4L-19 -31H33L50 -16 30 1H-14Z" fill="url(#wa-air-hatch)"/>
    <g stroke="#394449" stroke-linejoin="round" stroke-width="1.2">${art}</g>
    <path d="M0 ${port.id === 'depot' ? '-46V-132' : '11V79'}" stroke="#172227" stroke-width="1.4"/>
  </g>`;
}

function routeStroke(from: FreightPort, to: FreightPort, kind: 'preview' | 'active' | 'both') {
  // Sample vertical takeoff and descent so the chart follows the same detour
  // around the viaduct as the aircraft in the world.
  const a = freightPosition(from, to, .08);
  const b = freightPosition(from, to, .42);
  const path = `M${point(from.at)}L${point(a)}L${point(b)}L${point(to.at)}`;
  const angle = Math.atan2(b.z - a.z, b.x - a.x) * 180 / Math.PI;
  const length = flat(a, b) * 3.25;
  const width = kind === 'both' ? 14 : 8;
  return `<g fill="none" stroke-linejoin="round">
    <path d="${path}" stroke="white" stroke-width="${width + 2}"/>
    <path d="${path}" stroke="#192125" stroke-width="${width}"/>
    ${kind === 'both' ? `<path d="${path}" stroke="#6fe6d3" stroke-width="10"/>
      <path d="${path}" stroke="#192125" stroke-width="6"/>` : ''}
    <path d="${path}" stroke="${kind === 'active' ? '#6fe6d3' : '#ffea00'}" stroke-width="3.5"
      stroke-dasharray="${kind === 'active' ? '4 2' : '11 3'}"/>
    ${length > 46 ? `<path transform="translate(${point(a)}) rotate(${angle}) translate(${length * .53})"
      d="M-7 -9L6 0-7 9" stroke="#192125" stroke-width="3"/>` : ''}
  </g>`;
}

function aircraft(trip: FreightTrip) {
  const { origin, destination, returning, position } = trip;
  const turn = Math.atan2(destination.at.z - origin.at.z, destination.at.x - origin.at.x) * 180 / Math.PI;
  return `<g transform="translate(${point(position)}) rotate(${turn + (returning ? 180 : 0)})">
    <title>货机 ${trip.id} · ${returning ? '返航' : '去程'}</title>
    <circle r="21" fill="#192125" stroke="white" stroke-width="2"/>
    <g fill="none" stroke="#a2fff3" stroke-width="2">
      <path d="M-6-10 6 10M6-10-6 10"/>
      <circle cx="-7" cy="-10" r="4"/><circle cx="7" cy="-10" r="4"/>
      <circle cx="-7" cy="10" r="4"/><circle cx="7" cy="10" r="4"/>
    </g><path d="M-10-4H6l6 4-6 4H-10Z" fill="#ffea00"/></g>`;
}

function routeMap(ports: FreightPort[], trips: FreightTrip[], quote: FreightQuote, feet: Vec3Like) {
  const { origin, destination } = quote;
  const active = trips.filter((trip) => !trip.complete);
  const onSelectedRoute = (t: FreightTrip) => (t.origin.id === origin.id && t.destination.id === destination.id)
    || (t.origin.id === destination.id && t.destination.id === origin.id);
  const otherRoutes = active.filter((trip) => !onSelectedRoute(trip)).map((trip) => trip.returning
    ? routeStroke(trip.destination, trip.origin, 'active')
    : routeStroke(trip.origin, trip.destination, 'active')).join('');
  const posts = ports.filter((port) => landmarks[port.id]);
  const lines = posts
    .filter((p) => p.id !== 'depot' && p.id !== origin.id)
    .map((to) => `<path d="M${point(origin.at)}L${point(to.at)}" stroke="#56636a" stroke-width="2" stroke-dasharray="4 4"/>`)
    .join('');
  const sites = ports.map((port) => stationDiagram(port, port.id === destination.id)).join('');
  const labels = posts.map((port, i) => {
    const { x, y } = project(port.at);
    const here = port.id === origin.id;
    const selected = port.id === destination.id;
    const contract = selected ? quote.contract : freightContracts.find((c) => c.station === i - 1);
    const tag = contract && !here ? 'button' : 'span';
    const action = tag === 'button'
      ? `type="button" data-freight="post" data-value="${contract!.id}" aria-pressed="${selected}"` : '';
    const top = y + (port.id === 'depot' ? -132 : 79);
    return `<${tag} ${action} class="air-station ${here ? 'air-home' : ''}" aria-label="${port.name}"
      style="left:${100 * x / 820}%;top:${top / 4}%">
      <b>${i ? code(i) : '07'}</b><span>${port.name.replace(/^07 /, '')}</span><small>${shortNames[port.id]}</small>
    </${tag}>`;
  }).join('');
  const marker = (p: FreightPort, fill: string) =>
    `<g transform="translate(${point(p.at)})">
      <path d="M0-10 10 0 0 10-10 0Z" fill="${fill}" stroke="#192125" stroke-width="2.5"/>
      <circle r="2.5" fill="#192125"/></g>`;
  return `<div class="air-map">
    <svg viewBox="0 0 820 400" role="img" aria-label="${origin.name} 至 ${destination.name} 航线，北朝上">
      ${chartPaper}${lines}${sites}${otherRoutes}
      ${routeStroke(origin, destination, active.some(onSelectedRoute) ? 'both' : 'preview')}
      ${marker(origin, '#ffffff')}${marker(destination, '#ffea00')}
      <g transform="translate(${point(feet)})">
        <circle r="12" fill="none" stroke="#106858" stroke-width="2"/>
        <circle r="6" fill="#117661" stroke="#fff" stroke-width="2"/>
      </g>
      ${active.map(aircraft).join('')}
    </svg>
    ${labels}
  </div>`;
}

function manifest(cargo: Partial<Cargo>) {
  return supplies.filter((key) => cargo[key]).map((key) =>
    `<span>${goods[key]} <b>×${cargo[key]}</b></span>`
  ).join(' ');
}

function dispatchSheet(h: HomesteadState, feet: Vec3Like, q: FreightQuote, repeat: boolean) {
  const atPort = within(feet, q.origin.at, q.origin.reach);
  const error = freightError(h, feet, q.origin.id, q.contract.id);
  const current = q.contract.id;
  const choices = freightContracts.map((contract, i) => {
    const quote = freightQuote(h, q.origin.id, contract.id);
    return `<button type="button" data-freight="select" data-value="${contract.id}" aria-pressed="${current === contract.id}"
      ${quote ? '' : 'disabled title="目的地是当前货站"'}>
      <small>${code(i + 1)}</small>${contract.name}<span>${quote ? shortNames[quote.destination.id] : '本站'}</span>
    </button>`;
  }).join('');
  const tip = !atPort ? `距${q.origin.name} ${meters(feet, q.origin.at)} m，靠近后可发货。`
    : error || (repeat ? '每次续发都会扣料，缺料时停止。' : '起飞时扣料，返航后在此领取。');
  const action = atPort
    ? `<button type="button" data-freight="send" ${error ? 'disabled' : ''}>${send} 派出货机</button>`
    : `<button type="button" data-freight="home">${navigate} 导航至最近货站</button>`;
  return `<section class="air-sheet" aria-label="选择货运委托">
    <div class="air-heading"><h3>货运委托</h3><small>DISPATCH　/　${code(freightContracts.findIndex((c) => c.id === current) + 1)}</small></div>
    <div class="air-choices">${choices}</div>
    <div class="air-quote">
      <div class="air-route">${q.origin.name} <span>⇄</span> ${q.destination.name}</div>
      <div class="air-manifest">
        <div><small>去程交付</small>${manifest(q.contract.cost)}</div>
        <svg viewBox="0 0 42 24" aria-hidden="true"><path d="M1 7H39L32 1M41 17H3L10 23"/></svg>
        <div><small>返航带回</small>${manifest(q.reward)}</div>
      </div>
      <div class="air-time">${time}<span>往返 <b>${q.duration * TICK_MS / 1000} s</b>${q.relay ? ' · 中继加速' : ''}</span>
        <span>${q.bonus ? '含复苏加成' : '修复后加送'} ${describe(q.contract.bonus)}</span>
      </div>
    </div>
    <div class="air-command">
      ${atPort ? `<button type="button" data-freight="repeat" aria-pressed="${repeat}">${cycle} 自动续发<i></i></button>` : ''}
      ${action}
    </div>
    <div class="air-tip" role="status">${tip}</div>
  </section>`;
}

function tripRow(h: HomesteadState, feet: Vec3Like, trip: FreightTrip) {
  const { id, origin, destination, deliveries, complete } = trip;
  const away = !within(feet, origin.at, origin.reach);
  const error = deliveries ? freightCollectionError(h, feet, id) : '';
  const status = complete ? '已抵达' : trip.returning ? '返航中' : '去程中';
  const remaining = complete ? '' : ` · 余 ${seconds(trip.duration - trip.elapsed)} s`;
  const collection = !deliveries ? '' : away
    ? `<button type="button" data-freight="pin" data-value="${id}">${navigate} 导航至取货点</button>`
    : `<button type="button" data-freight="collect" data-value="${id}" ${error ? 'disabled' : ''}>${box} 领取 ${deliveries} 批</button>`;
  return `<div class="air-trip" data-order="${id}">
    <div class="air-id">${code(id)}</div>
    <div class="air-stops"><b>${origin.name} ⇄ ${destination.name}</b>
      <small>${trip.contract.name} · ${trip.repeat ? '自动续发' : '单次'}${trip.relay ? ' · 中继' : ''}</small></div>
    <div class="air-progress"><b>${status}${remaining}</b>
      <progress aria-label="航班 ${id} 进度" max="1" value="${trip.progress}"></progress></div>
    <div class="air-arrival">
      ${!complete && (!trip.returning || deliveries) ? `<small>机载　${describe(trip.cargo)}</small>` : ''}
      ${deliveries ? `<b>待领　${describe(trip.pending)}</b>` : `<b>返程　${describe(trip.reward)}</b>`}
      ${error ? `<small>${error}</small>` : ''}
    </div>
    <div class="air-trips-actions">${trip.repeat
      ? `<button type="button" data-freight="stop" data-value="${id}" title="本趟继续，返航后不再派出">停止续发</button>` : ''}
      ${collection}</div>
  </div>`;
}

function flightBoard(h: HomesteadState, atPort: ReturnType<typeof portFeet>, trips: FreightTrip[]) {
  const count = trips.filter((t) => !t.complete).length;
  const pending = trips.reduce((sum, t) => sum + t.deliveries, 0);
  return `<section class="air-board" tabindex="-1" aria-label="航班记录">
    <div class="air-heading">
      <h3>航班记录</h3><span>在途 <b>${count} / ${freightLimit}</b>　待领 <b>${pending}</b> 批</span>
      <span class="air-paused">${time} 界面内暂停计时，返回世界后继续飞行</span>
    </div>
    ${trips.length ? trips.map((trip) => tripRow(h, atPort(trip.origin), trip)).join('') :
      `<div class="air-empty">${box} 暂无航班。可从检修院、补给站或带门和屋顶的自建屋发货。</div>`}
  </section>`;
}

export class FreightDesk {
  private selected = '';

  constructor(
    private readonly onChange: (message: string) => void,
    private readonly onPin: (position: Vec3Like, name: string) => void,
    private readonly onPlan?: () => void,
  ) {}

  public render(container: HTMLElement, h: HomesteadState, feet: Vec3Like, region?: RegionId): void {
    // A recurring payment is opt-in for this dispatch only.
    this.draw(container, h, feet, false, region);
  }

  private draw(container: HTMLElement, h: HomesteadState, feet: Vec3Like, repeat: boolean, region?: RegionId): void {
    const ports = freightPorts(h);
    const atPort = portFeet(h, feet, region);
    const near = ports.filter(p => within(atPort(p), p.at, p.reach))
      .sort((a,b) => flat(atPort(a),a.at) - flat(atPort(b),b.at))[0];
    const distance = (p: FreightPort) => Math.hypot(flat(atPort(p), p.at), feet.y - p.at.y);
    const home = near ?? ports.reduce((best, p) => distance(p) < distance(best) ? p : best);
    const trips = freightTrips(h);
    // A change of origin can turn the previous selection into a same-post route.
    const quote = freightQuote(h, home.id, this.selected) ?? freightContracts
      .map((c) => freightQuote(h, home.id, c.id)).find((q) => q !== undefined)!;
    this.selected = quote.contract.id;

    const top = container.scrollTop;
    container.innerHTML = `<div class="wa-freight">
      <div class="air-layout">
        <section class="air-chart">
          <div class="air-heading">
            <h2>货运航图</h2>
            ${this.onPlan ? '<button data-freight="plan" title="Shift + L">自定航线 ↗</button>' : ''}
            <span class="air-nearest">${near ? '发货站' : '最近货站'} <b>${home.name}</b>　${meters(atPort(home), home.at)} m</span>
          </div>
          ${routeMap(ports, trips, quote, feet)}
          <div class="air-legend">
            <span><i></i> 我的位置</span><span><i></i> 所选航线</span><span><i></i> 在途航线</span>
            <b>单程 ${meters(home.at, quote.destination.at)} m</b>
          </div>
        </section>
        ${dispatchSheet(h, atPort(home), quote, repeat)}
      </div>
      ${flightBoard(h, atPort, trips)}
    </div>`;
    container.scrollTop = top;

    // The owner replaces .field-paper when changing tabs. Bind only to this
    // render's subtree so older yards, orders and click handlers cannot survive.
    const root = container.querySelector<HTMLElement>('.wa-freight')!;
    root.addEventListener('click', (event) => {
      const button = (event.target as Element).closest<HTMLButtonElement>('button[data-freight]');
      if (!button || button.disabled) return;
      const action = button.dataset.freight;
      const value = button.dataset.value ?? '';
      if (action === 'plan') return this.onPlan?.();
      if (action === 'home') return this.onPin(home.at, home.name);
      if (action === 'pin') {
        const origin = trips.find((trip) => trip.id === Number(value))?.origin;
        if (origin) this.onPin(origin.at, origin.name);
        return;
      }
      if (action === 'select' || action === 'post' || action === 'repeat') {
        if (action !== 'repeat') this.selected = value;
        this.draw(container, h, feet, action === 'repeat' ? !repeat : repeat && value === quote.contract.id, region);
        if (event.detail === 0) {
          const selector = `button[data-freight="${action}"]` + (value ? `[data-value="${value}"]` : '');
          container.querySelector<HTMLButtonElement>(selector)?.focus({ preventScroll: true });
        }
        return;
      }
      const pickup = action === 'collect' && trips.find(t => t.id === Number(value));
      const result = action === 'stop' ? stopFreight(h, Number(value))
        : pickup ? collectFreight(h, atPort(pickup.origin), pickup.id)
        : action === 'send' ? dispatchFreight(h, atPort(home), home.id, quote.contract.id, repeat)
        : undefined;
      if (!result) return;
      if (result.ok) {
        this.onChange(result.message);
        if (event.detail === 0) container.querySelector<HTMLElement>('.air-board')?.focus();
      } else {
        root.querySelector('.air-tip')!.textContent = result.message;
      }
    });
  }
}
