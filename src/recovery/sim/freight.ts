import { occupiedPort } from './distributionTypes';
import plan from '../../../data/recovery/freight.json';
import { campPorts } from './architecture';
import { hasGear } from './gear';
import {
  describe,
  flat,
  shortages,
  stations,
  supplies,
  within,
  type Cargo,
  type HomesteadState,
} from './homestead';
import type { Vec3Like } from './types';

export const freightLimit = plan.activeLimit;
export const freightSlotLimit = plan.slotLimit;

export interface FreightPort {
  id: string;
  name: string;
  at: Vec3Like;
  reach: number;
}

export interface FreightContract {
  id: string;
  name: string;
  station: number;
  cost: Partial<Cargo>;
  reward: Partial<Cargo>;
  bonus: Partial<Cargo>;
}
export const freightContracts: FreightContract[] = plan.contracts;

export interface FreightQuote {
  origin: FreightPort;
  destination: FreightPort;
  contract: FreightContract;
  duration: number;
  reward: Partial<Cargo>;
  bonus: boolean;
  relay: boolean;
}

export interface FreightTrip extends FreightQuote {
  id: number;
  elapsed: number;
  progress: number;
  returning: boolean;
  position: Vec3Like;
  cargo: Partial<Cargo>;
  pending: Partial<Cargo>;
  /** Returned loads waiting for collection, including any from previous repeats. */
  deliveries: number;
  repeat: boolean;
  complete: boolean;
}

// A slot retains returned loads at its original landing pad. Paid loads cannot
// be cancelled. Only subsequent departures can be stopped.
interface Order {
  id: number;
  originId: string;
  at: Vec3Like;
  contractId: string;
  duration: number;
  elapsed: number;
  relay: boolean;
  bonus: boolean;
  repeat: boolean;
  deliveries: number;
  bonuses: number;
}
interface Tally {
  sent: number;
  returned: number;
  collected: number;
  bonusSent: number;
  bonusReturned: number;
  bonusCollected: number;
}
export interface FreightState {
  version: 1;
  orders: Order[];
  ledger: Record<string, Tally>;
}
export interface FreightResult {
  ok: boolean;
  message: string;
  id?: number;
}

const limit = 10_000_000;
const stationId = (i: number) => 'post:' + stations[i].id;
const xyz = ({ x, y, z }: Vec3Like): Vec3Like => ({ x, y, z });
const sameSpot = (a: Vec3Like, b: Vec3Like) => a.x === b.x && a.y === b.y && a.z === b.z;
const complete = (order: Order) => order.elapsed === order.duration;
const fail = (message: string): FreightResult => ({ ok: false, message });

function emptyTally(): Tally {
  return { sent: 0, returned: 0, collected: 0, bonusSent: 0, bonusReturned: 0, bonusCollected: 0 };
}

function newFreight(): FreightState {
  return {
    version: 1,
    orders: [],
    ledger: Object.fromEntries(freightContracts.map((c) => [c.id, emptyTally()])),
  };
}

export function freightPorts(h: HomesteadState): FreightPort[] {
  return [
    { id: 'depot', name: plan.depot.name, at: xyz(plan.depot), reach: plan.depot.reach },
    ...stations.map((s, i) => ({ id: stationId(i), name: s.name, at: xyz(s), reach: plan.postReach })),
    ...campPorts(h).map((p) => ({
      id: 'camp:' + p.id,
      name: p.name,
      at: xyz(p.at),
      reach: plan.campReach,
    })),
  ];
}

export function nearbyFreightPort(h: HomesteadState, feet: Vec3Like): FreightPort | undefined {
  return freightPorts(h)
    .filter((p) => within(feet, p.at, p.reach))
    .sort((a, b) => flat(feet, a.at) - flat(feet, b.at))[0];
}

export function freightUsesCamp(h: HomesteadState, campId: number) {
  return (
    occupiedPort(h, 'camp:' + campId) || !!h.freight?.orders.some((o) => o.originId === 'camp:' + campId)
  );
}

function reward(c: FreightContract, loads: number, bonuses: number): Partial<Cargo> {
  const result: Partial<Cargo> = {};
  for (const k of supplies) {
    const amount = loads * (c.reward[k] ?? 0) + bonuses * (c.bonus[k] ?? 0);
    if (amount) result[k] = amount;
  }
  return result;
}

function duration(a: Vec3Like, b: Vec3Like, relay: boolean) {
  // Rounding each leg to five ticks gives the relay an exact 5:4 speed ratio
  // while keeping the handoff and the return on whole simulation ticks.
  const meters = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
  const leg = Math.max(
    plan.minLegTicks,
    Math.min(plan.maxLegTicks, 5 * Math.ceil((30 + 1.2 * meters) / 5)),
  );
  return relay ? (2 * leg * 4) / 5 : 2 * leg;
}

