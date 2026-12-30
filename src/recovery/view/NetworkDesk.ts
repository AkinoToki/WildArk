import { dispatchStrip, queueLabel, queueReading } from './DispatchStrip';
import { acceptsSource, suggestedSources, reservedInbound as incoming } from '../sim/autoSupply';
import { lenses, surveyBar, surveyNetwork, type Lens } from './NetworkOverview';
import { recentProduction, recentArrivals } from '../sim/networkMetrics';
import { chartBounds, routeDistance, routeTicks } from '../sim/airway';
import {
  accessPort,
  autoPreview,
  checkPlan,
  checkWave,
  dispatchBoard,
  saveWave,
  distributionPorts,
  moveStock,
  previewLoad,
  removeRoute,
  routeDiagnosis,
  saveRoute,
  toggleRoute,
} from '../sim/distribution';
import {
  batchLimit,
  convoyLimit,
  routeLimit,
  storageLimit,
  supplierLimit,
  waypointLimit,
  type NetworkPort,
  type NetworkResult,
  type RoutePlan,
  type SupplyRoute,
} from '../sim/distributionTypes';
import { hasGear } from '../sim/gear';
import { describe, flat, goods, recipes, stations, supplies, type Cargo, type Supply } from '../sim/homestead';
import { TICK_MS, type RecoverySnapshot, type Vec3Like } from '../sim/types';
import type { RegionId } from '../../world/WorldRegistry';
import { portFeet } from '../world/RegionalSites';
import { loadoutArt } from './LoadoutArt';
import { renderNetworkMap } from './NetworkMap';
import './networkDesk.css';

type Panel = 'storage' | 'plan';
type Pick = 'from' | 'to' | 'via';
type Quantity = 'batch' | 'reserve' | 'target';
interface NetworkView {
  s: RecoverySnapshot;
  feet: Vec3Like;
  ports: NetworkPort[];
  routes: SupplyRoute[];
  closest: NetworkPort;
  atPort: ReturnType<typeof portFeet>;
}

const icon = (path: string) =>
  `<svg class="nw-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>`;
const pin = icon('M3 11 21 3l-8 18-2-8-8-2Z');
const clock = icon('M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM10 9v6m4-6v6');
const add = icon('M12 4v16M4 12h16');
const edit = icon('M4 20v-4L17 3l4 4L8 20ZM14 6l4 4');
const swap = icon('M4 9h16l-4-4m4 10H4l4 4');
const warehouse = icon('M3 20V8l9-5 9 5v12h-4v-9H7v9ZM8 14h8M8 17h8M8 20h8');
const path = icon('M4 17h12a4 4 0 1 0 0-8H8M11 5 7 9l4 4M5 17a2 2 0 1 1-4 0 2 2 0 1 1 4 0');
const trash = icon('M3 6h18M9 5V3h6v2M6 6l1 15h10l1-15m-8 4v7m4-7v7');
const serial = (n: number) => String(n).padStart(2, '0');
const distance = (p: NetworkPort, feet: Vec3Like) => Math.round(Math.hypot(flat(p.at, feet), p.at.y - feet.y));
const disabled = (blocked: boolean) => (blocked ? 'disabled' : '');
const portKind = { store: '仓储站', mill: '破碎机中转箱', output: '产线成品口' };

function findPort(v: NetworkView, id: string) {
  return v.ports.find((p) => p.id === id);
}
function cargoOptions(from?: NetworkPort, to?: NetworkPort): Supply[] {
  if (from?.kind === 'output' && to?.kind === 'mill') return [];
  if (from?.kind === 'output') return ['metal', 'brick'];
  if (to?.kind === 'mill') return ['ore'];
  return supplies;
}

function replenishment(v: NetworkView, id: string) {
  const index = stations.findIndex((station) => id === 'post:' + station.id);
  if (index < 0) return '';
  const local: Partial<Cargo> = stations[index].yield;
  const names = supplies
    .filter((k) => local[k])
    .map((k) => goods[k])
    .join('、');
  const repaired = v.s.homestead?.stops[index].restored;
  return `<small>${repaired ? '已修复 · ' : '修复后'}循环线路可自动补给${names}，与手动取货共用冷却。</small>`;
}

// Copy only the authored fields. Editing must never mutate a saved route or
// carry its flight, delivery count or enabled state into another order.
function copyPlan(r: RoutePlan): RoutePlan {
  const { from, to, item, batch, reserve, target, via, repeat } = r;
  return { from, to, item, batch, reserve, target, via: via.map((p) => ({ ...p })), repeat,
    ...(r.auto ? { auto: { ...r.auto, sources: [...r.auto.sources] } } : {}) };
}
function newPlan(v: NetworkView, start: NetworkPort, item: Supply): RoutePlan {
  const other = v.ports.find((p) => p.kind === 'store' && p.id !== start.id)!;
  const [from, to] = start.kind === 'mill' ? [other, start] : [start, other];
  const choices = cargoOptions(from, to);
  return {
    from: from.id,
    to: to.id,
    item: choices.includes(item) ? item : choices[0],
    batch: 4,
    reserve: 0,
    target: 12,
    via: [],
    repeat: true,
  };
}

function portMenu(v: NetworkView, field: 'port' | 'from' | 'to', value: string) {
  const title = { port: '查看站点', from: '发货站', to: '收货站' }[field];
  const kinds =
    field === 'port' ? ['store', 'output', 'mill'] : field === 'from' ? ['store', 'output'] : ['store', 'mill'];
  const groups = kinds
    .map((kind) => {
      const members = v.ports.filter((p) => p.kind === kind);
      if (!members.length) return '';
      return `<optgroup label="${portKind[members[0].kind]}">${members
        .map(
          (p) =>
            `<option value="${p.id}" ${value === p.id ? 'selected' : ''}>${p.name}${p.blocked ? ' · ' + p.blocked : ''}</option>`,
        )
        .join('')}</optgroup>`;
    })
    .join('');
  return `<select aria-label="${title}" data-net-field="${field}">
    ${!findPort(v, value) ? '<option value="" selected disabled>原站已拆除，请改选</option>' : ''}${groups}
  </select>`;
}

