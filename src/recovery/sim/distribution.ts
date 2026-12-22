import { coordinateSupply } from './flowDispatch';
import { routeBalance } from './routeBalance';
import { recordArrival, retainArrivals } from './networkMetrics';
import { industrialPorts, takeOutput, feedMill } from './industrialPorts';
import { freightPorts } from './freight';
import { hasGear } from './gear';
import { bestSupply, departures, recordDeparture, receiving, reserveFor, reservedInbound, type SupplyBid } from './autoSupply';
import { chartBounds, routeDistance, routeTicks } from './airway';
import {
  drawStationBatch,
  stations,
  goods,
  supplies,
  within,
  type Cargo,
  type HomesteadState,
  type Supply,
} from './homestead';
import { TICK_MS, WORLD_CONFIG, type RecoverySnapshot, type Vec3Like } from './types';
import { isCellInBounds } from './factoryNetwork';
import {
  batchLimit,
  convoyLimit,
  routeLimit,
  storageLimit,
  supplierLimit,
  waypointLimit,
  type DistributionState,
  type NetworkPort,
  type NetworkResult,
  type RoutePlan,
  type SupplyRoute,
} from './distributionTypes';
export { occupiedPort } from './distributionTypes';

const record = (obj: unknown) => obj !== null && typeof obj === 'object' && !Array.isArray(obj);
const whole = (n: number, lo: number, hi: number) => Number.isSafeInteger(n) && n >= lo && n <= hi;
const ok = (message: string): NetworkResult => ({ ok: true, message });
const fail = (message: string): NetworkResult => ({ ok: false, message });
const maxTotal = 10_000_000;
function network(h: HomesteadState): DistributionState {
  return (h.distribution ??= { version: 1, stores: {}, routes: [], nextId: 1, cursor: 0 });
}

// Routes address a machine socket rather than a transient machine ID. When
// rebuilding a line, a truckload already in flight still lands at that socket.
// Its receiving crate remains available for pickup or reconnecting a mill.
function vacant(id: string): NetworkPort | undefined {
  const match = /^(out|mill):(0|[1-9]\d?):(0|[1-9]\d?)$/.exec(id);
  if (!match) return;
  const x = Number(match[2]),
    z = Number(match[3]);
  if (!isCellInBounds(x, z)) return;
  const origin = WORLD_CONFIG.yard.factoryOrigin;
  const output = match[1] === 'out';
  return {
    id,
    name: (output ? '成品仓' : '破碎机') + ' · X' + (x + 1) + ' Z' + (z + 1),
    kind: output ? 'output' : 'mill',
    at: { x: origin.x + x + 0.5, y: origin.y, z: origin.z + z + 0.5 },
    stock: {},
    blocked: '设备已拆，按原坐标重建或调整线路',
  };
}

export function distributionPorts(s: RecoverySnapshot): NetworkPort[] {
  const h = s.homestead;
  if (!h) return [];
  const net = h.distribution;
  const storage = (id: string, name: string, at: Vec3Like): NetworkPort => ({
    id,
    name,
    at: { x: at.x, y: at.y, z: at.z },
    kind: 'store',
    stock: { ...net?.stores[id] },
  });
  const list = freightPorts(h).map((p) => {
    const port = storage(p.id, p.name, p.at);
    if (p.id.startsWith('camp:') && Number(p.id.slice(5)) > 100) port.at.clearance = 8.4;
    return port;
  });
  for (const p of h.pieces)
    if (p.kind === 'warehouse' && p.at)
      list.push(storage('store:' + p.id, '中转仓 ' + String(p.id).padStart(2, '0'), p.at));
  if (s.factory?.unlocked) {
    const machines = industrialPorts(s);
    const active = new Set(machines.map((p) => p.id));
    if (net) {
      const used = new Set([...Object.keys(net.stores), ...net.routes.flatMap((r) => [r.from, r.to, ...(Array.isArray(r.auto?.sources) ? r.auto.sources : [])])]);
      for (const id of used)
        if (typeof id === 'string' && !active.has(id)) {
          const port = vacant(id);
          if (port) machines.push(port);
        }
    }
    for (const port of machines) {
      // Actual machine WIP is accounted by factoryStock. Only the receiving
      // crate belongs to the network and can be withdrawn by the player.
      if (port.kind === 'mill') port.stock = { ...net?.stores[port.id] };
      list.push(port);
    }
  }
  return list;
}
export function accessPort(p: NetworkPort, feet: Vec3Like) {
  return p.kind !== 'output' && within(feet, p.at, p.id === 'depot' ? 5 : 3.5);
}