function quote(
  ports: FreightPort[],
  from: string,
  c: FreightContract,
  bonus: boolean,
  relay: boolean,
): FreightQuote | undefined {
  const origin = ports.find((p) => p.id === from);
  const destination = ports.find((p) => p.id === stationId(c.station))!;
  if (!origin || origin.id === destination.id) return;
  return {
    origin,
    destination,
    contract: c,
    bonus,
    relay,
    duration: duration(origin.at, destination.at, relay),
    reward: reward(c, 1, Number(bonus)),
  };
}

export function freightQuote(
  h: HomesteadState,
  originId: string,
  contractId: string,
): FreightQuote | undefined {
  const c = freightContracts.find((c) => c.id === contractId);
  if (!c) return;
  return quote(freightPorts(h), originId, c, h.stops[c.station].restored, hasGear(h, 'relay'));
}

function departureError(h: HomesteadState, q: FreightQuote, order?: Order) {
  if ((h.freight?.ledger[q.contract.id].sent ?? 0) >= limit) return '该委托已达到运送上限';
  const missing = shortages(h.cargo, q.contract.cost);
  if (missing) return '行囊还缺' + missing;
  if (order) {
    const pending = reward(q.contract, order.deliveries + 1, order.bonuses + Number(q.bonus));
    if (supplies.some((k) => (pending[k] ?? 0) > limit)) return '请先领取回程货物';
  }
  return '';
}

export function freightError(
  h: HomesteadState,
  feet: Vec3Like,
  originId: string,
  contractId: string,
): string {
  const q = freightQuote(h, originId, contractId);
  if (!q) return '请选择不同的发货点和收货站';
  if (!within(feet, q.origin.at, q.origin.reach)) return '请靠近' + q.origin.name + '发货';
  const orders = h.freight?.orders ?? [];
  if (orders.length >= freightSlotLimit) return '货位已满，请先领取回程货物';
  if (orders.filter((o) => !complete(o)).length >= freightLimit) return '两架货机都在途';
  return departureError(h, q);
}

function depart(h: HomesteadState, order: Order, q: FreightQuote) {
  const tally = h.freight!.ledger[q.contract.id];
  for (const k of supplies) h.cargo[k] -= q.contract.cost[k] ?? 0;
  tally.sent++;
  if (q.bonus) tally.bonusSent++;
  order.duration = q.duration;
  order.elapsed = 0;
  order.bonus = q.bonus;
  order.relay = q.relay;
}

export function dispatchFreight(
  h: HomesteadState,
  feet: Vec3Like,
  originId: string,
  contractId: string,
  repeat = false,
): FreightResult {
  const error = freightError(h, feet, originId, contractId);
  if (error || typeof repeat !== 'boolean') return fail(error || '无效的循环设置');
  const q = freightQuote(h, originId, contractId)!;
  const f = (h.freight ??= newFreight());
  const id = Object.values(f.ledger).reduce((n, t) => n + t.sent, 1);
  const order: Order = {
    id,
    originId,
    at: xyz(q.origin.at),
    contractId,
    repeat,
    deliveries: 0,
    bonuses: 0,
    duration: 0,
    elapsed: 0,
    relay: false,
    bonus: false,
  };
  depart(h, order, q);
  f.orders.push(order);
  return {
    ok: true,
    id,
    message: q.origin.name + '已发出' + describe(q.contract.cost) + '，飞往' + q.destination.name,
  };
}

export function stopFreight(h: HomesteadState, id: number): FreightResult {
  const order = h.freight?.orders.find((o) => o.id === id);
  if (!order?.repeat) return fail('该委托没有后续班次');
  order.repeat = false;
  return { ok: true, id, message: '已停止续发，本趟仍会送回货物' };
}

/** Called only by the 100 ms world step. No wall-clock or outpost supply changes. */
export function tickFreight(h: HomesteadState): void {
  const f = h.freight;
  if (!f) return;
  for (const order of f.orders) {
    if (order.elapsed >= order.duration) continue;
    order.elapsed++;
    if (!complete(order)) continue;
    const tally = f.ledger[order.contractId];
    order.deliveries++;
    tally.returned++;
    if (order.bonus) {
      order.bonuses++;
      tally.bonusReturned++;
    }
    if (!order.repeat) continue;
    const q = freightQuote(h, order.originId, order.contractId);
    if (q && sameSpot(order.at, q.origin.at) && !departureError(h, q, order)) depart(h, order, q);
    else order.repeat = false;
  }
}