function numeric(field: string, name: string, n: number, min: number, max: number, step = 1, index?: number) {
  return `<input type="number" inputmode="${min < 0 ? 'text' : 'numeric'}" autocomplete="off"
    aria-label="${name}" title="${name} · ${min}–${max}${step > 1 ? '，仅限偶数' : ''}"
    data-net-field="${field}" ${index !== undefined ? `data-index="${index}"` : ''}
    value="${Number.isFinite(n) ? n : ''}" min="${min}" max="${max}" step="${step}" required>`;
}

function buildHint(v: NetworkView, port: NetworkPort) {
  const local = port.id === v.closest.id;
  return `<div class="nw-build">
    <div><b>${warehouse} ${recipes.warehouse.name}</b><small>${describe(recipes.warehouse.cost)}　·　每种可存 ${storageLimit} 件</small></div>
    ${local ? '' : `<button data-net="nearest" title="${v.closest.name}">最近仓站</button>`}
    <button data-net="build">${add} 建造仓库</button>
  </div>`;
}

function stockPage(v: NetworkView, port: NetworkPort, item: Supply, amount: number) {
  const near = accessPort(port, v.atPort(port));
  const out = port.kind === 'output';
  const mill = port.kind === 'mill';
  const request = v.routes.find((r) => r.auto && r.to === port.id && r.item === item);
  const choices = cargoOptions(out ? port : undefined, mill ? port : undefined);
  const cells = choices
    .map((key) => {
      const available = port.stock[key] ?? 0;
      const onHand = v.s.homestead?.cargo[key] ?? 0;
      const enRoute = incoming(v.routes, port.id, key);
      return `<button data-net="cargo" data-item="${key}" aria-pressed="${item === key}">
      ${loadoutArt(key)}
      <span>${goods[key]}<strong>${available}</strong></span>
      <small>${enRoute ? '在途 +' + enRoute : out ? '折算库存' : '行囊 ' + onHand}</small>
    </button>`;
    })
    .join('');
  const summary = out
    ? '成品口只读 · 1 铁锭可运送 2 铁件'
    : mill
      ? '中转箱自动投矿，可就近取回未投矿料'
      : '各仓库存独立 · 先存入货物，再编排线路';
  return `<div class="nw-port-line">
      ${portMenu(v, 'port', port.id)}
      ${
        near || out
          ? `<button data-net="pin" title="导航至${port.name}">${pin} ${distance(port, v.atPort(port))} m</button>`
          : `<span>${distance(port, v.atPort(port))} m</span>`
      }
    </div>
    <div class="nw-status">
      <span class="${near ? 'nw-online' : ''}">${out ? '只读' : near ? '可' + (mill ? '取货' : '存取') : '远程查看'}</span>
      <span>${port.blocked || summary}</span>
    </div>
    <div class="nw-stock-cells">${cells}</div>
    ${replenishment(v, port.id)}
    <div class="nw-transfer">
      ${
        out
          ? `<span>${goods[item]}转运至各仓库</span>`
          : near
            ? `<label>数量 ${numeric('quantity', '存取数量', amount, 1, storageLimit)}</label>
          <div class="nw-move"></div>`
            : `<button data-net="pin">${pin} 导航至这里，靠近后${mill ? '取货' : '存取'}</button>`
      }
    </div>
    <div class="nw-storage-actions">
      ${out ? '' : `<button data-net="destination">设为收货站</button>
        <button data-net="refill" title="为${port.name}管理${goods[item]}自动配送">${request ? '查看补货单' : '自动补到此'}</button>`}
      ${mill ? '' : `<button data-net="source" class="nw-primary">${path} 从这里发${goods[item]}</button>`}
    </div>`;
}

function transferControls(v: NetworkView, port: NetworkPort, item: Supply, amount: number) {
  const n = port.stock[item] ?? 0;
  const bag = v.s.homestead?.cargo[item] ?? 0;
  const free = storageLimit - n - incoming(v.routes, port.id, item);
  const valid = Number.isSafeInteger(amount) && amount > 0;
  const deposit = !valid
    ? '请输入正整数'
    : bag < amount
      ? '行囊不足'
      : free < amount
        ? '仓位不足，已为在途物资留位'
        : '';
  const withdraw = !valid ? '请输入正整数' : n < amount ? '库存不足' : '';
  return `${
    port.kind === 'mill'
      ? ''
      : `<button data-net="deposit" ${disabled(!!deposit)} title="${deposit || '从行囊存入'}">存入</button>`
  }
    <button data-net="withdraw" ${disabled(!!withdraw)} title="${withdraw || '取回行囊'}">取出</button>`;
}