function incoming(net: DistributionState | undefined, to: string, item: Supply) {
  return net ? reservedInbound(net.routes, to, item) : 0;
}
function adjust(net: DistributionState, id: string, item: Supply, delta: number) {
  const bin = (net.stores[id] ??= {});
  bin[item] = (bin[item] ?? 0) + delta;
  if (bin[item] === 0) delete bin[item];
  if (!Object.keys(bin).length) delete net.stores[id];
}

/** Local handoffs never debit absent stock or steal a reserved landing slot. */
export function moveStock(
  s: RecoverySnapshot,
  feet: Vec3Like,
  id: string,
  item: Supply,
  quantity: number,
  deposit: boolean,
) {
  const h = s.homestead;
  if (!h || !supplies.includes(item) || !whole(quantity, 1, storageLimit) || typeof deposit !== 'boolean')
    return fail('请选择物资和有效数量');
  const p = distributionPorts(s).find((p) => p.id === id);
  if (!p || !accessPort(p, feet)) return fail('靠近货仓才能存取');
  if (p.kind === 'mill' && deposit) return fail('破碎机只接收线路送来的矿料');
  const n = p.stock[item] ?? 0;
  if (deposit) {
    if (h.cargo[item] < quantity) return fail('行囊中的' + goods[item] + '不足');
    if (n + quantity + incoming(h.distribution, id, item) > storageLimit)
      return fail('仓位不足，已为在途物资留位');
  } else if (quantity > n || h.cargo[item] + quantity > maxTotal) return fail('库存不足或行囊已满');
  const delta = deposit ? quantity : -quantity;
  adjust(network(h), id, item, delta);
  h.cargo[item] -= delta;
  return ok((deposit ? '已存入 ' : '已取出 ') + goods[item] + ' ×' + quantity);
}