export function freightCollectionError(h: HomesteadState, feet: Vec3Like, id: number): string {
  const order = h.freight?.orders.find((o) => o.id === id);
  if (!order) return '没有这笔待领货物';
  if (!order.deliveries) return '货机尚未返航到站';
  const port = freightPorts(h).find((p) => p.id === order.originId);
  if (!port || !sameSpot(order.at, port.at)) return '发货点已变动';
  if (!within(feet, order.at, port.reach)) return '请回到' + port.name + '领取';
  const c = freightContracts.find((c) => c.id === order.contractId)!;
  const pending = reward(c, order.deliveries, order.bonuses);
  if (supplies.some((k) => h.cargo[k] + (pending[k] ?? 0) > limit)) return '行囊已满，请腾出空间';
  return '';
}

export function collectFreight(h: HomesteadState, feet: Vec3Like, id: number): FreightResult {
  const error = freightCollectionError(h, feet, id);
  if (error) return fail(error);
  const f = h.freight!;
  const order = f.orders.find((o) => o.id === id)!;
  const tally = f.ledger[order.contractId];
  const c = freightContracts.find((c) => c.id === order.contractId)!;
  const pending = reward(c, order.deliveries, order.bonuses);
  for (const k of supplies) h.cargo[k] += pending[k] ?? 0;
  tally.collected += order.deliveries;
  tally.bonusCollected += order.bonuses;
  order.deliveries = order.bonuses = 0;
  if (complete(order)) f.orders.splice(f.orders.indexOf(order), 1);
  return { ok: true, id, message: '已收货 · ' + describe(pending) };
}

// The street pad sits under the viaduct. Leave through its west side before
// climbing. Routes that cross the two tower blocks use a higher cruise level.
function gate(p: FreightPort): Vec3Like {
  return {
    x: p.id === 'post:street' ? 104 : p.at.x,
    y: p.at.y + (p.id.startsWith('camp:') && Number(p.id.slice(5)) > 100 ? 8.4 : 5.6),
    z: p.at.z,
  };
}

export function cruiseHeight(a: Vec3Like, b: Vec3Like) {
  const dx = b.x - a.x,
    dz = b.z - a.z;
  function crosses(x0: number, x1: number, z0: number, z1: number) {
    if (!dx) return a.x >= x0 && a.x <= x1 && Math.min(a.z, b.z) <= z1 && Math.max(a.z, b.z) >= z0;
    const begin = Math.max(0, ((dx > 0 ? x0 : x1) - a.x) / dx);
    const end = Math.min(1, ((dx > 0 ? x1 : x0) - a.x) / dx);
    const first = a.z + begin * dz,
      last = a.z + end * dz;
    return begin <= end && Math.min(first, last) <= z1 && Math.max(first, last) >= z0;
  }
  return crosses(127, 146, -1, 17) || crosses(111, 128, 29, 46) ? 71 : Math.max(27, a.y + 10, b.y + 10);
}

function interpolate(a: Vec3Like, b: Vec3Like, t: number): Vec3Like {
  const u = t * t * (3 - 2 * t);
  return { x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u, z: a.z + (b.z - a.z) * u };
}

/** Map and 3D world use the same round trip, including takeoff, descent and touchdown. */
export function freightPosition(origin: FreightPort, destination: FreightPort, progress: number): Vec3Like {
  const t = Math.max(0, 1 - Math.abs(2 * progress - 1));
  const a = gate(origin),
    b = gate(destination);
  const out = origin.id === 'post:street' ? 0.08 : 0;
  const back = destination.id === 'post:street' ? 0.08 : 0;
  if (t < out) return interpolate({ ...a, x: origin.at.x }, a, t / out);
  if (t > 1 - back) return interpolate({ ...b, x: destination.at.x }, b, (1 - t) / back);
  const y = cruiseHeight(a, b);
  const climb = 0.16;
  if (t < out + climb) return interpolate(a, { ...a, y }, (t - out) / climb);
  if (t > 1 - back - climb) return interpolate(b, { ...b, y }, (1 - t - back) / climb);
  return interpolate({ ...a, y }, { ...b, y }, (t - out - climb) / (1 - out - back - 2 * climb));
}

export function freightTrips(h: HomesteadState): FreightTrip[] {
  if (!h.freight?.orders.length) return [];
  const ports = freightPorts(h);
  return h.freight.orders.map((order) => {
    const c = freightContracts.find((c) => c.id === order.contractId)!;
    const q = quote(ports, order.originId, c, order.bonus, order.relay)!;
    const progress = order.elapsed / order.duration;
    const done = complete(order);
    const returning = !done && progress >= 0.5;
    return {
      ...q,
      id: order.id,
      elapsed: order.elapsed,
      progress,
      returning,
      complete: done,
      position: freightPosition(q.origin, q.destination, progress),
      cargo: done ? {} : returning ? q.reward : { ...c.cost },
      pending: reward(c, order.deliveries, order.bonuses),
      deliveries: order.deliveries,
      repeat: order.repeat,
    };
  });
}