function autoSheet(v: NetworkView, p: RoutePlan, pick: Pick, id?: number, locked = false, extra: string[] = []) {
  const a = p.auto!;
  const to = findPort(v, p.to);
  const items = supplies.map((k) =>
    `<button data-net="item" data-item="${k}" aria-pressed="${p.item === k}" ${disabled(to?.kind === 'mill' && k !== 'ore')}>${goods[k]}</button>`).join('');
  const flow = a.strategy === 'flow';
  const also = flow && !id ? v.ports.map((port, index) => {
    if (port.id === p.to || port.kind === 'output' || (port.kind === 'mill' && p.item !== 'ore')) return '';
    const issue = a.sources.includes(port.id) ? '已供货' :
      v.routes.some((r) => r.auto && r.to === port.id && r.item === p.item) ? '已有单' : '';
    const included = extra.includes(port.id);
    return `<button data-net="receiver" data-id="${index}" aria-pressed="${included}" ${disabled(!!issue)}>
      ${included ? '✓' : '+'} ${port.name}${issue ? ' · ' + issue : ''}</button>`;
  }).join('') : '';
  const sources = v.ports.map((port, index) => {
    if (port.id === p.to || extra.includes(port.id) || !acceptsSource(port, p.item)) return '';
    const active = a.sources.includes(port.id);
    const n = port.stock[p.item] ?? 0;
    const post = stations.findIndex((d) => 'post:' + d.id === port.id && !!(d.yield as Partial<Cargo>)[p.item]);
    const hint = port.blocked || (post >= 0 && v.s.homestead?.stops[post].restored ? '可采补' : '');
    return `<button data-net="supplier" data-id="${index}" aria-pressed="${active}" title="${port.name} · ${hint || '库存 ' + n}">
      <i>${active ? '✓' : '+'}</i><span>${port.name}</span><small>${hint}</small><b>${n}</b></button>`;
  }).join('');
  const integer = (key: string, label: string, value: number, lo: number, hi: number) =>
    `<label>${label}${numeric(key, label, value, lo, hi)}</label>`;
  return `<div class="nw-plan-head"><b>${id === undefined ? '自动补货' : '补货单 ' + serial(id)}</b>
    ${id === undefined ? '' : `<button data-net="reset" ${disabled(locked)}>还原</button>`}
    <button data-net="new-auto">${add} 新单</button></div>
    <fieldset class="nw-auto" ${disabled(locked)}>
      <div class="nw-port-line"><button data-net="to" aria-pressed="${pick === 'to'}">收货站</button>${portMenu(v, 'to', p.to)}</div>
      <div class="nw-items">${items}</div>
      <div class="nw-supply-head"><button data-net="from" aria-pressed="${pick === 'from'}">供货站 ${a.sources.length}/${supplierLimit}</button>
        <small>可在地图多选</small><button data-net="suggest">推荐供仓</button><button data-net="clear-supply">清空</button></div>
      <div class="nw-sources">${sources}</div>
      <div class="nw-amounts">
        ${integer('low','低于',a.low,1,storageLimit)}
        ${integer('target','补至',p.target,1,storageLimit)}
        ${integer('batch','每趟上限',p.batch,1,batchLimit)}
        ${integer('reserve','每仓保留',p.reserve,0,storageLimit)}
      </div>
      <div class="nw-options">
        <button data-net="near" aria-pressed="${a.strategy === 'near'}">就近优先</button>
        <button data-net="surplus" aria-pressed="${a.strategy === 'stock'}">余量优先</button>
        <button data-net="flow" aria-pressed="${flow}">协同分配</button>
        <button data-net="urgent" aria-pressed="${a.urgent}" title="连续三次加急后，让常规线路先发一趟">${a.urgent ? '已加急' : '加急'}</button>
      </div>
      ${flow ? '<small>共用库存按需分配，优先让出唯一货源。料斗积压时暂缓发矿。</small>' : ''}
      ${also ? `<div class="nw-extra"><b>增选收货站 · 共 ${extra.length + 1} 站</b>
        <div>${also}</div></div>` : ''}
    </fieldset><div class="nw-preview"></div>`;
}

function autoEstimate(v: NetworkView, p: RoutePlan, id: number | undefined, error: string) {
  const report = !error && autoPreview(v.s, p, id);
  let body = '';
  if (report) {
    const { winner, inbound, stock, demand, reason } = report;
    const dst = findPort(v, p.to)!;
    const eta = winner ? routeTicks(winner.port.at, dst.at, p.via, hasGear(v.s.homestead, 'relay')) * TICK_MS / 1000 : 0;
    const basis = report.shared ? '协同分配' : report.diverted ? '自动分流' : p.auto!.strategy === 'near' ? Math.round(winner?.distance ?? 0) + ' m' :
      '余量 ' + (winner?.available ?? 0);
    const next = winner ? winner.harvest ? winner.port.name + ' · 等待采补' :
      winner.port.name + ' ×' + winner.amount + '　' + basis + ' · 约 ' + eta + ' s' : reason;
    body = `<div class="nw-counts"><span>收站 <b>${stock}</b>　 在途 <b>${inbound}</b></span><span>待补 <b>${demand}</b> 件</span></div>
      <div class="nw-dispatch">${winner ? '预计下趟　' : ''}${next}</div>
      <small class="nw-auto-rule">${!winner && demand && !report.blocked && !dst.blocked && report.bids.every((b) => !b.port.stock[p.item])
        ? '供货站暂无现货，可存入' + goods[p.item] + '或改选有存货的站点。'
        : '现货与在途合计低于 ' + p.auto!.low + ' 件时启动，分趟补到 ' + p.target + ' 件。'}</small>`;
  }
  return `<div role="status">${error ? `<div class="nw-error">${error}</div>` : body}</div>
    <div class="nw-save"><button data-net="save" class="nw-primary" ${disabled(!!error)}>${id === undefined ? '创建' : '更新'}并启用补货单</button></div>`;
}


function routeSheet(v: NetworkView, p: RoutePlan, pick: Pick, id?: number, locked = false) {
  const from = findPort(v, p.from);
  const to = findPort(v, p.to);
  const even = from?.kind === 'output' && p.item === 'metal';
  const allowed = cargoOptions(from, to);
  const canSwap = from?.kind === 'store' && to?.kind === 'store';
  const endpoint = (side: 'from' | 'to', title: string) => `<div class="nw-port-line">
    <button data-net="${side}" aria-pressed="${pick === side}" title="在地图上选择${title}">${title}</button>
    ${portMenu(v, side, p[side])}</div>`;
  const items = supplies
    .map(
      (key) =>
        `<button data-net="item" data-item="${key}" aria-pressed="${p.item === key}" ${disabled(!allowed.includes(key))}>
      ${goods[key]}</button>`,
    )
    .join('');
  const qty = (key: Quantity, title: string, min: number, max: number, step = 1) =>
    `<label>${title}${numeric(key, title, p[key], min, max, step)}</label>`;
  const fromCount = from?.stock[p.item] ?? 0;
  const toCount = to?.stock[p.item] ?? 0;
  const moving = incoming(v.routes, p.to, p.item);
  return `<div class="nw-plan-head">
      <b>${id === undefined ? '新建线路' : `线路 ${serial(id)}${locked ? (p.repeat ? ' · 循环在途' : ' · 单次在途') : ''}`}</b>
      ${id === undefined ? '' : `<button data-net="reset" ${disabled(locked)}>还原</button>`}
      <button data-net="swap" ${disabled(locked || !canSwap)} title="互换仓库并倒转途经点">${swap} 反向</button>
    </div>
    <fieldset ${disabled(locked)}>
      ${endpoint('from', '发货站')}${endpoint('to', '收货站')}
      <div class="nw-items">${items}</div>
      <div class="nw-counts"><span>发站 <b>${fromCount}</b></span><span>收站 <b>${toCount}</b>　·　在途 <b>${moving}</b></span></div>
      <div class="nw-amounts">
        ${qty('batch', '每趟上限', even ? 2 : 1, batchLimit, even ? 2 : 1)}
        ${qty('reserve', '发站保留', 0, storageLimit, even ? 2 : 1)}
        ${qty('target', '目标存量', even ? 2 : 1, storageLimit)}
      </div>
      <small>${
        even
          ? '1 锭折 2 铁件，上限和保留量须为偶数'
          : to?.kind === 'mill'
            ? '矿料送到中转箱，破碎机按需取用'
            : '发站不低于保留量，收站目标含在途物资'
      }</small>
      ${replenishment(v, p.from)}
    </fieldset>
    <div class="nw-preview"></div>`;
}