type PortIndex = Map<string, NetworkPort>;
function portIndex(s: RecoverySnapshot): PortIndex {
  return new Map(distributionPorts(s).map((p) => [p.id, p]));
}
function invalid(plan: RoutePlan, ports: PortIndex): string {
  if (plan.auto !== undefined) {
    const auto = plan.auto;
    if (!auto || !plan.repeat || !Array.isArray(auto.sources) || !auto.sources.length ||
        auto.sources.length > supplierLimit || auto.sources.some((id) => typeof id !== 'string') ||
        new Set(auto.sources).size !== auto.sources.length || !auto.sources.includes(plan.from))
      return '请选择 1 至 ' + supplierLimit + ' 个不同的供货站';
    if (!whole(auto.low, 1, plan.target)) return '补货线应在 1 和目标库存之间';
    if (typeof auto.urgent !== 'boolean' || (auto.strategy !== 'near' && auto.strategy !== 'stock' && auto.strategy !== 'flow'))
      return '请检查自动配送方式';
    for (const from of auto.sources) {
      const error = invalid({ ...plan, from, auto: undefined }, ports);
      if (error) return error;
    }
    return '';
  }
  const src = ports.get(plan.from),
    dst = ports.get(plan.to);
  if (!src || !dst || src.kind === 'mill' || dst.kind === 'output') return '请选择发货和收货节点';
  if (src === dst) return '请选择不同的起点与终点';
  if (!supplies.includes(plan.item)) return '请选择要运送的物资';
  if (src.kind === 'output' && plan.item !== 'metal' && plan.item !== 'brick')
    return '成品仓只输出铁件和砖材';
  if (dst.kind === 'mill' && plan.item !== 'ore') return '破碎机只接收矿料';
  if (!whole(plan.batch, 1, batchLimit)) return '每趟上限应在 1 至 ' + batchLimit + ' 之间';
  if (!whole(plan.reserve, 0, storageLimit) || !whole(plan.target, 1, storageLimit))
    return '请检查留存和目标库存';
  if (
    src.kind === 'output' &&
    plan.item === 'metal' &&
    (plan.batch % 2 || plan.reserve % 2 || plan.target < 2)
  )
    return '每锭折两件。批量和留存请用偶数，目标至少 2 件';
  if (typeof plan.repeat !== 'boolean' || !Array.isArray(plan.via) || plan.via.length > waypointLimit)
    return '最多设置 ' + waypointLimit + ' 个途经点';
  const { minX, maxX, minZ, maxZ } = chartBounds;
  let previous = src.at as { x: number; z: number };
  for (const point of plan.via) {
    if (!point || !whole(point.x, minX, maxX) || !whole(point.z, minZ, maxZ)) return '途经点超出地图';
    if (previous.x === point.x && previous.z === point.z) return '途经点不能与前一点重叠';
    previous = point;
  }
  if (plan.via.length && previous.x === dst.at.x && previous.z === dst.at.z)
    return '最后一个途经点已是终点';
  return '';
}
function sameLine(a: RoutePlan, b: RoutePlan) {
  return a.to === b.to && a.item === b.item && (
    a.auto || b.auto ? !!a.auto && !!b.auto : a.from === b.from
  );
}
export function checkPlan(s: RecoverySnapshot, plan: RoutePlan, editId?: number) {
  const routes = s.homestead?.distribution?.routes ?? [];
  const edit = routes.find((r) => r.id === editId);
  if (!s.homestead || (editId !== undefined && !edit)) return '未找到要调整的线路';
  if (edit?.flight) return '本趟已起飞，停发并等到货后可修改';
  if (!edit && routes.length >= routeLimit) return '最多可规划 ' + routeLimit + ' 条线路';
  if (routes.some((r) => r !== edit && sameLine(r, plan)))
    return plan.auto ? '收站已有该物资的补货单，请在原单增减供货站' : '相同起终点和物资已有线路，请直接调整';
  return invalid(plan, portIndex(s));
}
export function saveRoute(s: RecoverySnapshot, plan: RoutePlan, editId?: number) {
  const error = checkPlan(s, plan, editId);
  if (error) return fail(error);
  const net = network(s.homestead!);
  const old = net.routes.find((r) => r.id === editId);
  const { from, to, item, batch, reserve, target, via, repeat } = plan;
  const r: SupplyRoute = {
    id: old ? old.id : net.nextId++,
    from,
    to,
    item,
    batch,
    reserve,
    target,
    repeat,
    via: via.map(({ x, z }) => ({ x, z })),
    ...(plan.auto ? { auto: {
      sources: [...plan.auto.sources], strategy: plan.auto.strategy, urgent: plan.auto.urgent, low: plan.auto.low,
    } } : {}),
    enabled: true,
    delivered: old && sameLine(old, plan) ? old.delivered : 0,
  };
  if (old && sameLine(old, plan)) {
    retainArrivals(old, r);
    if (old.emptySince !== undefined && r.auto?.strategy === 'flow') r.emptySince = old.emptySince;
    // Changing priority or replacing a dry supplier must not cancel a refill
    // that has already crossed the low mark and only delivered its first leg.
    if (old.filling && (net.stores[to]?.[item] ?? 0) + incoming(net, to, item) < target) r.filling = true;
  }
  if (old && (!sameLine(old, r) || r.auto?.strategy !== 'flow' || old.auto?.urgent !== r.auto.urgent))
    releaseTurn(net, old.id);
  if (old) net.routes[net.routes.indexOf(old)] = r;
  else net.routes.push(r);
  return ok('线路 ' + r.id + ' 已启用，关闭面板后开始调度');
}
// Validate the whole group before adding any orders. Distinct destinations
// produce independent ordinary routes that can later be edited separately.
export function checkWave(s: RecoverySnapshot, p: RoutePlan, targets: string[]) {
  if (p.auto?.strategy !== 'flow' || !targets.length || new Set(targets).size !== targets.length)
    return '请选择不同的协同收站';
  const net = s.homestead?.distribution;
  if (targets.length + (net?.routes.length ?? 0) > routeLimit) return '线路名额不足 · 上限 ' + routeLimit;
  const ports = portIndex(s);
  for (const to of targets) {
    const error = checkPlan(s, { ...p, to });
    if (error) return (ports.get(to)?.name ?? '收站') + ' · ' + error;
  }
  return '';
}
export function saveWave(s: RecoverySnapshot, p: RoutePlan, targets: string[]) {
  const error = checkWave(s, p, targets);
  if (error) return fail(error);
  for (const to of targets) saveRoute(s, { ...p, to });
  return ok('已启用 ' + targets.length + ' 条协同线路 · 可独立暂停或调整');
}

