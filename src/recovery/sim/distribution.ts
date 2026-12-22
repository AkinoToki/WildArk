import { routeBalance } from './routeBalance';
import { recordArrival, retainArrivals } from './networkMetrics';
import { industrialPorts, takeOutput, feedMill } from './industrialPorts';
import { freightPorts } from './freight';
import { hasGear } from './gear';
import { chartBounds, routeTicks } from './airway';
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
import { WORLD_CONFIG, type RecoverySnapshot, type Vec3Like } from './types';
import { isCellInBounds } from './factoryNetwork';
import {
  batchLimit,
  convoyLimit,
  routeLimit,
  storageLimit,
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
      const used = new Set([...Object.keys(net.stores), ...net.routes.flatMap((r) => [r.from, r.to])]);
      for (const id of used)
        if (!active.has(id)) {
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
  let n = 0;
  if (net) for (const r of net.routes) if (r.to === to && r.item === item && r.flight) n += r.flight.amount;
  return n;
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
function invalid(plan: RoutePlan, ports: PortIndex) {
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
  return a.from === b.from && a.to === b.to && a.item === b.item;
}
export function checkPlan(s: RecoverySnapshot, plan: RoutePlan, editId?: number) {
  const routes = s.homestead?.distribution?.routes ?? [];
  const edit = routes.find((r) => r.id === editId);
  if (!s.homestead || (editId !== undefined && !edit)) return '未找到要调整的线路';
  if (edit?.flight) return '本趟已起飞，停发并等到货后可修改';
  if (!edit && routes.length >= routeLimit) return '最多可规划 ' + routeLimit + ' 条线路';
  if (routes.some((r) => r !== edit && sameLine(r, plan))) return '相同起终点和物资已有线路，请直接调整';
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
    enabled: true,
    delivered: old && sameLine(old, plan) ? old.delivered : 0,
  };
  if (old && sameLine(old, plan)) retainArrivals(old, r);
  if (old) net.routes[net.routes.indexOf(old)] = r;
  else net.routes.push(r);
  return ok('线路 ' + r.id + ' 已启用，关闭面板后开始调度');
}
export function toggleRoute(s: RecoverySnapshot, id: number) {
  const r = s.homestead?.distribution?.routes.find((r) => r.id === id);
  if (!r) return fail('未找到线路');
  r.enabled = !r.enabled;
  return ok(r.enabled ? '已恢复调度' : r.flight ? '本趟继续送达，之后暂停' : '线路已暂停');
}
export function removeRoute(s: RecoverySnapshot, id: number) {
  const net = s.homestead?.distribution;
  const r = net?.routes.find((r) => r.id === id);
  if (!r || !net) return fail('未找到线路');
  if (r.flight) return fail('等本趟抵达后再删除');
  net.routes.splice(net.routes.indexOf(r), 1);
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
    !whole(net.cursor, 0, Math.max(0, net.routes.length - 1)) ||
    !whole(net.nextId, 1, Number.MAX_SAFE_INTEGER - 1) ||
    Object.keys(net.stores).length > 300 ||
    net.routes.some((r) => !record(r) || typeof r.from !== 'string' || typeof r.to !== 'string')
  )
    return false;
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
function resupplyIndex(h: HomesteadState, r: SupplyRoute) {
  if (!r.repeat || !r.from.startsWith('post:')) return -1;
  return stations.findIndex(
    (def, i) =>
      r.from === 'post:' + def.id && h.stops[i].restored && !!(def.yield as Partial<Cargo>)[r.item],
  );
}

// The station always produces a complete batch. Account for reserved space
// in the same way in the dispatch check and the player's troubleshooting view.
function blockedProduct(net: DistributionState, src: NetworkPort, index: number) {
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
function replenishPost(h: HomesteadState, r: SupplyRoute, src: NetworkPort, dst: NetworkPort) {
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

export function routeDiagnosis(s: RecoverySnapshot, r: SupplyRoute): {
  status: string; blocked?: ReturnType<typeof blockedProduct>;
} {
  if (r.flight) {
    const { amount, duration, elapsed } = r.flight;
    return { status: (r.enabled ? '在途' : '送达后暂停') + ' ×' + amount + ' · ' + Math.ceil((duration - elapsed) / 10) + ' s' };
  }
  if (!r.enabled) return { status: '已暂停' };
  const net = s.homestead?.distribution;
  const ports = portIndex(s),
    a = ports.get(r.from),
    b = ports.get(r.to);
  if (!net || !a || !b) return { status: '请检查端点' };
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
    if (reason.startsWith('等待')) return { status: '待补给' };
  }
  return { status: reason || (net.routes.filter((p) => p.flight).length >= convoyLimit ? '排队中' : '待起飞') };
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
  if (inAir >= convoyLimit || !routes.some((r) => r.enabled && !r.flight)) return changed;
  const ports = portIndex(s);
  const relay = hasGear(h, 'relay');
  // A rotating start index prevents the first four repeat routes from taking
  // every departure. The stock snapshot is decremented after each reservation.
  const start = net.cursor;
  for (let i = 0; i < routes.length && inAir < convoyLimit; i++) {
    const index = (start + i) % routes.length,
      r = routes[index];
    if (!r.enabled || r.flight) continue;
    const a = ports.get(r.from),
      b = ports.get(r.to);
    if (!a || !b) continue;
    if (replenishPost(h, r, a, b)) changed = true;
    const { amount, reason } = load(net, r, a, b);
    if (reason || amount <= 0) continue;
    if (a.kind === 'output') {
      if (!takeOutput(s, a.id, r.item, amount)) continue;
    } else adjust(net, a.id, r.item, -amount);
    a.stock[r.item] = a.stock[r.item]! - amount;
    r.flight = { amount, elapsed: 0, duration: routeTicks(a.at, b.at, r.via, relay), relay };
    inAir++;
    changed = true;
    net.cursor = (index + 1) % routes.length;
  }
  return changed;
}