function preview(v: NetworkView, p: RoutePlan, id?: number, extra: string[] = []) {
  if (extra.length) {
    const targets = [p.to, ...extra];
    const error = checkWave(v.s, p, targets);
    const gap = targets.reduce((n, to) => n + Math.max(0, p.target -
      (findPort(v, to)?.stock[p.item] ?? 0) - incoming(v.routes, to, p.item)), 0);
    return `<div class="nw-dispatch ${error ? 'nw-error' : ''}" role="status">${error ||
      '共 ' + targets.length + ' 个收站 · 距目标合计差 ' + gap + ' 件 · 分别按补货线启动'}</div>
      <div class="nw-save"><button data-net="save" class="nw-primary" ${disabled(!!error)}>启用 ${targets.length} 条协同线路</button></div>`;
  }
  const route = v.routes.find((r) => r.id === id);
  const from = findPort(v, p.from);
  const to = findPort(v, p.to);
  const relay = route?.flight?.relay ?? hasGear(v.s.homestead, 'relay');
  const error =
    from?.kind === 'output' && to?.kind === 'mill' ? '成品不能送进破碎机，请将一端改为仓库' : checkPlan(v.s, p, id);
  let travel = '';
  let status = error;
  let projection = '';
  if (p.auto && !route?.flight) return autoEstimate(v, p, id, error);
  if (from && to && !error && !p.auto) {
    const load = previewLoad(v.s, p, from, to, id);
    if (load.balance) {
      const { count, keep, receiver } = load.balance;
      projection = `回流保护 · ${count} 站按目标分配，发站保留 ${keep}，收站份额 ${receiver}。切为单次可按原留存发货。`;
    } else if (load.amount) {
      const total = p.repeat ? Math.floor(Math.min(load.available, load.capacity) / load.unit) * load.unit : load.amount;
      projection = `按现有库存，${p.repeat ? '连续可送' : '本趟送达'} ${total} 件 · 发站余 ${(from.stock[p.item] ?? 0) - total} 件 · 收站含在途 ${p.target - load.capacity + total} 件`;
    }
    status = load.reason || `本趟可发 ${goods[p.item]} ×${load.amount}`;
    const length = Math.round(routeDistance(from.at, to.at, p.via));
    travel = `${length} m　${relay ? '中继 ' : ''}${(routeTicks(from.at, to.at, p.via, relay) * TICK_MS) / 1000} s`;
  }
  if (route?.flight)
    return `<div class="nw-status">在途时不可修改，暂停后本趟仍将送达。</div>
    <div class="nw-save"><button data-net="copy">复制为新线路</button>
      <button data-net="jump">查看调度</button></div>`;
  return `<div class="nw-status ${error ? 'nw-error' : ''}" role="status"><span>${status}</span><b>${travel}</b></div>
    ${projection ? `<small class="nw-projection">${projection}</small>` : ''}
    <div class="nw-save">
      <button data-net="once" aria-pressed="${!p.repeat}" title="送达一次后自动暂停">单次</button>
      <button data-net="repeat" aria-pressed="${p.repeat}" title="收站库存不足时持续补货">循环</button>
      <button data-net="save" class="nw-primary" ${disabled(!!error)}>${route ? '更新并启用' : '创建并启用'}</button>
    </div>`;
}

function waypointBar(p: RoutePlan, pick: Pick, locked: boolean) {
  const full = p.via.length >= waypointLimit;
  const coords = p.via
    .map(
      ({ x, z }, i) =>
        `<div class="nw-xy"><b>${i + 1}</b>
      <label>X${numeric('x', `途经点 ${i + 1} X`, x, chartBounds.minX, chartBounds.maxX, 1, i)}</label>
      <label>Z${numeric('z', `途经点 ${i + 1} Z`, z, chartBounds.minZ, chartBounds.maxZ, 1, i)}</label>
      <button data-net="omit" data-id="${i}" aria-label="移除途经点 ${i + 1}">×</button>
    </div>`,
    )
    .join('');
  const tip = locked
    ? '运送中，抵达后可调整航路'
    : pick === 'via'
      ? full
        ? '拖动调整，点编号移除'
        : '点地图空白处添加，拖动调整'
      : p.auto && pick === 'from' ? '点站增减供仓 · 虚线为备选' : `点击地图选${pick === 'from' ? '发货站' : '收货站'}`;
  return `<fieldset ${disabled(locked)}>
    <div class="nw-waybar">
      <button data-net="via" aria-pressed="${pick === 'via'}">${edit} 途经点 ${p.via.length} / ${waypointLimit}</button>
      <small>${tip}</small>
      <button data-net="coordinate" ${disabled(full)}>${add} 坐标</button>
      <button data-net="clear" ${disabled(!p.via.length)}>清空</button>
    </div>
    ${coords ? `<div class="nw-coords">${coords}</div>` : ''}
  </fieldset>`;
}

function toggleButton(r: SupplyRoute) {
  const label = r.enabled ? (r.flight ? '暂停续发' : '暂停') : '启动';
  return `<button data-net="toggle" data-id="${r.id}">${label}</button>`;
}

function throughput(v: NetworkView) {
  const f = v.s.factory;
  const m = f?.unlocked && recentProduction(f);
  if (!m) return '';
  const signed = (n: number) => n > 0 ? '+' + n : String(n);
  return `<div class="nw-flow">
    <b>产线 · 近 ${m.seconds} 秒</b><span>矿料　流入 ${m.ore}　消耗 ${m.used}　净 ${signed(m.net)}</span>
    <span>成品净存　铁锭 ${signed(m.ingots)}　砖材 ${signed(m.bricks)}</span>
    <small>本次读档起统计 · 最长 60 秒</small>
  </div>`;
}