function releaseTurn(net: DistributionState, id: number) {
  if (net.nextRegular === id) delete net.nextRegular;
  if (net.nextExpress === id) delete net.nextExpress;
}

export function toggleRoute(s: RecoverySnapshot, id: number) {
  const r = s.homestead?.distribution?.routes.find((r) => r.id === id);
  if (!r) return fail('未找到线路');
  r.enabled = !r.enabled;
  if (!r.enabled) {
    releaseTurn(s.homestead!.distribution!, id);
    delete r.emptySince;
  }
  return ok(r.enabled ? '已恢复调度' : r.flight ? '本趟继续送达，之后暂停' : '线路已暂停');
}
export function removeRoute(s: RecoverySnapshot, id: number) {
  const net = s.homestead?.distribution;
  const r = net?.routes.find((r) => r.id === id);
  if (!r || !net) return fail('未找到线路');
  if (r.flight) return fail('等本趟抵达后再删除');
  net.routes.splice(net.routes.indexOf(r), 1);
  releaseTurn(net, id);
  if (net.lastRegular === id) delete net.lastRegular;
  if (net.lastExpress === id) delete net.lastExpress;
  net.cursor %= net.routes.length || 1;
  return ok('已移除线路，仓内物资保留');
}

/** Validate references, reservations and shipment manifests before subtracting
 * them from the independent replay of all field supplies. */
export function validateDistribution(s: RecoverySnapshot, expected: Cargo) {
  const net = s.homestead?.distribution;
  if (net === undefined) return true;
  if (
    !net ||
    net.version !== 1 ||
    !record(net.stores) ||
    !Array.isArray(net.routes) ||
    net.routes.length > routeLimit ||
    (net.expressRun !== undefined && !whole(net.expressRun, 0, 3)) ||
    !whole(net.cursor, 0, Math.max(0, net.routes.length - 1)) ||
    !whole(net.nextId, 1, Number.MAX_SAFE_INTEGER - 1) ||
    Object.keys(net.stores).length > 300 ||
    net.routes.some((r) => !record(r) || typeof r.from !== 'string' || typeof r.to !== 'string')
  )
    return false;
  for (const [id, urgent] of [[net.nextRegular,false],[net.nextExpress,true]] as const) {
    if (id === undefined) continue;
    const r = net.routes.find((r) => r.id === id);
    if (!r?.enabled || r.flight || r.auto?.strategy !== 'flow' || r.auto.urgent !== urgent) return false;
  }
  for (const id of [net.lastRegular, net.lastExpress])
    if (id !== undefined && (!whole(id, 1, net.nextId - 1) || !net.routes.some((r) => r.id === id))) return false;
  const ports = portIndex(s);
  for (const [id, stock] of Object.entries(net.stores)) {
    const p = ports.get(id);
    if (!p || p.kind === 'output' || !record(stock) || !Object.keys(stock).length) return false;
    for (const k of Object.keys(stock) as Supply[]) {
      const n = stock[k]!;
      if (!supplies.includes(k) || !whole(n, 1, storageLimit) || (p.kind === 'mill' && k !== 'ore'))
        return false;
      expected[k] -= n;
    }
  }
  let count = 0;
  for (const [i, r] of net.routes.entries()) {
    if (
      !whole(r.id, 1, net.nextId - 1) ||
      invalid(r, ports) ||
      (r.emptySince !== undefined && (!r.enabled || r.flight || r.auto?.strategy !== 'flow' ||
        !whole(r.emptySince, 0, s.header.tick))) ||
      (r.filling !== undefined && (r.filling !== true || !r.auto)) ||
      !whole(r.delivered, 0, Number.MAX_SAFE_INTEGER - batchLimit) ||
      typeof r.enabled !== 'boolean' ||
      net.routes.slice(0, i).some((old) => old.id === r.id || sameLine(old, r))
    )
      return false;
    const f = r.flight;
    if (f === undefined) continue;
    const a = ports.get(r.from)!,
      b = ports.get(r.to)!;
    if (
      !f ||
      ++count > convoyLimit ||
      typeof f.relay !== 'boolean' ||
      !whole(f.amount, 1, r.batch) ||
      f.duration !== routeTicks(a.at, b.at, r.via, f.relay) ||
      !whole(f.elapsed, 0, f.duration - 1) ||
      (a.kind === 'output' && r.item === 'metal' && f.amount % 2) ||
      f.amount > r.target ||
      (b.stock[r.item] ?? 0) + incoming(net, r.to, r.item) > storageLimit
    )
      return false;
    expected[r.item] -= f.amount;
  }
  return true;
}

