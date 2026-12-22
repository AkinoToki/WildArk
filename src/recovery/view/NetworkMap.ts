import { goods } from '../sim/homestead';
import { chartBounds, routePosition } from '../sim/airway';
import {
  waypointLimit,
  type NetworkPort,
  type RoutePlan,
  type SupplyRoute,
  type Waypoint,
} from '../sim/distributionTypes';
import type { Vec3Like } from '../sim/types';
import { routeInLens, type Survey } from './NetworkOverview';
import './networkMap.css';

export interface NetworkMapOptions {
  ports: NetworkPort[];
  routes: SupplyRoute[];
  feet: Vec3Like;
  plan: RoutePlan;
  survey?: Survey;
  selectedRoute?: number;
  receivers?: string[];
  selectedPort?: string;
  editing: boolean;
  showPlan?: boolean;
  onPort: (port: NetworkPort) => void;
  onVia: (via: Waypoint[]) => void;
  onRoute?: (id: number) => void;
}

type Zoom = 'world' | 'yard' | 'port' | 'route';
interface Point {
  x: number;
  y: number;
}
interface Label extends Point {
  w: number;
  h: number;
}
const { minX, maxX, minZ, maxZ } = chartBounds;
const spanX = maxX - minX,
  spanZ = maxZ - minZ;
const limit = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const decimal = (n: number) => Math.round(n * 10) / 10;
const xy = (at: Point) => `${decimal(at.x)} ${decimal(at.y)}`;
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const escape = (s: string) =>
  s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

// Project world metres directly into the CSS pixels of the drawing area. The
// same transform is inverted for pointer input, even in a cropped detail view.
export function networkProjection(w: number, h: number, zoom: Zoom, port?: Waypoint, points: Waypoint[] = []) {
  if (zoom === 'route' && !points.length) zoom = 'world';
  let centre =
    zoom === 'world'
      ? { x: minX + spanX / 2, z: minZ + spanZ / 2 }
      : zoom === 'port' && port
        ? port
        : { x: 46, z: -4 };
  let [wide, deep] = zoom === 'world' ? [spanX, spanZ] : zoom === 'yard' ? [26, 20] : [14, 10];
  if (zoom === 'route') {
    const xs = points.map((p) => p.x), zs = points.map((p) => p.z);
    const l = Math.min(...xs), r = Math.max(...xs), t = Math.min(...zs), b = Math.max(...zs);
    centre = { x: (l + r) / 2, z: (t + b) / 2 };
    wide = Math.max(18, (r - l) * 1.22);
    deep = Math.max(14, (b - t) * 1.26);
  }
  const scale = Math.max(0.1, Math.min((w - 28) / wide, (h - 28) / deep));
  const left = w / 2 - centre.x * scale,
    top = h / 2 - centre.z * scale;
  const project = ({ x, z }: Waypoint): Point => ({ x: left + scale * x, y: top + scale * z });
  const unproject = (pt: Point): Waypoint => ({
    x: limit(Math.round((pt.x - left) / scale), minX, maxX),
    z: limit(Math.round((pt.y - top) / scale), minZ, maxZ),
  });
  const visible = (p: Point, pad = 0) => p.x >= pad && p.y >= pad && p.x <= w - pad && p.y <= h - pad;
  const inBounds = (p: Point) =>
    p.x >= left + scale * minX &&
    p.x <= left + scale * maxX &&
    p.y >= top + scale * minZ &&
    p.y <= top + scale * maxZ;
  return { w, h, zoom, scale, top, left, project, unproject, visible, inBounds };
}
type Chart = ReturnType<typeof networkProjection>;

// Only the relief is illustrative. Bake a small, reproducible hillshade once.
// Ridges sit along the highland rim and east of the old town. The foreground
// chart, clickable ports, route legs and aircraft remain vector artwork.
let relief: HTMLCanvasElement | undefined;
function shadePaper() {
  if (relief) return relief;
  const canvas = document.createElement('canvas');
  const w = (canvas.width = 4 * spanX),
    h = (canvas.height = 4 * spanZ);
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const pixels = ctx.createImageData(w, h);
  const field = new Float32Array(w * h);
  const random = new Float32Array(256 * 256);
  let seed = 1707;
  for (let i = 0; i < random.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) | 0;
    random[i] = seed / 2147483648;
  }
  const cubic = (x: number) => x * x * (3 - 2 * x);
  const noise = (x: number, y: number) => {
    const i = Math.floor(x),
      j = Math.floor(y);
    const u = cubic(x - i),
      v = cubic(y - j);
    const a = ((j & 255) << 8) + (i & 255);
    return (
      (random[a] * (1 - u) + random[(a + 1) & 65535] * u) * (1 - v) +
      (random[(a + 256) & 65535] * (1 - u) + random[(a + 257) & 65535] * u) * v
    );
  };
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const x = minX + i / 4,
        z = minZ + j / 4;
      const u = (x + 0.71 * z) / 18,
        v = (z - 0.71 * x) / 17;
      const coast = noise(u, v);
      const height = Math.max(0, Math.abs(z + 2) - 25, x - 154, 13 - Math.abs(x - 13) - Math.abs(z + 7) / 2);
      const gain = cubic(limit((height + 12 * coast) / 20, 0, 1));
      const folds =
        Math.abs(noise(u * 2 + coast, v * 2)) +
        0.44 * Math.abs(noise(5 * v, 5 * u)) +
        0.18 * Math.abs(noise(11 * u, 11 * v)) +
        0.07 * noise(22 * u, 22 * v);
      field[j * w + i] = gain * (12 + 5 * coast - 7 * folds);
    }
  for (let i = 0; i < field.length; i++) {
    const dx = i % w ? field[i - 1] - field[i] : 0;
    const dy = i >= w ? field[i - w] - field[i] : 0;
    const light = limit((dx + dy) * 62, -62, 17);
    const contour = field[i] > 1 && field[i] % 1.6 < 0.12 ? 14 : 0;
    const grey = 239 - field[i] * 1.35 + light - contour + 3 * random[i & 65535];
    pixels.data[i * 4] = grey;
    pixels.data[i * 4 + 1] = grey + 2;
    pixels.data[i * 4 + 2] = grey - 1;
    pixels.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(pixels, 0, 0);
  return (relief = canvas);
}