function routeTable(v: NetworkView, board: ReturnType<typeof dispatchBoard>, selected?: number, confirm?: number, watched?: number) {
  const rows = v.routes
    .map((r) => {
      const { status, blocked, source } = board.reports.get(r.id)!;
      const queue = queueLabel(board, r.id);
      const from = r.auto && !r.flight && (!source || blocked || (queue && r.auto.sources.length > 1))
        ? r.auto.sources.length + ' 个供货站' :
        findPort(v, source ?? r.from)?.name ?? '起点已拆除';
      const to = findPort(v, r.to)?.name ?? '终点已拆除';
      const f = r.flight;
      const actions =
        confirm === r.id
          ? `<button data-net="cancel">取消</button><button class="nw-danger" data-net="confirm" data-id="${r.id}">确认删除</button>`
          : `<button data-net="watch" aria-pressed="${watched === r.id}" data-id="${r.id}" title="返回世界查看实时进度">${watched === r.id ? '取消追踪' : '追踪'}</button>${toggleButton(r)}
        <button data-net="remove" data-id="${r.id}" ${disabled(!!f)} title="${f ? '在途不可删除' : '删除线路'}"
          aria-label="删除线路 ${r.id}">${trash}</button>`;
      return `<div class="nw-row" data-route="${r.id}" ${selected === r.id ? 'aria-current="true"' : ''}>
      <button data-net="edit" data-id="${r.id}" title="${f ? '查看' : '编辑'}线路 ${r.id}">
        <b>${serial(r.id)}</b><span>${from} → ${to}
          <small>${r.auto ? (r.auto.urgent ? '加急补货' : r.auto.strategy === 'flow' ? '协同分配' : '自动补货') : r.repeat ? '循环' : '单次'} · ${goods[r.item]} 每趟 ≤ ${r.batch}　保留 ${r.reserve}　${r.auto ? '低于 ' + r.auto.low + ' 补至 ' : '目标 '}${r.target}</small></span>
        ${edit}
      </button>
      <div class="nw-route-state">
        <b>${queue ? queue + ' · ' + goods[r.item] : status}</b>
        ${queue ? `<small>${queueReading(board, r.id).detail}</small>` : ''}
        ${blocked ? `<button data-net="relieve" data-id="${r.id}" data-item="${blocked.item}">分流${goods[blocked.item]} ↗</button>` : ''}
        ${f ? `<progress aria-label="线路 ${r.id} 运输进度" max="${f.duration}" value="${f.elapsed}"></progress>` : ''}
      </div>
      <span>累计送达 ${r.delivered} 件<small>近 60 秒　${recentArrivals(r, v.s.header.tick)} 件</small></span>
      <div class="nw-actions">${actions}</div>
    </div>`;
    })
    .join('');
  const flying = v.routes.filter((r) => r.flight).length;
  return `<div class="nw-table-head">
    <h3>线路调度</h3><span>线路 <b>${v.routes.length} / ${routeLimit}</b>　在途 <b>${flying} / ${convoyLimit}</b></span>
    <button data-net="new">${add} 新建线路</button>
  </div>${throughput(v)}${rows || '<div class="nw-empty">先把物资存入发货站，再选收货站和运量。也可以直接从产线成品口发货。</div>'}`;
}

const layout = `<section class="wa-network" aria-label="物流规划">
  <div class="nw-title">
    <h2>物流规划</h2>
    <span>${clock} 面板内暂停，返回世界后继续运输</span>
    <div class="nw-pages">
      <button data-net="storage">${warehouse} 仓储存取</button>
      <button data-net="plan">${path} 编排线路</button>
      <button data-net="auto">${swap} 自动补货</button>
    </div>
  </div>
  <div class="nw-trial" hidden><b>多仓试运</b>
    <span>两仓接力为旧城补 6 件木料。试着切换「余量优先」，看看哪一仓先发。改动后点「更新」生效。</span>
    <small>Esc 开运　·　Shift + L 查看　·　回 07 按 F 退出样板院</small>
  </div>
  <div class="nw-layout">
    <div class="nw-chart">
      <div class="nw-survey"></div>
      <div class="nw-map"></div>
      <div class="nw-tools"></div>
    </div>
    <section class="nw-desk" aria-label="站点和线路设置"></section>
  </div>
  <div class="nw-note" role="status" hidden></div>
  <section class="nw-routes" aria-label="线路调度"></section>
</section>`;

export class NetworkDesk {
  private root?: HTMLElement;
  private view!: NetworkView;
  private page?: Panel;
  private portId?: string;
  private item: Supply = 'wood';
  private quantity = 1;
  private lens: Lens = 'all';
  private draft?: RoutePlan;
  private editing?: number;
  private pick: Pick = 'via';
  private confirm?: number;
  private recommended = false;
  private extra: string[] = [];
  private tracking?: { world: RecoverySnapshot; id: number };

  followed(s: RecoverySnapshot) {
    if (this.tracking?.world !== s) return;
    return s.homestead?.distribution?.routes.find((r) => r.id === this.tracking!.id);
  }

  constructor(
    private readonly onChange: (message: string) => void,
    private readonly onPin: (port: NetworkPort) => void,
    private readonly onBuild: () => void,
    private readonly onFollow?: () => void,
  ) {}

  reset(portId?: string): void {
    this.extra = [];
    this.page = portId ? 'storage' : undefined;
    this.portId = portId;
    this.quantity = 1;
    this.item = 'wood';
    this.lens = 'all';
    this.recommended = false;
    this.draft = undefined;
    this.editing = undefined;
    this.confirm = undefined;
    this.pick = 'via';
    this.root = undefined;
  }

