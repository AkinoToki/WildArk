import { routeDistance } from './airway';
import type { Supply } from './homestead';
import { storageLimit, type DistributionState, type NetworkPort, type RoutePlan, type SupplyRoute } from './distributionTypes';

export function acceptsSource(p: NetworkPort, item: Supply) {
  return p.kind === 'store' || (p.kind === 'output' && (item === 'metal' || item === 'brick'));
}

export function reservedInbound(routes: SupplyRoute[], to: string, item: Supply) {
  let amount = 0;
  for (const r of routes) {
    if (r.to === to && r.item === item && r.flight) amount += r.flight.amount;
  }
  return amount;
}

export function reserveFor(routes: SupplyRoute[], id: string, item: Supply, editId?: number) {
  let keep = 0;
  for (const r of routes) {
    if (r.id !== editId && r.enabled && r.item === item && (r.auto ? r.auto.sources.includes(id) : r.from === id))
      keep = Math.max(keep, r.reserve);
  }
  return keep;
}

export function receiving(routes: SupplyRoute[], p: NetworkPort, plan: RoutePlan, filling = false) {
  const stock = p.stock[plan.item] ?? 0;
  const inbound = reservedInbound(routes, p.id, plan.item);
  const covered = stock + inbound;
  const gap = Math.max(0, plan.target - covered);
  const demand = filling || covered < (plan.auto?.low ?? plan.target) ? gap : 0;
  return { stock, inbound, covered, gap, demand, free: Math.max(0, storageLimit - covered) };
}

export interface SupplyBid {
  port: NetworkPort;
  amount: number;
  available: number;
  reason: string;
  harvest: boolean;
  distance: number;
}

// Ship real inventory before asking a repaired post to harvest. Predicted
// incoming stock is never eligible to leave before the aircraft lands.
export function bestSupply(bids: SupplyBid[], strategy: 'near' | 'stock') {
  const tier = (b: SupplyBid) => b.amount > 0 ? 0 : b.harvest ? 1 : 2;
  return bids.sort((a, b) =>
    tier(a) - tier(b) ||
    (strategy === 'stock' ? b.available - a.available : 0) ||
    a.distance - b.distance ||
    (a.port.id < b.port.id ? -1 : a.port.id > b.port.id ? 1 : 0)
  )[0];
}

export function suggestedSources(ports: NetworkPort[], dst: NetworkPort, item: Supply) {
  return ports.filter((p) => p !== dst && p.id !== dst.id && !p.blocked && acceptsSource(p, item))
    .sort((a, b) => Number(!!b.stock[item]) - Number(!!a.stock[item]) ||
      routeDistance(a.at, dst.at, []) - routeDistance(b.at, dst.at, []));
}

// Two rotating queues draw on the same four physical aircraft. After three
// express launches, offer a turn to regular freight. Only actual launches count.
export function* departures(net: DistributionState, rank: (r: SupplyRoute) => number) {
  const normal: number[] = [], express: number[] = [];
  for (let i = 0; i < net.routes.length; i++) {
    const index = (net.cursor + i) % net.routes.length;
    const r = net.routes[index];
    if (r.enabled && !r.flight) (r.auto?.urgent ? express : normal).push(index);
  }
  // A regular launch must not keep resetting the express queue to its
  // first three entries (and vice versa) when routes are grouped by class.
  function rotate(queue: number[], last?: number, owed?: number) {
    const turn = queue.findIndex((i) => net.routes[i].id === owed);
    if (turn >= 0) {
      queue.push(...queue.splice(0, turn));
      return;
    }
    if (last === undefined || !queue.length) return;
    const start = net.routes.findIndex((r) => r.id === last);
    if (start < 0) return;
    const n = net.routes.length;
    queue.sort((a, b) => (a - start - 1 + n) % n - (b - start - 1 + n) % n);
  }
  rotate(normal, net.lastRegular, net.nextRegular);
  rotate(express, net.lastExpress, net.nextExpress);
  while (normal.length || express.length) {
    const queue = !express.length || (normal.length && (net.expressRun ?? 0) >= 3) ? normal : express;
    const owed = queue === normal ? net.nextRegular : net.nextExpress;
    const first = net.routes[queue[0]];
    let pos = 0;
    // Only a coordinated order may lend its turn. Do not skip over a
    // hand-planned order or borrow again before repaying a skipped turn.
    if (owed === undefined && queue.length > 1 && first.auto?.strategy === 'flow') {
      let best = rank(first);
      if (best) for (let i = 1; i < queue.length; i++) {
        const r = net.routes[queue[i]];
        if (r.auto?.strategy !== 'flow') break;
        const score = rank(r);
        if (score > best) { best = score; pos = i; }
      }
    }
    const index = queue.splice(pos, 1)[0];
    yield { index, loan: pos ? first.id : undefined, repaid: owed === net.routes[index].id };
  }
}

// Only commit on take-off. The planner passes a shallow copy of the turn
// counters, so looking at a queue never consumes a turn in the simulation.
export function recordDeparture(net: DistributionState, index: number, loan?: number) {
  const r = net.routes[index];
  const express = r.auto?.urgent;
  const next = express ? 'nextExpress' : 'nextRegular';
  if (loan !== undefined) net[next] = loan;
  else delete net[next];
  if (express) {
    net.lastExpress = r.id;
    net.expressRun = Math.min(3, (net.expressRun ?? 0) + 1);
  } else {
    net.lastRegular = r.id;
    delete net.expressRun;
  }
  net.cursor = (index + 1) % net.routes.length;
}