function ground(frame: Chart, canvas: HTMLCanvasElement) {
  const { w, h, project, scale: s, left, top, zoom } = frame;
  const corner = project({ x: minX, z: minZ });
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const paper = shadePaper();
    ctx.globalAlpha = zoom === 'world' ? 1 : 0.48;
    if (paper) ctx.drawImage(paper, corner.x, corner.y, s * spanX, s * spanZ);
  }
  const spacing = zoom === 'world' || s < 4 ? (s < 1.7 ? 40 : 20) : s < 14 ? 5 : 2;
  let grid = '',
    marks = '';
  for (let x = Math.ceil(minX / spacing) * spacing; x <= maxX; x += spacing) {
    const X = decimal(left + x * s);
    if (X < 0 || X > w) continue;
    grid += `M${X} ${top + minZ * s}v${spanZ * s}`;
    for (let z = Math.ceil(minZ / spacing) * spacing; z <= maxZ; z += spacing) {
      const Y = decimal(top + z * s);
      if (Y > 0 && Y < h) marks += `M${X - 3} ${Y}h6m-3-3v6`;
    }
  }
  for (let z = Math.ceil(minZ / spacing) * spacing; z <= maxZ; z += spacing) {
    grid += `M${left + minX * s} ${top + z * s}h${spanX * s}`;
  }
  const roads = 'M0-41V40M-10 24L33 29L55 24H171V-32M54 1V24M78-23V24M93-8H156M131-8V40M153 24H190';
  const city = [
    [62, -5, 28, 19],
    [95, -4, 17, 16],
    [116, 0, 14, 10],
    [139, -1, 12, 14],
    [92, 31, 18, 14],
    [119, 31, 10, 14],
    [137, 31, 13, 12],
  ];
  const yard = zoom !== 'world';
  const bar = spacing * s;
  const ticks =
    yard && s >= 10
      ? Array.from({ length: 12 }, (_, i) => {
          const x = left + s * (38.5 + i),
            z = top + s * (-11.5 + i);
          return `<text x="${x}" y="${top - 12 * s - 4}">${i + 1}</text>
      <text x="${left + 38 * s - 9}" y="${z + 3}">${i + 1}</text>`;
        }).join('')
      : '';
  return `<g class="nm-ground" transform="translate(${left} ${top}) scale(${s})">
    <path d="M-48-29Q-44-34-39-27T-27-17Q-21-18-18-12T-14 0Q-17 4-14 11T-17 15L-35 15Q-41 12-48 20Z"
      fill="#c0dfe6" stroke="#849fa9" stroke-width=".35"/>
    <path d="M-47-26Q-43-29-39-24T-27-15Q-24-17-19-10T-16 2Q-19 8-16 13H-38L-48 17M-48-21Q-44-26-40-21T-28-12Q-19-10-19 0L-20 9L-40 11L-48 14"
      fill="none" stroke="#93bac8" stroke-width=".3"/>
    <path d="M-42-17H-12V14H-42Z" stroke="#86b2c4" stroke-width=".34" fill="#c0dfe696"/>
    <g fill="none"><path d="${roads}" stroke="#aab5af" stroke-width="1.45"/>
    <path d="${roads}" stroke="#fcfcf8" stroke-width=".83"/></g>
    <g fill="#cfd4d2" stroke="#aeb8b3" stroke-width=".3">
      ${city.map(([x, z, dx, dz]) => `<path d="M${x} ${z}h${dx}v${dz}h-${dx}Z m${dx * 0.6} 0v${dz}"/>`).join('')}
    </g>
    <path d="M38-12H50V0H38Z" stroke="#657179" stroke-width=".24" stroke-dasharray=".72 .34" fill="#cad1d2"/>
    ${
      yard
        ? `<path d="M52-20H54V-4L53 0L52-4Z" fill="#b5c6c9"/>
      <path d="M51-4H55M51-6H55M51-8H55M51-10H55" stroke="#778891" stroke-width=".2"/>
      <path d="M51 5H55V7H51ZM50 11H54V13H50ZM54 1H56V3H54Z" fill="#bac2c0"/>
      <path d="${Array.from({ length: 11 }, (_, i) => `M${39 + i}-12v12M38 ${-11 + i}h12`).join('')}"
        stroke="#8f9d98" stroke-width=".05" fill="none"/>`
        : ''
    }
    </g>
    <path d="${grid}" fill="none" stroke="#606e7030" stroke-width=".7"/>
    <path d="${marks}" fill="none" stroke="#3e50534d"/>
    <g fill="#58696c" text-anchor="middle">${ticks}</g>
    <rect x="${corner.x}" y="${corner.y}" width="${spanX * s}" height="${spanZ * s}" fill="none" stroke="#55686454" stroke-dasharray="3 3"/>
    <g transform="translate(16 16)" fill="#243038">
      <text x="0" y="0" text-anchor="middle">N</text><path d="M0 4L6 24L0 20L-6 24ZM0 10V19L4 21Z" fill-rule="evenodd"/>
    </g>
    <g transform="translate(10 ${h - 9})" fill="#233139">
      <text y="-6">${spacing} m</text><rect width="${bar}" height="4"/><rect x="${bar / 2}" y="1" width="${bar / 2 - 1}" height="2" fill="white"/>
    </g>`;
}