const whole = (n: number, max = limit) => Number.isSafeInteger(n) && n >= 0 && n <= max;
function fields(value: unknown, keys: readonly string[]) {
  return (
    !!value &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    Object.keys(value).length === keys.length &&
    keys.every((k) => Object.hasOwn(value, k))
  );
}
const tallyFields = Object.keys(emptyTally()) as (keyof Tally)[];
const orderFields = [
  'id',
  'originId',
  'at',
  'contractId',
  'duration',
  'elapsed',
  'relay',
  'bonus',
  'repeat',
  'deliveries',
  'bonuses',
];

/**
 * Replay paid and actually collected loads against the homestead's expected
 * inventory. For each contract, sent = airborne + returned and returned =
 * waiting + collected. The same identities must hold for restoration bonuses.
 */
export function validateFreight(h: HomesteadState, cargo: Cargo): boolean {
  const f = h.freight;
  if (f === undefined) return true;
  if (
    !fields(f, ['version', 'ledger', 'orders']) ||
    f.version !== plan.version ||
    !fields(
      f.ledger,
      freightContracts.map((c) => c.id),
    ) ||
    !Array.isArray(f.orders) ||
    f.orders.length > freightSlotLimit ||
    cargo === h.cargo
  )
    return false;

  let sent = 0;
  const expected = { ...cargo };
  for (const c of freightContracts) {
    const t = f.ledger[c.id];
    if (
      !fields(t, tallyFields) ||
      !tallyFields.every((k) => whole(t[k])) ||
      t.collected > t.returned ||
      t.returned > t.sent ||
      t.bonusCollected > t.collected ||
      t.bonusCollected > t.bonusReturned ||
      t.bonusReturned > t.returned ||
      t.bonusReturned > t.bonusSent ||
      t.bonusSent > t.sent ||
      (t.bonusSent > 0 && !h.stops[c.station].restored)
    )
      return false;
    sent += t.sent;
    const received = reward(c, t.collected, t.bonusCollected);
    for (const k of supplies) expected[k] += (received[k] ?? 0) - t.sent * (c.cost[k] ?? 0);
  }

  const ports = freightPorts(h);
  const counts = new Map(
    freightContracts.map((c) => [c.id, { active: 0, activeBonus: 0, waiting: 0, waitingBonus: 0 }]),
  );
  let active = 0,
    lastId = 0;
  for (const order of f.orders) {
    if (
      !fields(order, orderFields) ||
      !whole(order.id, sent) ||
      order.id <= lastId ||
      !fields(order.at, ['x', 'y', 'z']) ||
      typeof order.repeat !== 'boolean' ||
      typeof order.bonus !== 'boolean' ||
      typeof order.relay !== 'boolean' ||
      !whole(order.deliveries) ||
      !whole(order.bonuses, order.deliveries) ||
      !whole(order.duration) ||
      !whole(order.elapsed, order.duration)
    )
      return false;
    const c = freightContracts.find((c) => c.id === order.contractId);
    if (
      !c ||
      (order.bonus && !h.stops[c.station].restored) ||
      (!order.bonus && order.bonuses) ||
      (order.relay && (!Array.isArray(h.gear?.crafted) || !h.gear.crafted.includes('relay')))
    )
      return false;
    const q = quote(ports, order.originId, c, order.bonus, order.relay);
    if (!q || order.duration !== q.duration || !sameSpot(order.at, q.origin.at)) return false;
    const done = complete(order);
    if (done && (order.repeat || !order.deliveries || (order.bonus && !order.bonuses))) return false;
    const due = reward(c, order.deliveries + Number(!done), order.bonuses + Number(!done && order.bonus));
    if (supplies.some((k) => (due[k] ?? 0) > limit)) return false;
    const count = counts.get(c.id)!;
    if (!done) {
      if (++active > freightLimit) return false;
      count.active++;
      if (order.bonus) count.activeBonus++;
    }
    count.waiting += order.deliveries;
    count.waitingBonus += order.bonuses;
    lastId = order.id;
  }
  for (const c of freightContracts) {
    const t = f.ledger[c.id],
      count = counts.get(c.id)!;
    if (
      t.sent !== t.returned + count.active ||
      t.returned !== t.collected + count.waiting ||
      t.bonusSent !== t.bonusReturned + count.activeBonus ||
      t.bonusReturned !== t.bonusCollected + count.waitingBonus
    )
      return false;
  }
  if (!supplies.every((k) => Number.isSafeInteger(expected[k]))) return false;
  Object.assign(cargo, expected);
  return true;
}