  render(panel: HTMLElement, s: RecoverySnapshot, feet: Vec3Like, trial: boolean | 'lines' | 'rescue' = false, region?: RegionId): void {
    const ports = distributionPorts(s);
    if (!ports.length) {
      panel.textContent = '请先进入营地再规划物流。';
      return;
    }
    const routes = s.homestead?.distribution?.routes ?? [];
    const atPort = portFeet(s.homestead!, feet, region);
    const closest = ports
      .filter((p) => p.kind === 'store')
      .sort(
        (a, b) => Number(accessPort(b, atPort(b))) - Number(accessPort(a, atPort(a))) || flat(a.at, atPort(a)) - flat(b.at, atPort(b)),
      )[0];
    if (!this.followed(s)) this.tracking = undefined;
    this.view = { s, feet, ports, routes, closest, atPort };
    this.selectPort(this.port);
    if (!this.page) {
      this.page = routes.length ? 'plan' : 'storage';
      if (routes.length) this.editRoute(this.followed(s) ?? routes[0]);
    }
    if (!this.root || this.root.parentElement !== panel) {
      panel.innerHTML = layout;
      this.root = panel.querySelector<HTMLElement>('.wa-network')!;
      this.bind(this.root);
    }
    this.node('.nw-trial').hidden = !trial;
    if (trial === 'rescue') {
      const arrived = routes.filter(r => r.id <= 8 && r.delivered > 0).length;
      const tip = arrived === 8 ? '两线恢复供矿，八单首批送达。试试调整保底量，观察下一轮分配。' :
        routes.find(r => r.id === 7)?.flight ? '07 正在运矿。看看同级下一单是否轮到 05 木料。' :
        routes.some(r => r.id === 7 && r.delivered) ? '第一批矿已到。检查南北两线的收料情况。' :
        '两线缺矿。点 07 追踪优先运矿，05 木料获得同级补位。';
      this.node('.nw-trial').innerHTML = `<b>断料演练　${arrived}/8</b><span>${tip}</span><small>Esc 开运　·　Shift + L 查看　·　回 07 按 F 退出</small>`;
    } else if (trial === 'lines') this.node('.nw-trial').innerHTML = '<b>双线联运</b><span>逐云供矿，南北两线外运铁件和砖材。点 05 追踪候发、起飞和到货。</span><small>Shift + L 查看调度　·　回 07 按 F 退出样板院</small>';
    this.draw();
  }

  private get port() {
    return this.view.ports.find((p) => p.id === this.portId) ?? this.view.closest;
  }
  private get plan() {
    if (this.draft) return this.draft;
    const p = newPlan(this.view, this.port, this.item);
    if (this.page === 'plan') this.draft = p;
    return p;
  }
  private get locked() {
    return !!this.view.routes.find((r) => r.id === this.editing)?.flight;
  }
  private node(selector: string) {
    return this.root!.querySelector<HTMLElement>(selector)!;
  }
  private selectPort(port: NetworkPort) {
    this.portId = port.id;
    const available = cargoOptions(
      port.kind === 'output' ? port : undefined,
      port.kind === 'mill' ? port : undefined,
    );
    if (!available.includes(this.item)) this.item = available[0];
  }

  // Keep the chart's own zoom, pointer capture and resize observer alive when
  // changing the sidebar. Numeric input only touches its derived preview.
  private draw() {
    const v = this.view;
    const stock = this.page === 'storage';
    this.node('.nw-note').hidden = true;
    this.node('[data-net="storage"]').setAttribute('aria-pressed', String(stock));
    const automatic = !stock && !!this.plan.auto;
    this.node('[data-net="plan"]').setAttribute('aria-pressed', String(!stock && !automatic));
    this.node('[data-net="auto"]').setAttribute('aria-pressed', String(automatic));
    const board = dispatchBoard(v.s, v.ports);
    const survey = surveyNetwork(v.s, v.ports, stock ? this.item : this.plan.item, this.lens, board);
    const watched = this.followed(v.s)?.id;
    this.node('.nw-survey').innerHTML = surveyBar(survey) + dispatchStrip(v.routes, v.ports, board, watched);
    this.node('.nw-tools').innerHTML = stock
      ? buildHint(v, this.port)
      : waypointBar(this.plan, this.pick, this.locked);
    this.node('.nw-desk').innerHTML = stock
      ? stockPage(v, this.port, this.item, this.quantity)
      : automatic ? autoSheet(v, this.plan, this.pick, this.editing, this.locked, this.extra)
        : routeSheet(v, this.plan, this.pick, this.editing, this.locked);
    this.node('.nw-routes').innerHTML = routeTable(v, board, stock ? undefined : this.editing, this.confirm, watched);
    this.updatePreview();
    this.map(survey);
  }

  private updatePreview() {
    if (this.page === 'plan') {
      this.node('.nw-preview').innerHTML = preview(this.view, this.plan, this.editing, this.extra);
    } else {
      const move = this.node('.nw-move');
      if (move) move.innerHTML = transferControls(this.view, this.port, this.item, this.quantity);
    }
  }
  private map(survey?: ReturnType<typeof surveyNetwork>) {
    const { ports, routes, feet } = this.view;
    const stock = this.page === 'storage';
    const plan = copyPlan(this.plan);
    // An empty numeric field is a normal intermediate edit. Do not feed NaN,
    // or a wildly out-of-bounds path, to the SVG projector.
    const { minX, maxX, minZ, maxZ } = chartBounds;
    const validVia = plan.via.every(({ x, z }) => x >= minX && x <= maxX && z >= minZ && z <= maxZ);
    if (!validVia) plan.via = [];
    const airborne = routes.find((r) => r.id === this.editing && r.flight);
    if (airborne) {
      plan.from = airborne.from;
      // An actual waybill has exactly one sender. Keep the candidate list
      // on the order, but omit inactive legs on this copy of the map.
      if (plan.auto) plan.auto = { ...plan.auto, sources: [airborne.from] };
    }
    if (!stock && plan.auto && !airborne) {
      const choice = !checkPlan(this.view.s, plan, this.editing) ?
        autoPreview(this.view.s, plan, this.editing)?.winner : undefined;
      plan.from = choice?.port.id ?? '';
    }
    const picked = this.pick === 'via' ? undefined : plan[this.pick];
    renderNetworkMap(this.node('.nw-map'), {
      ports,
      routes,
      feet,
      plan,
      survey: survey ?? surveyNetwork(this.view.s, ports, stock ? this.item : plan.item, this.lens),
      receivers: stock ? [] : this.extra,
      selectedRoute: stock ? undefined : this.editing,
      selectedPort: stock ? this.port.id : picked,
      editing: !stock && this.pick === 'via' && !this.locked && validVia,
      showPlan: !stock,
      onRoute: (id) => this.openRoute(id),
      onPort: (port) => {
        if (stock || this.locked) {
          this.page = 'storage';
          this.selectPort(port);
        } else if (this.plan.auto) {
          if (this.pick === 'to') this.chooseEnd('to', port.id);
          else if (!this.toggleSupplier(port)) return;
        } else {
          const side =
            port.kind === 'output' ? 'from' : port.kind === 'mill' ? 'to' : this.pick === 'from' ? 'from' : 'to';
          this.chooseEnd(side, port.id);
        }
        this.draw();
      },
      onVia: (via) => {
        if (stock || this.locked || !validVia) return;
        this.plan.via = via.map((p) => ({ ...p }));
        this.draw();
      },
    });
  }