// Tiny station elevations belong to their survey pins, not to the displaced
// label. At close range the plant grid takes priority over the depot drawing.
function shed(x: number, y: number, w: number, h: number, d: number) {
  return `<g transform="translate(${x} ${y})">
    <path fill="#d2dadd" d="M0 0v-${h}h${w}V0Z"/>
    <path fill="#58626c" d="M${w} 0l${d} -${d * 0.55}v-${h}l-${d} ${d * 0.55}Z"/>
    <path fill="#fff" d="M0-${h}l${d}-${d * 0.55}h${w}l-${d} ${d * 0.55}Z"/>
    <path stroke="#ffde00" stroke-width="3" d="M1 ${4 - h}h${w - 2}"/>
  </g>`;
}
const sites: Record<string, string> = {
  depot:
    shed(-26, -6, 42, 7, 14) +
    shed(-22, -13, 24, 13, 15) +
    shed(4, -12, 9, 27, 8) +
    '<path d="M-19-13v-8H-3v8M13-40V-54M9-50h8" fill="#344048"/><circle cx="13" cy="-54" r="2.5" fill="#ffed16"/>',
  'post:shore':
    shed(-26, -7, 37, 8, 15) +
    '<path d="M-26-15Q-15-36-8-15Q4-36 11-15L26-23Q17-42 8-23Q-3-42-11-23Z" fill="#fbfcff"/><path d="M-17-15Q-13-26-8-15L8-23M4-15Q6-24 11-15" fill="none"/>' +
    shed(13, -8, 8, 10, 7),
  'post:street':
    shed(-26, -8, 13, 24, 9) +
    shed(4, -10, 12, 35, 9) +
    shed(-13, -5, 17, 17, 12) +
    '<path d="M-23-23h7m-7 5h7m23-17h6m-6 5h6m-6 5h6m-21 10h10m-10 5h10M13-50V-57" fill="none" stroke-width="1.9"/>',
  'post:cloud':
    shed(-25, -7, 39, 9, 13) +
    '<path d="M-18-16l4-21 6 21M10-16l2-18 6 18Z" fill="#607382"/>' +
    [0, 1]
      .map(
        (i) => `<g transform="translate(${i ? '13 -32' : '-14 -39'}) rotate(${i ? 28 : -24})">
      <ellipse rx="${i ? 11 : 15}" ry="10" fill="#fbfdff"/><path d="M-10 0h20M0-10V10M-8-7L7 7M-7 7L8-7M-8 0L0-15L8 0" fill="none"/>
      <circle cy="-15" r="2" fill="#ffe700"/></g>`,
      )
      .join(''),
};
const names: Record<string, string> = {
  depot: '07 检修院',
  'post:shore': '寒湖',
  'post:street': '旧城',
  'post:cloud': '逐云',
};
function elevation(port: NetworkPort, point: Point, frame: Chart) {
  if (frame.zoom !== 'world' || frame.w < 480 || !sites[port.id]) return '';
  const size = Math.min(1, frame.w / 780, (point.y - 7) / 63);
  return `<g transform="translate(${xy(point)}) scale(${size})" stroke="#455058" stroke-linejoin="round">
    <path d="M-28-4L-14-18H34L20-4Z" fill="#25374b33" stroke-dasharray="2 2"/>
    ${sites[port.id]}</g>`;
}

type PortIndex = Map<string, NetworkPort>;
function routePoints(plan: RoutePlan, ports: PortIndex, frame: Chart) {
  const from = ports.get(plan.from)?.at,
    to = ports.get(plan.to)?.at;
  if (!from || !to) return [];
  // Sample the vertical legs to get the real docking offset under the viaduct.
  const pad = (t: number) => routePosition(from, to, plan.via, t);
  return [from, pad(0.1), ...plan.via, pad(0.9), to]
    .map(frame.project)
    .filter((p, i, all) => !i || distance(p, all[i - 1]) > 0.01);
}