export function previewLoad(s: RecoverySnapshot, r: RoutePlan, a: NetworkPort, b: NetworkPort, editing?: number) {
  return load(s.homestead?.distribution, r, a, b, editing);
}
function load(net: DistributionState | undefined, r: RoutePlan, a: NetworkPort, b: NetworkPort, editing?: number) {
  const free = r.target - (b.stock[r.item] ?? 0) - incoming(net, r.to, r.item);
  const balance = net && a.kind === 'store' && b.kind === 'store' ? routeBalance(net, r, editing) : undefined;
  const available = (a.stock[r.item] ?? 0) - (balance?.keep ?? r.reserve);
  const unit = a.kind === 'output' && r.item === 'metal' ? 2 : 1;
  const amount = unit * Math.floor(Math.min(available, free, r.batch) / unit);
  const reason =
    a.blocked ||
    b.blocked ||
    (free < unit
      ? free > 0
        ? '收仓余量不足一锭'
        : '目标已满足'
      : available < unit
        ? balance && balance.keep > r.reserve
          ? '回流保护 · 留 ' + balance.keep + ' 件'
          : r.reserve
            ? '等待超过留存量'
            : '等待' + goods[r.item]
        : '');
  return { amount: reason ? 0 : amount, reason, balance, capacity: Math.max(0, free), available: Math.max(0, available), unit };
}
function resupplyIndex(h: HomesteadState, r: RoutePlan) {
  if (!r.repeat || !r.from.startsWith('post:')) return -1;
  return stations.findIndex(
    (def, i) =>
      r.from === 'post:' + def.id && h.stops[i].restored && !!(def.yield as Partial<Cargo>)[r.item],
  );
}

// The station always produces a complete batch. Account for reserved space
// in the same way in the dispatch check and the player's troubleshooting view.
function blockedProduct(net: DistributionState | undefined, src: NetworkPort, index: number) {
  const station = stations[index];
  const rate = station.id === 'street' ? 2 : 1;
  for (const item of supplies) {
    const batch = ((station.yield as Partial<Cargo>)[item] ?? 0) * rate;
    const reserved = (src.stock[item] ?? 0) + incoming(net, src.id, item);
    const shortage = reserved + batch - storageLimit;
    if (shortage > 0) return { item, reserved, shortage, batch };
  }
}

// Local crews only harvest on demand, once the player has repaired their
// station. Full co-product slots stop the job rather than deleting supplies.
function replenishPost(h: HomesteadState, r: RoutePlan, src: NetworkPort, dst: NetworkPort) {
  const i = resupplyIndex(h, r),
    net = h.distribution!;
  if (
    i < 0 ||
    h.stops[i].cooldown ||
    dst.blocked ||
    (src.stock[r.item] ?? 0) >= r.reserve + r.batch ||
    (dst.stock[r.item] ?? 0) + incoming(net, r.to, r.item) >= r.target
  )
    return false;
  const batch = stations[i].yield as Partial<Cargo>;
  if (blockedProduct(net, src, i)) return false;
  const count = drawStationBatch(h, i);
  if (!count) return false;
  for (const k of supplies)
    if (batch[k]) {
      const amount = batch[k]! * count;
      adjust(net, src.id, k, amount);
      src.stock[k] = (src.stock[k] ?? 0) + amount;
    }
  return true;
}