  private editRoute(r: SupplyRoute) {
    this.extra = [];
    this.page = 'plan';
    this.draft = copyPlan(r);
    this.recommended = false;
    this.pick = r.auto ? 'from' : 'via';
    this.editing = r.id;
    this.confirm = undefined;
  }
  private openRoute(id: number) {
    const r = this.view.routes.find((r) => r.id === id);
    if (!r) return;
    this.editRoute(r);
    this.draw();
    this.node('.nw-desk').scrollIntoView({ block: 'nearest' });
  }
  private freshPlan(destination: boolean) {
    this.extra = [];
    const v = this.view;
    const port = this.port;
    const p = newPlan(v, port, this.item);
    if (destination && port.kind === 'store') {
      p.from = port.id === v.closest.id ? p.to : v.closest.id;
      p.to = port.id;
    }
    this.draft = p;
    this.editing = undefined;
    this.page = 'plan';
    this.pick = destination ? 'from' : 'to';
  }


  private freshAuto() {
    this.extra = [];
    const v = this.view;
    const port = this.page === 'storage' ? this.port : findPort(v, this.plan.to);
    const dst = port && port.kind !== 'output' ? port : v.closest;
    const item = dst.kind === 'mill' ? 'ore' : this.page === 'storage' ? this.item : this.plan.item;
    this.draft = {
      from: '', to: dst.id, item, batch: 4, reserve: 1, target: 8, via: [], repeat: true,
      auto: { sources: [], low: 3, strategy: 'near', urgent: false },
    };
    this.editing = undefined;
    this.page = 'plan';
    this.suggest();
  }

  private suggest() {
    const p = this.plan, v = this.view;
    const dst = findPort(v, p.to);
    if (!p.auto || !dst) return;
    this.recommended = true;
    const options = suggestedSources(v.ports, dst, p.item).filter((port) => !this.extra.includes(port.id));
    const ready = options.filter((port) => port.stock[p.item] || port.kind === 'output' ||
      stations.some((station, i) => port.id === 'post:' + station.id &&
        v.s.homestead?.stops[i].restored && (station.yield as Partial<Cargo>)[p.item]));
    p.auto.sources = (ready.length ? ready : options.slice(0, 2)).slice(0, supplierLimit).map((port) => port.id);
    this.pick = 'from';
    this.chooseItem(p.item);
  }

  private toggleSupplier(port: NetworkPort) {
    const p = this.plan, a = p.auto;
    if (!a) return false;
    const index = a.sources.indexOf(port.id);
    if (index >= 0) a.sources.splice(index, 1);
    else {
      const message = port.id === p.to || this.extra.includes(port.id) ? '收货站不能同时给自己供货' :
        !acceptsSource(port, p.item) ? '此站无法供应' + goods[p.item] :
        a.sources.length >= supplierLimit ? '已选满 ' + supplierLimit + ' 站，请先取消一站' : '';
      if (message) {
        this.result({ ok: false, message });
        return false;
      }
      a.sources.push(port.id);
    }
    this.recommended = false;
    this.pick = 'from';
    this.chooseItem(p.item);
    return true;
  }


  private chooseEnd(side: 'from' | 'to', id: string) {
    const p = this.plan;
    const v = this.view;
    const next = findPort(v, id);
    if (!next) return;
    if (p.auto) {
      if (next.kind === 'output') return;
      p.to = id;
      this.extra = this.extra.filter((other) => other !== id);
      this.pick = 'from';
      this.chooseItem(p.item);
      if (this.recommended) this.suggest();
      return;
    }
    p[side] = id;
    this.pick = side === 'from' ? 'to' : 'via';
    this.chooseItem(p.item);
  }
  private chooseItem(item: Supply) {
    const p = this.plan;
    if (p.auto) {
      if (item !== p.item) this.extra = [];
      p.item = findPort(this.view, p.to)?.kind === 'mill' ? 'ore' : item;
      p.auto.sources = p.auto.sources.filter((id) => {
        const port = findPort(this.view, id);
        return id !== p.to && port && acceptsSource(port, p.item);
      });
      p.from = p.auto.sources[0] ?? '';
    }
    const from = findPort(this.view, p.from);
    const options = cargoOptions(from, findPort(this.view, p.to));
    if (!options.length) return;
    p.item = options.includes(item) ? item : options[0];
    const industrial = p.auto ? p.auto.sources.some((id) => findPort(this.view, id)?.kind === 'output') :
      from?.kind === 'output';
    if (industrial && p.item === 'metal') {
      p.batch = Math.ceil(p.batch / 2) * 2;
      p.reserve = Math.ceil(p.reserve / 2) * 2;
      p.target = Math.max(p.target, 2);
    }
  }

  private addPoint() {
    const p = this.plan;
    const a = p.via.at(-1) ?? findPort(this.view, p.from)?.at;
    const b = findPort(this.view, p.to)?.at;
    if (!a || !b || p.via.length >= waypointLimit) return;
    p.via.push({ x: Math.round((a.x + b.x) / 2), z: Math.round((a.z + b.z) / 2) });
    this.pick = 'via';
  }

  private bind(root: HTMLElement) {
    root.addEventListener('input', (event) => {
      const input = event.target as HTMLInputElement;
      const field = input.dataset.netField;
      if (!field || input.tagName !== 'INPUT') return;
      const n = input.valueAsNumber;
      if (field === 'quantity') this.quantity = n;
      if (field === 'batch' || field === 'reserve' || field === 'target') this.plan[field] = n;
      if (this.page === 'plan' && this.plan.auto && field !== 'x' && field !== 'z') {
        if (field === 'low') this.plan.auto.low = n;
        this.map();
      }
      if (field === 'x' || field === 'z') {
        this.plan.via[Number(input.dataset.index)][field] = n;
        this.map();
      }
      this.updatePreview();
    });
    root.addEventListener('change', (event) => {
      const input = event.target as HTMLSelectElement;
      const field = input.dataset.netField;
      if (field === 'port') this.selectPort(findPort(this.view, input.value)!);
      else if (field === 'from' || field === 'to') this.chooseEnd(field, input.value);
      else return;
      this.draw();
      this.node(`[data-net-field="${field}"]`)?.focus({ preventScroll: true });
    });
    root.addEventListener('click', (event) => {
      const button = (event.target as Element).closest<HTMLButtonElement>('button[data-net]');
      if (!button || button.disabled) return;
      const { net, id, item } = button.dataset;
      this.act(net!, Number(id), item as Supply);
      if (event.detail === 0 && root.isConnected && !button.isConnected) {
        const suffix = (id ? `[data-id="${id}"]` : '') + (item ? `[data-item="${item}"]` : '');
        this.node(`[data-net="${net}"]${suffix}`)?.focus({ preventScroll: true });
      }
    });
  }