function track(frame: Chart, points: Point[], style: 'saved' | 'paused' | 'plan' | 'ghost', id?: number) {
  if (points.length < 2) return '';
  const d = 'M' + points.map(xy).join('L');
  const arrows = points
    .slice(1)
    .map((b, i) => {
      const a = points[i],
        length = distance(a, b);
      if (length < 23 || style === 'ghost' || style === 'paused') return '';
      const angle = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
      const count = Math.ceil(length / 185);
      return Array.from({ length: count }, (_, j) => {
        const f = (j + 0.5) / count;
        const at = { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
        return frame.visible(at)
          ? `<path class="nm-arrow" transform="translate(${xy(at)}) rotate(${angle})"
        d="M-5-5L1 0L-5 5H-1L5 0L-1-5Z"/>`
          : '';
      }).join('');
    })
    .join('');
  return `<g class="nm-line nm-${style}">
    <path d="${d}" class="nm-halo"/><path d="${d}" class="nm-bed"/><path d="${d}" class="nm-rail"/>
    ${arrows}
    ${id === undefined ? '' : `<path class="nm-hit" d="${d}" data-nm-route="${id}"><title>线路 ${id}</title></path>`}
  </g>`;
}

function plane(route: SupplyRoute, ports: PortIndex, frame: Chart) {
  const from = ports.get(route.from)?.at,
    to = ports.get(route.to)?.at;
  if (!route.flight || !from || !to) return;
  const t = route.flight.elapsed / route.flight.duration;
  const at = (v: number) => frame.project(routePosition(from, to, route.via, v));
  const pt = at(t);
  if (!frame.visible(pt, -12)) return;
  let a = at(t - 0.001),
    b = at(t + 0.001);
  if (distance(a, b) < 0.001) {
    // No horizontal velocity mid-lift. Keep the bow pointing along the route.
    const line = routePoints(route, ports, frame);
    if (line.length < 2) return;
    [a, b] = t < 0.5 ? line.slice(0, 2) : line.slice(-2);
  }
  const angle = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
  return {
    pt, route,
    svg: `<g transform="translate(${xy(pt)}) rotate(${angle})" class="nm-aircraft">
    <circle r="11" fill="#18252b" stroke="white" stroke-width="1.6"/>
    <path d="M-5-7H4L8 0 4 7H-5L-3 0Z" fill="#78f5de"/>
    <path d="M-7-7L8 0-7 7-3 0Z" fill="#fff" stroke="#132124" stroke-width="1.4"/>
  </g>`,
  };
}

// Resolve close pairs without moving the actual anchor. Names use screen
// space and leader lines, so a one-metre gap stays a one-metre gap.
const rect = (x: number, y: number, w: number, h: number): Label => ({ x, y, w, h });
const overlaps = (a: Label, b: Label) =>
  a.x < b.x + b.w + 4 && b.x < a.x + a.w + 4 && a.y < b.y + b.h + 4 && b.y < a.y + a.h + 4;

function chartMargins({w,h}: Chart) {
  return [rect(0, 0, 26, 41), rect(0, h - 30, 65, 30), rect(w - 98, h - 23, 98, 23)];
}

const tabOffsets = Array.from({length: 81}, (_, i) => ({
  x: (i % 9 - 4) * 17, y: (Math.floor(i / 9) - 4) * 14,
})).sort((a,b) => Math.hypot(a.x,a.y) - Math.hypot(b.x,b.y));

// Keep every aircraft on its simulated path. Only the numbered tabs move.
// Reserve all aircraft (including later flights) before looking for a free tab.
export function flightLabels(frame: Chart, flights: {pt: Point; id: number}[], markers: Point[]) {
  const occupied = [
    ...chartMargins(frame),
    ...[...markers, ...flights.map(f => f.pt)].map(p => rect(p.x - 11, p.y - 11, 22, 22)),
  ];
  const labels = new Map<number, Label>();
  for (const {pt, id} of flights) {
    const w = Math.max(27, String(id).length * 8 + 9), h = 21;
    for (const offset of tabOffsets) {
      const x = Math.round(pt.x + offset.x - w / 2), y = Math.round(pt.y + offset.y - h / 2);
      if (x < 3 || y < 3 || x + w > frame.w - 3 || y + h > frame.h - 3) continue;
      const box = rect(x, y, w, h);
      if (occupied.some(r => overlaps(r, box))) continue;
      occupied.push(box);
      labels.set(id, box);
      break;
    }
  }
  return labels;
}

function portText(port: NetworkPort, small: boolean) {
  if (port.kind === 'store') {
    if (small) return names[port.id] ?? port.name.replace(/^(中转仓|自建屋|木屋) /, '仓');
    return port.name;
  }
  const cell = /X(\d+) Z(\d+)$/.exec(port.name);
  const tag = cell ? `${cell[1]}/${cell[2]}` : '';
  const line = /^(南线|北线)/.exec(port.name)?.[0];
  const kind = port.kind === 'mill' ? '破碎' : '成品';
  return small
    ? (line?.[0] ?? '') + (port.kind === 'mill' ? '入' : '出') + tag
    : `${line ?? ''}${kind} ${cell?.[0] ?? ''}`;
}
interface Placement {
  port: NetworkPort;
  point: Point;
  text: string;
  label?: Label;
  role: string;
}
export function portLabels(opts: NetworkMapOptions, frame: Chart, otherMarkers: Point[], tabs: Label[] = []): Placement[] {
  const { w, h } = frame;
  const small = w < 530 || h < 205;
  const tall = small ? 19 : 24;
  const occupied = [
    ...chartMargins(frame), ...tabs,
    ...otherMarkers.map((p) => rect(p.x - 10, p.y - 10, 20, 20)),
  ];
  const role = (id: string) =>
    opts.showPlan === false ? '' : id === opts.plan.from ? '发' : id === opts.plan.to ? '收' :
      opts.plan.auto?.sources.includes(id) ? '供' : '';
  const priority = (p: NetworkPort) => {
    const reading = opts.survey?.readings.get(p.id);
    return p.id === opts.selectedPort ? 0 : role(p.id) ? 1 : reading?.issue || reading?.need ? 2 :
      sites[p.id] ? 3 : p.kind !== 'store' ? 4 : 5;
  };
  const visible = opts.ports
    .map((port) => ({ port, point: frame.project(port.at) }))
    .filter(({ point, port }) => frame.visible(point) && (role(port.id) ||
      port.id === opts.selectedPort || opts.survey?.readings.get(port.id)?.match !== false))
    .sort((a, b) => priority(a.port) - priority(b.port));
  for (const { point, port } of visible) {
    const art = sites[port.id] && frame.zoom === 'world' && !small;
    occupied.push(rect(point.x - 6, point.y - 6, 12, 12));
    if (art) occupied.push(rect(point.x - 25, point.y - 52, 50, 48));
  }
  return visible.map(({ port, point }) => {
    const badge = opts.survey?.readings.get(port.id)?.badge;
    const text = portText(port, small) + (badge ? ' ' + badge : ''),
      active = role(port.id);
    const font = small ? 10 : 12;
    const width =
      Math.ceil(Array.from(text).reduce((n, c) => n + font * (c.charCodeAt(0) < 128 ? 0.63 : 1), 0)) +
      (small ? 26 : 34);
    // Fan out industrial endpoints by row and column around the factory.
    const sign = port.kind === 'store' ? 1 : port.at.z < -6 ? -1 : 1;
    const dx = port.kind === 'store' ? 0 : port.at.x < 44 ? -1 : 1;
    const offsets = [0, -1, 1, -2, 2].sort((a, b) => Math.abs(a - dx) - Math.abs(b - dx));
    let label: Label | undefined;
    for (let row = 0; row < 6 && !label; row++) {
      for (const side of [sign, -sign]) {
        for (const col of offsets) {
          const x = limit(Math.round(point.x - width / 2 + col * (width / 2 + 16)), 4, w - width - 4);
          const y = Math.round(point.y - tall / 2 + side * ((small ? 25 : 41) + row * (tall + 5)));
          const box = rect(x, y, width, tall);
          if (y >= 3 && y + tall <= h - 3 && !occupied.some((b) => overlaps(box, b))) {
            label = box;
            break;
          }
        }
        if (label) break;
      }
    }
    if (label) occupied.push(label);
    return { port, point, text, role: active, label };
  });
}

const symbols = {
  store: 'M2 14V5L8 2L14 5V14H11V8H5V14ZM7 14V11H9V14Z',
  mill: 'M1 3H15L10 9V14H6V9ZM6 5H10L8 8Z',
  output: 'M2 7H9V3L15 8L9 13V9H2ZM2 2H6V4H4V12H6V14H2Z',
};

function markers(opts: NetworkMapOptions, frame: Chart, extra: Point[], tabs: Label[]) {
  const positioned = portLabels(opts, frame, extra, tabs);
  let leaders = '',
    pins = '',
    names = '',
    drawings = '';
  for (const { port, point, text, role, label } of positioned) {
    const attr = `data-nm-port="${escape(port.id)}"`;
    const reading = opts.survey?.readings.get(port.id);
    const detail = reading?.hint ?? port.blocked;
    const tip = escape(
      (role === '发' ? '发货 · ' : role === '供' ? '候选供仓 · ' : role ? '收货 · ' : '') +
        port.name + (detail ? ' · ' + detail : ''),
    );
    const selected = port.id === opts.selectedPort;
    const style = `nm-${port.kind}${selected ? ' nm-selected' : ''}${role ? ' nm-endpoint' : ''}${reading?.issue || port.blocked ? ' nm-blocked' : reading?.need ? ' nm-need' : ''}${role === '供' ? ' nm-alternate' : ''}${reading?.match === false ? ' nm-muted' : ''}`;
    const large = frame.zoom !== 'world' || port.kind === 'store';
    drawings += elevation(port, point, frame);
    pins += `<g ${attr} transform="translate(${xy(point)})" class="nm-pin ${style}">
      <title>${tip}</title>
      ${selected ? '<circle r="14" fill="none" stroke="#19252c" stroke-dasharray="3 2"/>' : ''}
      <path d="M-5-5H5V5H-5Z" fill="currentColor" stroke="#14242c" stroke-width="1.8" transform="${port.kind === 'store' ? 'rotate(45)' : 'rotate(0)'} scale(${large ? 1 : 0.62})"/>
      <circle r="${large ? 2 : 1.4}" fill="#152228"/>
      <circle r="${large ? 10 : 4}" fill="transparent"/>
    </g>`;
    if (!label) continue;
    const { x, y, w, h } = label;
    const lineEnd = { x: limit(point.x, x + 5, x + w - 5), y: point.y < y ? y : y + h };
    leaders += `<path d="M${xy(point)}L${xy(lineEnd)}" class="nm-lead"/>`;
    names += `<button type="button" class="nm-port ${style}" ${attr} aria-pressed="${selected}" aria-label="${tip}" title="${tip}"
        style="left:${x}px;top:${y}px;width:${w}px;height:${h}px">
      <b>${role || `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="${symbols[port.kind]}" fill-rule="evenodd"/></svg>`}</b>
      <span>${escape(text)}</span>
    </button>`;
  }
  return { leaders, pins, names, drawings };
}

const menu = [
  ['world', '全图', '查看完整地形和所有仓站'],
  ['yard', '07 近景', '放大检修院和洗矿地块'],
  ['route', '适配', '框选整条线路或全部匹配站点'],
  ['port', '聚焦', '放大当前站点附近'],
] as const;
const template = `<div class="nm-view" role="group" aria-label="物流航图，北朝上">
  <canvas aria-hidden="true"></canvas>
  <svg class="nm-chart" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
    <g class="nm-base"></g><g class="nm-traffic"></g><g class="nm-preview"></g>
  </svg>
  <div class="nm-labels"></div><div class="nm-via"></div>
  <span class="nm-coord"></span>
</div>
<div class="nm-bar">
  <div class="nm-key"><span><i class="nm-me"></i>我</span><span><i class="nm-current"></i>所选</span>
    <span><i class="nm-known"></i>已有</span><span><i class="nm-off"></i>停发</span></div>
  <select class="nm-find" aria-label="定位仓站" title="只移动视野，保留线路草稿"></select>
  <div class="nm-zoom" role="group" aria-label="地图范围">
    ${menu.map(([id, name, tip]) => `<button type="button" title="${tip}" data-nm-zoom="${id}">${name}</button>`).join('')}
  </div>
</div>`;

// Also separate nearby waypoint numbers without changing the route geometry.
export function waypointLabels(frame: Chart, points: Point[], ports: NetworkPort[]) {
  const tags: Point[] = [];
  const anchors = ports.map((p) => frame.project(p.at));
  const offsets = [
    [0, 0],
    [0, -25],
    [0, 25],
    [-25, 0],
    [25, 0],
    [-19, -19],
    [19, -19],
    [-19, 19],
    [19, 19],
  ];
  for (const point of points) {
    if (!frame.visible(point)) {
      tags.push(point);
      continue;
    }
    const candidates = offsets
      .map(([dx, dy]) => (dx || dy ? { x: point.x + dx, y: point.y + dy } : point))
      .filter((pt) => frame.visible(pt, 12) && tags.every((other) => distance(pt, other) >= 24));
    tags.push(candidates.find((pt) => anchors.every((a) => distance(pt, a) >= 18)) ?? candidates[0] ?? point);
  }
  return tags;
}

function traffic(opts: NetworkMapOptions, frame: Chart, ports: PortIndex) {
  const showPlan = opts.showPlan !== false;
  const visible = opts.routes.filter((r) => !opts.survey || routeInLens(r, opts.survey));
  const routes = visible
    .filter((r) => !(showPlan && r.id === opts.selectedRoute))
    .map((route) => {
      const selected = route.id === opts.selectedRoute;
      const key = !opts.editing && opts.onRoute ? route.id : undefined;
      if (route.auto && !route.flight) {
        const origin = opts.survey?.origins.get(route.id);
        const sources = origin ? [origin] : route.auto.sources;
        return sources.map((from) => track(frame, routePoints({ ...route, from }, ports, frame),
          !route.enabled ? 'paused' : origin ? 'saved' : 'ghost', key)).join('');
      }
      return track(
        frame,
        routePoints(route, ports, frame),
        selected && !showPlan ? 'plan' : route.flight || route.enabled ? 'saved' : 'paused',
        key,
      );
    })
    .join('');
  const alternatives = showPlan ? (opts.plan.auto?.sources ?? [])
    .filter((id) => id !== opts.plan.from)
    .map((from) => track(frame, routePoints({ ...opts.plan, from }, ports, frame), 'ghost')).join('') : '';
  const plan = showPlan ? track(frame, routePoints(opts.plan, ports, frame), 'plan') : '';
  const pilot = frame.project(opts.feet);
  const flights = visible.flatMap((route) => plane(route, ports, frame) ?? []);
  const receivers = (opts.receivers ?? []).map((to) =>
    track(frame, routePoints({ ...opts.plan, from: opts.plan.from || opts.plan.auto?.sources[0] || '', to }, ports, frame), 'ghost')).join('');
  const vias = showPlan ? opts.plan.via.map(frame.project) : [];
  const viaTags = waypointLabels(frame, vias, opts.ports);
  const fixed = [pilot, ...vias, ...viaTags];
  const tabs = flightLabels(frame, flights.map(f => ({pt: f.pt, id: f.route.id})),
    [...fixed, ...opts.ports.map(p => frame.project(p.at))]);
  const spots = markers(opts, frame, [...fixed, ...flights.map(f => f.pt)], [...tabs.values()]);
  let leads = '', buttons = '';
  for (const {pt, route} of flights) {
    const tab = tabs.get(route.id);
    if (!tab) continue;
    const {x, y, w, h} = tab;
    const number = String(route.id).padStart(2, '0');
    const hint = escape(`查看 ${number} · ${goods[route.item]} ×${route.flight!.amount} · ${ports.get(route.from)!.name} → ${ports.get(route.to)!.name}`);
    leads += `<path class="nm-lead" d="M${xy(pt)}L${x + w / 2} ${y + h / 2}"/>`;
    buttons += `<button type="button" data-nm-route="${route.id}" class="nm-ticket"
      title="${hint}" aria-label="${hint}" aria-pressed="${opts.selectedRoute === route.id}"
      style="left:${x}px;top:${y}px;width:${w}px;height:${h}px" ${opts.editing || !opts.onRoute ? 'disabled' : ''}>${number}</button>`;
  }
  const me = `<g transform="translate(${xy(pilot)})" class="nm-user">
    <circle r="9.5" fill="#107e7233" stroke="#126b66" stroke-width="1.5"/>
    <circle r="5.5" fill="#0f7162" stroke="white" stroke-width="2"/>
  </g>`;
  const stems = viaTags
    .map((p, i) =>
      frame.visible(vias[i]) && p !== vias[i]
        ? `<path d="M${xy(vias[i])}L${xy(p)}" class="nm-lead"/>
     <circle cx="${vias[i].x}" cy="${vias[i].y}" r="4" stroke="#18252b" fill="#ffea00"/>`
        : '',
    )
    .join('');
  const svg =
    spots.drawings + spots.leaders + routes + alternatives + receivers + plan + spots.pins + me + leads + flights.map((f) => f.svg).join('') + stems;
  const waypoints = viaTags
    .map((pt, i) => {
      if (!frame.visible(vias[i])) return '';
      const { x, z } = opts.plan.via[i];
      const hint = `航点 ${i + 1} · X ${x} Z ${z}${opts.editing ? ' · 拖动调整，点按移除' : ''}`;
      return `<button type="button" data-nm-via="${i}" aria-label="${hint}" title="${hint}"
      style="left:${pt.x}px;top:${pt.y}px" ${opts.editing ? '' : 'disabled'}>${i + 1}</button>`;
    })
    .join('');
  return { svg, waypoints, names: spots.names + buttons };
}

export function editWaypoints(via: Waypoint[], at: number, point?: Waypoint): Waypoint[] {
  const next = via.map((p) => ({ ...p }));
  if (at < 0 || at >= waypointLimit || at > via.length) return next;
  if (point) next[at] = { ...point };
  else next.splice(at, 1);
  return next;
}

interface Drag {
  id: number;
  index: number;
  node: HTMLElement;
  start: Point;
  moved: boolean;
}

class NetworkMap {
  private root = document.createElement('div');
  private view: HTMLElement;
  private canvas: HTMLCanvasElement;
  private coord: HTMLElement;
  private preview: SVGGElement;
  private frame!: Chart;
  private options!: NetworkMapOptions;
  private ports = new Map<string, NetworkPort>();
  private zoom: Zoom = 'world';
  private locate?: string;
  private finder: HTMLSelectElement;
  private drag?: Drag;
  private skipClick = false;
  private cursor?: Waypoint;

  constructor(el: HTMLElement) {
    this.root.className = 'wa-network-map';
    this.root.innerHTML = template;
    this.view = this.root.querySelector('.nm-view')!;
    this.finder = this.root.querySelector('.nm-find')!;
    this.finder.onchange = () => {
      this.locate = this.finder.value || undefined;
      this.zoom = this.locate ? 'port' : 'world';
      this.draw();
    };
    this.canvas = this.view.querySelector('canvas')!;
    this.coord = this.view.querySelector('.nm-coord')!;
    this.preview = this.view.querySelector('.nm-preview')!;
    el.replaceChildren(this.root);
    this.root.onclick = (e) => this.click(e);
    this.root.onpointerdown = (e) => this.startDrag(e);
    this.view.onpointermove = (e) => this.move(e);
    this.view.onpointerup = (e) => this.finishDrag(e);
    this.view.onpointercancel = (e) => this.finishDrag(e, true);
    this.view.onpointerleave = () => {
      if (!this.drag) this.resetCursor();
    };
    this.view.onkeydown = (e) => this.key(e);
    this.view.onblur = () => this.resetCursor();
    // No document or window listeners. A removed map can be collected as a unit.
    new ResizeObserver(() => this.draw()).observe(this.view);
  }

  update(opts: NetworkMapOptions) {
    this.options = opts;
    this.ports = new Map(opts.ports.map((p) => [p.id, p]));
    if (this.locate && !this.ports.has(this.locate)) this.locate = undefined;
    this.finder.replaceChildren(new Option(`定位 ${opts.ports.length} 站`, ''),
      ...opts.ports.map(p => new Option(p.name, p.id)));
    this.finder.value = this.locate ?? '';
    this.draw();
  }

  private draw() {
    const opts = this.options,
      w = this.view.clientWidth,
      h = this.view.clientHeight;
    if (!opts || !w || !h) return;
    const focus = this.ports.get(this.locate ?? opts.selectedPort ?? '') ?? this.ports.get(opts.plan.from) ?? this.ports.get(opts.plan.to);
    const ids = new Set([opts.plan.to, ...(opts.receivers ?? []), ...(opts.plan.auto?.sources ?? [opts.plan.from])]);
    const points: Waypoint[] = opts.ports.filter((p) => opts.showPlan === false ?
      opts.survey?.readings.get(p.id)?.match !== false : ids.has(p.id)).map((p) => p.at);
    if (opts.showPlan !== false) points.push(...opts.plan.via);
    const frame = networkProjection(w, h, this.zoom, focus?.at, points);
    const last = this.frame;
    if (
      !last ||
      last.w !== w ||
      last.h !== h ||
      last.zoom !== this.zoom ||
      last.scale !== frame.scale ||
      last.left !== frame.left ||
      last.top !== frame.top
    ) {
      this.view.querySelector('.nm-base')!.innerHTML = ground(frame, this.canvas);
    }
    this.frame = frame;
    this.drag = undefined;
    this.root.classList.toggle('nm-editing', opts.editing);
    this.root.classList.toggle('nm-small', w < 530 || h < 205);
    this.root.classList.toggle('nm-narrow', w < 410);
    this.view.tabIndex = opts.editing ? 0 : -1;
    this.view.setAttribute(
      'aria-label',
      opts.editing ? '点击空白处添加航点，拖动编号调整或点击删除。方向键定位，回车添加。' : '物流航图，北朝上',
    );
    this.root
      .querySelectorAll<HTMLElement>('[data-nm-zoom]')
      .forEach((button) => button.setAttribute('aria-pressed', String(button.dataset.nmZoom === this.zoom)));
    const { svg, waypoints, names } = traffic(this.locate ? { ...opts, selectedPort: this.locate } : opts, frame, this.ports);
    this.view.querySelector('.nm-traffic')!.innerHTML = svg;
    this.view.querySelector('.nm-labels')!.innerHTML = names;
    this.view.querySelector('.nm-via')!.innerHTML = waypoints;
    this.resetCursor();
  }

  private local(e: MouseEvent): Point {
    const bounds = this.view.getBoundingClientRect();
    return {
      x: ((e.clientX - bounds.left) * this.frame.w) / bounds.width,
      y: ((e.clientY - bounds.top) * this.frame.h) / bounds.height,
    };
  }

  private click(e: MouseEvent) {
    if (this.skipClick && e.detail) {
      this.skipClick = false;
      return;
    }
    const opts = this.options;
    const target = e.target as Element;
    const zoom = target.closest<HTMLElement>('[data-nm-zoom]')?.dataset.nmZoom as Zoom | undefined;
    if (zoom) {
      this.locate = undefined;
      this.finder.value = '';
      this.zoom = zoom;
      this.draw();
      return;
    }
    const port = target.closest<HTMLElement>('[data-nm-port]')?.dataset.nmPort;
    if (port) {
      const match = this.ports.get(port);
      if (match) {
        this.locate = undefined;
        opts.onPort(match);
      }
      return;
    }
    const route = target.closest<HTMLElement>('[data-nm-route]')?.dataset.nmRoute;
    if (!opts.editing) {
      if (route) {
        this.locate = undefined;
        opts.onRoute?.(Number(route));
      }
      return;
    }
    if (!this.view.contains(target)) return;
    const via = target.closest<HTMLElement>('[data-nm-via]')?.dataset.nmVia;
    if (via !== undefined) {
      opts.onVia(editWaypoints(opts.plan.via, Number(via)));
      return;
    }
    const pt = this.local(e);
    if (this.frame.inBounds(pt)) this.add(this.frame.unproject(pt));
  }

  private add(point: Waypoint) {
    const { plan, onVia } = this.options;
    if (plan.via.length >= waypointLimit) {
      this.coord.textContent = '已满 · 可拖动编号';
      return;
    }
    onVia(editWaypoints(plan.via, plan.via.length, point));
  }

  private resetCursor() {
    this.cursor = undefined;
    this.preview.replaceChildren();
    this.coord.textContent = this.options.editing ? `航点 ${this.options.plan.via.length} / ${waypointLimit}` : '';
  }

  private ghost(point: Waypoint, index: number) {
    this.cursor = point;
    this.coord.textContent = `X ${point.x}　Z ${point.z}`;
    const { plan, editing } = this.options;
    if (!editing || index >= waypointLimit) {
      this.preview.replaceChildren();
      return;
    }
    const draft = { ...plan, via: editWaypoints(plan.via, index, point) };
    this.preview.innerHTML =
      track(this.frame, routePoints(draft, this.ports, this.frame), 'ghost') +
      `<path d="M-9 0H9M0-9V9" stroke="#0f212a" stroke-width="1.5" transform="translate(${xy(this.frame.project(point))})"/>`;
  }

  private startDrag(e: PointerEvent) {
    this.skipClick = false;
    if (!this.options.editing || !e.isPrimary || e.button !== 0) return;
    const node = (e.target as Element).closest<HTMLElement>('[data-nm-via]');
    if (!node) return;
    this.drag = { id: e.pointerId, index: Number(node.dataset.nmVia), node, start: this.local(e), moved: false };
    node.setPointerCapture(e.pointerId);
  }

  private move(e: PointerEvent) {
    if (!e.isPrimary) return;
    const pt = this.local(e);
    const drag = this.drag;
    if (drag) {
      if (e.pointerId !== drag.id) return;
      if (!drag.moved && distance(pt, drag.start) < 4) return;
      drag.moved = true;
      const point = this.frame.unproject({ x: limit(pt.x, 0, this.frame.w), y: limit(pt.y, 0, this.frame.h) });
      const pos = this.frame.project(point);
      drag.node.style.left = pos.x + 'px';
      drag.node.style.top = pos.y + 'px';
      this.ghost(point, drag.index);
    } else if (this.frame.inBounds(pt) && !(e.target as Element).closest('button,[data-nm-port]')) {
      this.ghost(this.frame.unproject(pt), this.options.plan.via.length);
    } else this.resetCursor();
  }

  private finishDrag(e: PointerEvent, cancelled = false) {
    if (this.drag?.id !== e.pointerId) return;
    const { moved, index } = this.drag;
    this.drag = undefined;
    if (!moved) return;
    this.skipClick = true;
    if (cancelled || !this.cursor) this.draw();
    else this.options.onVia(editWaypoints(this.options.plan.via, index, this.cursor));
  }

  private key(e: KeyboardEvent) {
    if (!this.options.editing || e.metaKey || e.ctrlKey || e.altKey) return;
    const el = e.target as HTMLElement;
    const via = this.options.plan.via;
    const index = el.dataset.nmVia === undefined ? via.length : Number(el.dataset.nmVia);
    if (el !== this.view && index === via.length) return;
    const current = via[index] ?? this.cursor ?? this.frame.unproject({ x: this.frame.w / 2, y: this.frame.h / 2 });
    const dx = Number(e.key === 'ArrowRight') - Number(e.key === 'ArrowLeft');
    const dz = Number(e.key === 'ArrowDown') - Number(e.key === 'ArrowUp');
    if (dx || dz) {
      const n = e.shiftKey ? 5 : 1;
      const first = this.frame.unproject({ x: 0, y: 0 });
      const last = this.frame.unproject({ x: this.frame.w, y: this.frame.h });
      const point = { x: limit(current.x + dx * n, first.x, last.x), z: limit(current.z + dz * n, first.z, last.z) };
      if (index === via.length) this.ghost(point, index);
      else {
        this.options.onVia(editWaypoints(via, index, point));
        this.view.querySelector<HTMLElement>(`[data-nm-via="${index}"]`)?.focus({ preventScroll: true });
      }
    } else if (e.key === 'Enter' && index === via.length) this.add(current);
    else if ((e.key === 'Delete' || e.key === 'Backspace') && index < via.length) {
      this.options.onVia(editWaypoints(via, index));
      this.view.focus({ preventScroll: true });
    } else return;
    e.preventDefault();
    e.stopPropagation();
  }
}

const mounted = new WeakMap<HTMLElement, NetworkMap>();
export function renderNetworkMap(el: HTMLElement, options: NetworkMapOptions): void {
  let chart = mounted.get(el);
  if (!chart || !el.firstElementChild?.classList.contains('wa-network-map')) {
    chart = new NetworkMap(el);
    mounted.set(el, chart);
  }
  chart.update(options);
}