function supplyOptions(s: RecoverySnapshot, p: RoutePlan, editing: number | undefined, ports: PortIndex) {
  const h = s.homestead, dst = ports.get(p.to);
  if (!h || !dst || !p.auto) return;
  const net = h.distribution, routes = net?.routes ?? [];
  const current = routes.find((r) => r.id === editing);
  const status = receiving(routes, dst, p, !!current?.filling && sameLine(current, p));
  const throttle = p.auto.strategy === 'flow' && status.demand ? dst.backpressure : undefined;
  const bids: SupplyBid[] = [];
  let blocked: (NonNullable<ReturnType<typeof blockedProduct>> & { source: string }) | undefined;
  for (const from of p.auto.sources) {
    const port = ports.get(from);
    if (!port) continue;
    const reserve = Math.max(p.reserve, reserveFor(routes, from, p.item, editing));
    const leg = { ...p, from, reserve };
    const proposal = load(net, leg, port, dst, editing);
    let reason = proposal.reason, harvest = false;
    const index = resupplyIndex(h, leg);
    if (status.demand && !dst.blocked && !proposal.amount && index >= 0) {
      const cd = h.stops[index].cooldown;
      const full = blockedProduct(net, port, index);
      if (cd) reason = '补给 ' + Math.ceil(cd / 10) + ' s';
      else if (full) {
        blocked ??= { ...full, source: from };
        reason = goods[full.item] + '缺 ' + full.shortage + ' 格';
      } else if ((port.stock[p.item] ?? 0) < reserve + p.batch && reserve < storageLimit) {
        harvest = true;
        reason = '可采补';
      }
    }
    bids.push({ port, harvest, distance: routeDistance(port.at, dst.at, p.via),
      amount: status.demand ? proposal.amount : 0, available: proposal.available, reason });
  }
  const first = bestSupply(bids, p.auto.strategy === 'flow' ? 'near' : p.auto.strategy);
  const winner = !throttle && first && (first.amount || first.harvest) ? first : undefined;
  const reason = dst.blocked || throttle || (!status.gap ? '目标已满足' : !status.demand ? '未低于补货线' :
    winner ? '' : blocked ? goods[blocked.item] + '缺 ' + blocked.shortage + ' 格' :
    bids.find((b) => b.reason.startsWith('补给'))?.reason ||
    (bids.every((b) => b.reason === first?.reason) ? first?.reason : '') || '各仓暂无可发余量');
  return { ...status, bids, winner, reason, shared: 0, diverted: false, blocked: winner || throttle || !status.demand ? undefined : blocked };
}


// Two repaired-station supply cycles. Preserve the priority of express aircraft,
// but let a long-empty regular receiver participate in a shared batch.
export const shortageTicks = 60_000 / TICK_MS;
function longEmpty(s: RecoverySnapshot, r: SupplyRoute) {
  return r.emptySince !== undefined && s.header.tick - r.emptySince >= shortageTicks;
}

// A book lives for one unchanged inventory snapshot. Repeated peer checks
// reuse bids, never the final split. Discard every bid after a real debit.
function supplyBook(s: RecoverySnapshot, ports: PortIndex) {
  const bids = new Map<RoutePlan, ReturnType<typeof supplyOptions>>();
  const read = (r: RoutePlan, editing?: number) => {
    if (!bids.has(r)) bids.set(r, supplyOptions(s, r, editing, ports));
    return bids.get(r);
  };
  return { read, clear: () => bids.clear() };
}

export function autoPreview(s: RecoverySnapshot, p: RoutePlan, editing?: number, ports = portIndex(s),
                            book = supplyBook(s, ports)) {
  const offer = book.read(p, editing);
  if (!offer?.winner?.amount || p.auto?.strategy !== 'flow') return offer;
  const routes = s.homestead?.distribution?.routes ?? [];
  const peers: SupplyBid[][] = [];
  for (const r of routes) {
    if (r.id === editing || !r.enabled || r.flight || r.item !== p.item ||
        r.auto?.strategy !== 'flow' ||
        (r.auto.urgent !== p.auto.urgent && !(p.auto.urgent && longEmpty(s, r))) ||
        !r.auto.sources.some((id) => p.auto!.sources.includes(id))) continue;
    const alternative = book.read(r, r.id);
    if (alternative?.winner?.amount && (r.auto.urgent === p.auto.urgent || !alternative.covered))
      peers.push(alternative.bids.filter((b) => b.amount));
  }
  const best = coordinateSupply(p.item, offer.bids, peers, routes);
  return { ...offer, shared: best.shared, diverted: offer.winner.port !== best.bid.port,
    winner: { ...best.bid, amount: best.amount } };
}

type Offer = ReturnType<typeof autoPreview>;
function priority(s: RecoverySnapshot, r: SupplyRoute, dst: NetworkPort, offer: Offer) {
  if (r.auto?.strategy !== 'flow' || !offer?.winner || offer.reason) return 0;
  if (offer.winner.port.binFull) return 5;
  if (dst.starved && !offer.covered) return 4;
  if (!offer.covered && longEmpty(s, r)) return 3;
  return offer.covered < r.auto.low ? 2 : 1;
}