  private result(r: NetworkResult) {
    if (r.ok) {
      this.onChange(r.message);
    } else {
      const note = this.node('.nw-note');
      note.hidden = false;
      note.textContent = r.message;
    }
  }

  private act(action: string, id: number, item: Supply) {
    const v = this.view;
    const p = this.plan;
    if (action !== 'confirm') this.confirm = undefined;
    switch (action) {
      case 'build':
        return this.onBuild();
      case 'pin':
        return this.onPin(this.port);
      case 'nearest':
        this.selectPort(v.closest);
        break;
      case 'storage':
        this.page = 'storage';
        break;
      case 'lens':
        this.lens = (Object.keys(lenses) as Lens[])[id] ?? 'all';
        break;
      case 'plan':
        if (p.auto) this.freshPlan(false);
        else this.page = 'plan';
        break;
      case 'auto':
        if (p.auto) this.page = 'plan';
        else this.freshAuto();
        break;
      case 'refill': {
        const existing = v.routes.find((r) => r.auto && r.to === this.port.id && r.item === this.item);
        if (existing) return this.openRoute(existing.id);
        this.freshAuto();
        break;
      }
      case 'new-auto':
        this.freshAuto();
        break;
      case 'supplier':
        if (!this.toggleSupplier(v.ports[id])) return;
        break;
      case 'suggest':
        this.suggest();
        break;
      case 'clear-supply':
        this.recommended = false;
        p.auto!.sources = [];
        this.pick = 'from';
        this.chooseItem(p.item);
        break;
      case 'watch':
        if (this.followed(v.s)?.id === id) {
          this.tracking = undefined;
          break;
        }
        this.tracking = { id, world: v.s };
        this.onFollow?.();
        return;
      case 'receiver': {
        const to = v.ports[id].id;
        this.extra = this.extra.includes(to) ? this.extra.filter((k) => k !== to) : [...this.extra, to];
        break;
      }
      case 'flow':
        p.auto!.strategy = 'flow';
        break;
      case 'near':
      case 'surplus':
        this.extra = [];
        p.auto!.strategy = action === 'near' ? 'near' : 'stock';
        break;
      case 'urgent':
        p.auto!.urgent = !p.auto!.urgent;
        break;
      case 'cargo':
        this.item = item;
        break;
      case 'deposit':
      case 'withdraw':
        return this.result(moveStock(v.s, v.atPort(this.port), this.port.id, this.item, this.quantity, action === 'deposit'));
      case 'relieve': {
        const route = v.routes.find((r) => r.id === id);
        const diagnosis = route && routeDiagnosis(v.s, route);
        const source = route && findPort(v, diagnosis?.source ?? route.from);
        const block = diagnosis?.blocked;
        if (!source || !block || block.item !== item) return;
        // Never auto-enable a new shipping order. Prefer a warehouse with
        // enough room for the entire blockage, accounting for other flights.
        const draft = { ...newPlan(v, source, item), batch: Math.min(batchLimit, Math.max(4, block.batch)), target: storageLimit };
        const sink = v.ports.find((b) => {
          const trial = { ...draft, to: b.id };
          return b.kind === 'store' && b.id !== source.id && !checkPlan(v.s, trial) &&
            previewLoad(v.s, trial, source, b).capacity >= block.shortage;
        });
        if (!sink) {
          const existing = v.routes.find((r) => r.from === source.id && r.item === item && r.id !== id);
          if (existing) return this.openRoute(existing.id);
          return this.result({ ok: false, message: '没有可用收站或空闲线路，请先取出物资或调整现有线路' });
        }
        this.page = 'plan';
        this.extra = [];
        this.draft = { ...draft, to: sink.id };
        this.editing = undefined;
        this.pick = 'to';
        this.draw();
        return this.node('.nw-desk').scrollIntoView({ block: 'nearest' });
      }
      case 'new':
      case 'source':
      case 'destination':
        this.freshPlan(action === 'destination');
        break;
      case 'from':
      case 'to':
        this.pick = action;
        break;
      case 'via':
        this.pick = 'via';
        break;
      case 'clear':
        p.via = [];
        break;
      case 'omit':
        p.via.splice(id, 1);
        break;
      case 'coordinate':
        this.addPoint();
        break;
      case 'item':
        this.chooseItem(item);
        if (p.auto && this.recommended) this.suggest();
        break;
      case 'swap':
        [p.from, p.to] = [p.to, p.from];
        p.via.reverse();
        break;
      case 'once':
      case 'repeat':
        p.repeat = action === 'repeat';
        break;
      case 'copy':
        this.editing = undefined;
        this.pick = p.auto ? 'from' : 'via';
        break;
      case 'jump':
        return this.node('.nw-routes').scrollIntoView({ block: 'nearest' });
      case 'reset':
        return this.openRoute(this.editing!);
      case 'edit':
        return this.openRoute(id);
      case 'toggle':
        return this.result(toggleRoute(v.s, id));
      case 'remove':
        this.confirm = id;
        break;
      case 'cancel':
        break;
      case 'confirm': {
        if (this.confirm !== id) return;
        this.confirm = undefined;
        const result = removeRoute(v.s, id);
        if (result.ok && this.editing === id) {
          this.draft = undefined;
          this.editing = undefined;
        }
        return this.result(result);
      }
      case 'save': {
        const result = this.extra.length ? saveWave(v.s, p, [p.to, ...this.extra]) : saveRoute(v.s, p, this.editing);
        if (result.ok) {
          this.recommended = false;
          this.editing ??= v.s.homestead?.distribution?.routes.at(-1 - this.extra.length)?.id;
          this.extra = [];
        }
        return this.result(result);
      }
      default:
        return;
    }
    this.draw();
    if (action === 'new') this.node('.nw-desk').scrollIntoView({ block: 'nearest' });
  }
}