export function routeDiagnosis(s: RecoverySnapshot, r: SupplyRoute, ports = portIndex(s),
                               book = supplyBook(s, ports)): {
  status: string; source?: string; ready?: true; blocked?: ReturnType<typeof blockedProduct>;
  rank?: number;
} {
  if (r.flight) {
    const { amount, duration, elapsed } = r.flight;
    return { status: (r.enabled ? '在途' : '送达后暂停') + ' ×' + amount + ' · ' + Math.ceil((duration - elapsed) / 10) + ' s' };
  }
  if (!r.enabled) return { status: '已暂停' };
  const net = s.homestead?.distribution;
  const a = ports.get(r.from),
    b = ports.get(r.to);
  if (!net || !a || !b) return { status: '请检查端点' };
  if (r.auto) {
    const preview = autoPreview(s, r, r.id, ports, book)!;
    if (preview.reason && preview.reason === b.backpressure && b.fullOutput) {
      const stock = ports.get(b.fullOutput)?.stock;
      const item = (stock?.metal ?? 0) >= 2 ? 'metal' : 'brick';
      const unit = item === 'metal' ? 2 : 1;
      return { status: preview.reason, source: b.fullOutput, blocked: {
        item, shortage: unit, batch: unit, reserved: stock?.[item] ?? 0,
      } };
    }
    if (preview.reason) return { status: preview.reason, blocked: preview.blocked, source: preview.blocked?.source };
    const best = preview.winner!;
    const busy = net.routes.filter((p) => p.flight).length >= convoyLimit;
    return { ready: true, rank: priority(s, r, b, preview), status: busy ? '排队中' : best.harvest ? '待采补' : '待发 ×' + best.amount, source: best.port.id };
  }
  const post = resupplyIndex(s.homestead!, r);
  const reason = load(net, r, a, b).reason;
  if (post >= 0 && (reason.startsWith('等待') || reason.startsWith('回流保护'))) {
    const cd = s.homestead!.stops[post].cooldown;
    if (cd) return { status: '本站补给 ' + Math.ceil(cd / 10) + ' s' };
    const blocked = blockedProduct(net, a, post);
    if (blocked) {
      const { item, reserved, shortage } = blocked;
      return { status: goods[item] + ' ' + reserved + '/' + storageLimit + ' · 缺 ' + shortage + ' 格', blocked };
    }
    if (reason.startsWith('等待')) return { status: '待补给', ready: true };
  }
  return reason ? { status: reason } :
    { ready: true, status: net.routes.filter((p) => p.flight).length >= convoyLimit ? '排队中' : '待起飞' };
}

// Snapshot, not a booking. A landing or a stock change can change this order.
// Advance the *copy* of the express streak only for dispatchable candidates.
export function dispatchBoard(s: RecoverySnapshot, list = distributionPorts(s)) {
  const net = s.homestead?.distribution;
  const ports = new Map(list.map((p) => [p.id, p]));
  const reports = new Map<number, ReturnType<typeof routeDiagnosis>>();
  const queue: number[] = [];
  const loans = new Map<number,number>();
  const repaid = new Set<number>();
  const book = supplyBook(s, ports);
  const releases: number[] = [];
  if (net) {
    const view = { ...net };
    for (const r of view.routes) {
      reports.set(r.id, routeDiagnosis(s, r, ports, book));
      if (r.flight) releases.push(r.flight.duration - r.flight.elapsed);
    }
    for (const {index,loan,repaid: due} of departures(view, r => reports.get(r.id)?.rank ?? 0)) {
      const r = view.routes[index];
      if (!reports.get(r.id)?.ready) continue;
      queue.push(r.id);
      if (loan !== undefined) loans.set(r.id,loan);
      if (due) repaid.add(r.id);
      recordDeparture(view, index, loan);
    }
  }
  releases.sort((a,b) => a - b);
  const free = convoyLimit - releases.length;
  return { reports, queue, loans, repaid, releases, free, waiting: Math.max(0, queue.length - free),
    release: releases[0] ?? 0 };
}

export function routeStatus(s: RecoverySnapshot, r: SupplyRoute) {
  return routeDiagnosis(s, r).status;
}

export function tickDistribution(s: RecoverySnapshot): boolean {
  const h = s.homestead,
    net = h?.distribution;
  if (!h || !net) return false;
  const routes = net.routes;
  let changed = false,
    inAir = 0;
  // Claim deliveries before starting the next set of flights. Reserved capacity
  // guarantees unloading even if the destination machine has been dismantled.
  for (const r of routes) {
    const f = r.flight;
    if (!f) continue;
    changed = true;
    if (++f.elapsed < f.duration) {
      inAir++;
      continue;
    }
    adjust(net, r.to, r.item, f.amount);
    r.delivered += f.amount;
    recordArrival(r, s.header.tick, f.amount);
    delete r.flight;
    if (!r.repeat) r.enabled = false;
  }
  for (const id of Object.keys(net.stores)) {
    if (!id.startsWith('mill:')) continue;
    const used = feedMill(s, id, net.stores[id].ore ?? 0);
    if (used) {
      adjust(net, id, 'ore', -used);
      changed = true;
    }
  }
  // Observe all receivers at one tick boundary, before an earlier departure
  // can cover the low mark. Keep filling through subsequent batches, including
  // when all aircraft are busy or a supplier is waiting for a harvest.
  for (const r of routes) {
    if (!r.enabled || !r.auto) continue;
    const covered = (net.stores[r.to]?.[r.item] ?? 0) + incoming(net, r.to, r.item);
    if (r.auto.strategy === 'flow' && !r.flight && !covered && r.emptySince === undefined) {
      r.emptySince = s.header.tick;
      changed = true;
    } else if (covered && r.emptySince !== undefined) {
      delete r.emptySince;
      changed = true;
    }
    if (covered < r.auto.low && !r.filling) {
      r.filling = true;
      changed = true;
    } else if (covered >= r.target && r.filling) {
      delete r.filling;
      changed = true;
    }
  }
  if (inAir >= convoyLimit || !routes.some((r) => r.enabled && !r.flight)) return changed;
  const ports = portIndex(s);
  const relay = hasGear(h, 'relay');
  // Auto orders use the same reservation book and the same physical aircraft
  // as manual routes. Re-evaluate after every debit, never take a second copy.
  const book = supplyBook(s, ports);
  const rank = (r: SupplyRoute) => priority(s, r, ports.get(r.to)!, autoPreview(s, r, r.id, ports, book));
  for (const {index, loan} of departures(net, rank)) {
    if (inAir >= convoyLimit) break;
    const r = routes[index];
    const b = ports.get(r.to);
    if (!b) continue;
    let a = ports.get(r.from), amount = 0;
    if (r.auto) {
      const preview = autoPreview(s, r, r.id, ports, book)!;
      if (!preview.gap && r.filling) {
        delete r.filling;
        book.clear();
        changed = true;
      }
      if (preview.reason || !preview.winner) continue;
      const best = preview.winner;
      a = best.port;
      amount = best.amount;
      if (best.harvest) {
        const reserve = Math.max(r.reserve, reserveFor(routes, a.id, r.item, r.id));
        const leg = { ...r, from: a.id, reserve };
        if (!replenishPost(h, leg, a, b)) continue;
        changed = true;
        book.clear();
        // Newly harvested stock is shared by the same rules as stored goods.
        amount = r.auto.strategy === 'flow'
          ? autoPreview(s, r, r.id, ports)?.winner?.amount ?? 0
          : load(net, leg, a, b, r.id).amount;
      }
    } else {
      if (!a) continue;
      if (replenishPost(h, r, a, b)) { changed = true; book.clear(); }
      amount = load(net, r, a, b).amount;
    }
    if (!a || amount <= 0) continue;
    if (a.kind === 'output') {
      if (!takeOutput(s, a.id, r.item, amount)) continue;
      delete a.binFull;
    } else adjust(net, a.id, r.item, -amount);
    a.stock[r.item] = a.stock[r.item]! - amount;
    delete r.emptySince;
    r.flight = { amount, elapsed: 0, duration: routeTicks(a.at, b.at, r.via, relay), relay };
    if (r.auto) {
      r.from = a.id;
      if (receiving(routes, b, r).gap) r.filling = true;
      else delete r.filling;
    }
    recordDeparture(net, index, loan);
    inAir++;
    changed = true;
    if (inAir >= convoyLimit) break;
    book.clear();
  }
  return changed;
}
