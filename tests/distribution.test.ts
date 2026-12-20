import { describe, expect, it } from 'vitest';
import { advanceRecovery, verifyConservation } from '../src/recovery/sim/engine';
import { createIrrigatedTrial, RecoveryStore, validateSnapshot } from '../src/recovery/storage/store';
import {
  newHomestead,
  place,
  pack,
  useStation,
  stations,
  type Supply,
} from '../src/recovery/sim/homestead';
import {
  deployTwinLines,
  dismantleMachine,
  machineAt,
  placeMachine,
  verifyFactoryConservation,
} from '../src/recovery/sim/factory';
import {
  checkPlan,
  distributionPorts,
  moveStock,
  removeRoute,
  routeStatus,
  saveRoute,
  toggleRoute,
} from '../src/recovery/sim/distribution';
import { routePosition, routeTicks, routeDistance } from '../src/recovery/sim/airway';
import { toggleGear } from '../src/recovery/sim/gear';
import { editKit } from '../src/recovery/sim/architecture';
import { type RoutePlan } from '../src/recovery/sim/distributionTypes';
import type { RecoverySnapshot } from '../src/recovery/sim/types';

const depot = { x: 53.48, y: 0, z: 1.32 },
  a = { x: 60, y: 0, z: 27, turn: 0 },
  b = { x: 66, y: 0, z: 27, turn: 0 };
const plan: RoutePlan = {
  from: 'depot',
  to: 'post:shore',
  via: [],
  item: 'wood',
  batch: 3,
  reserve: 1,
  target: 5,
  repeat: true,
};
function fresh() {
  const s = createIrrigatedTrial();
  const h = (s.homestead = newHomestead());
  return { s, h };
}
function check(s: RecoverySnapshot) {
  expect(verifyConservation(s)).toEqual({ ok: true, errors: [] });
  expect(verifyFactoryConservation(s.factory!)).toEqual({ ok: true, errors: [] });
  expect(validateSnapshot(s).valid).toBe(true);
}
function recover(s: RecoverySnapshot) {
  check(s);
  const store = new RecoveryStore(null);
  const result = store.importJson(store.exportJson(s));
  expect(result.ok).toBe(true);
  return result.snapshot!;
}
function schedule(s: RecoverySnapshot, patch: Partial<RoutePlan> = {}) {
  const r = saveRoute(s, { ...plan, ...patch });
  expect(r.ok, r.message).toBe(true);
  return s.homestead!.distribution!.routes.at(-1)!;
}
function stock(s: RecoverySnapshot, id: string, item: Supply) {
  return distributionPorts(s).find((p) => p.id === id)?.stock[item] ?? 0;
}
describe('independent warehouses and scheduled cargo', () => {
  it('works on old saves, uses real pickup distance and keeps two field lockers independent', () => {
    const { s, h } = fresh();
    expect(recover(s).homestead!.distribution).toBeUndefined();
    expect(place(h, 'warehouse', a, b)).toBe('');
    expect(place(h, 'warehouse', b, a)).toBe('');
    expect(moveStock(s, b, 'store:1', 'wood', 3, true).ok).toBe(false);
    expect(moveStock(s, a, 'store:1', 'wood', 6, true).ok).toBe(true);
    expect(pack(h, 1, a)).toBe(false);
    expect(stock(s, 'store:2', 'wood')).toBe(0);
    const r = schedule(s, { from: 'store:1', to: 'store:2' });
    advanceRecovery(s, 1);
    expect(r.flight?.amount).toBe(3);
    expect(moveStock(s, b, 'store:2', 'wood', 1, false).ok).toBe(false);
    expect(pack(h, 2, b)).toBe(false);
    const middle = recover(s);
    advanceRecovery(s, 240);
    advanceRecovery(middle, 240);
    expect(middle.homestead).toEqual(s.homestead);
    expect(stock(s, 'store:1', 'wood')).toBe(1);
    expect(stock(s, 'store:2', 'wood')).toBe(5);
    expect(r.delivered).toBe(5);
    expect(routeStatus(s, r)).toContain('目标');
    expect(removeRoute(s, r.id).ok).toBe(true);
    expect(pack(h, 2, b)).toBe(false);
    expect(moveStock(s, b, 'store:2', 'wood', 5, false).ok).toBe(true);
    expect(pack(h, 2, b)).toBe(true);
    expect(place(h, 'warehouse', b, a)).toBe('');
    expect(stock(s, 'store:2', 'wood')).toBe(0);
    check(s);
  });
  it('does not teleport, drop or double-book a shipment while an order is paused and edited', () => {
    const { s, h } = fresh();
    expect(moveStock(s, depot, 'depot', 'wood', 10, true).ok).toBe(true);
    const r = schedule(s, { via: [{ x: 14, z: 38 }] });
    expect(advanceRecovery(s, 1)[0].distributionChanged).toBe(true);
    const duration = r.flight!.duration;
    toggleGear(h, 'surveyor');
    advanceRecovery(s, 10, { paused: true });
    expect(r.flight!.elapsed).toBe(0);
    expect(removeRoute(s, r.id).ok).toBe(false);
    expect(saveRoute(s, { ...plan, to: 'post:cloud' }, r.id).ok).toBe(false);
    expect(toggleRoute(s, r.id).ok).toBe(true);
    advanceRecovery(s, duration - 1);
    expect(stock(s, 'post:shore', 'wood')).toBe(0);
    advanceRecovery(s, 1);
    expect(stock(s, 'post:shore', 'wood')).toBe(3);
    expect(r.flight).toBeUndefined();
    expect(r.enabled).toBe(false);
    expect(advanceRecovery(s, 1)[0].distributionChanged).toBeFalsy();
    expect(saveRoute(s, { ...plan, to: 'post:cloud', repeat: false }, r.id).ok).toBe(true);
    advanceRecovery(s, 800);
    expect(stock(s, 'post:cloud', 'wood')).toBe(3);
    expect(stock(s, 'post:shore', 'wood')).toBe(3);
    expect(stock(s, 'depot', 'wood')).toBe(4);
    check(s);
  });
  it('reserves capacity for simultaneous arrivals, including against a manual deposit', () => {
    const { s, h } = fresh();
    for (let i = 0; i < 39; i++) {
      useStation(h, 0, stations[0]);
      advanceRecovery(s, 900);
    }
    expect(moveStock(s, stations[0], 'post:shore', 'wood', 117, true).ok).toBe(true);
    expect(moveStock(s, depot, 'depot', 'wood', 5, true).ok).toBe(true);
    expect(moveStock(s, stations[1], 'post:street', 'wood', 5, true).ok).toBe(true);
    schedule(s, { batch: 2, target: 120 });
    schedule(s, { from: 'post:street', batch: 3, target: 120 });
    advanceRecovery(s, 1);
    expect(h.distribution!.routes.map((r) => r.flight!.amount)).toEqual([2, 1]);
    useStation(h, 0, stations[0]);
    expect(moveStock(s, stations[0], 'post:shore', 'wood', 1, true).ok).toBe(false);
    check(recover(s));
    advanceRecovery(s, 400);
    expect(stock(s, 'post:shore', 'wood')).toBe(120);
    check(s);
  });
  it('rotates limited departure slots and never starves a queued route', () => {
    const { s, h } = fresh();
    for (const key of ['wood', 'seed'] as const) moveStock(s, depot, 'depot', key, h.cargo[key], true);
    for (const item of ['wood', 'seed'] as const)
      for (const to of ['post:shore', 'post:street', 'post:cloud']) {
        schedule(s, { to, item, batch: 1, reserve: 0, target: 2 });
      }
    advanceRecovery(s, 1);
    expect(h.distribution!.routes.filter((r) => r.flight)).toHaveLength(4);
    for (let n = 0; n < 18; n++) {
      advanceRecovery(s, 40);
      expect(h.distribution!.routes.filter((r) => r.flight).length).toBeLessThanOrEqual(4);
      check(s);
    }
    expect(h.distribution!.routes.map((r) => r.delivered)).toEqual([2, 2, 2, 2, 2, 2]);
  });
  it('accepts multi-leg relay networks and protects the structure of occupied room depots', () => {
    const { s, h } = fresh();
    for (const [kind, turn] of [
      ['base', 0],
      ['door', 0],
      ['wall', 2],
      ['terrace', 1],
    ] as const) {
      expect(editKit(h, { kind, at: { ...a, turn } }, b)).toBe('');
    }
    moveStock(s, depot, 'depot', 'wood', 4, true);
    schedule(s, { to: 'camp:101', repeat: false, reserve: 0, batch: 4 });
    schedule(s, { from: 'camp:101', reserve: 1, to: 'post:street' });
    const remove = () => editKit(h, { kind: 'terrace', at: { ...a, turn: 1 }, remove: true }, b);
    expect(remove()).toBeTruthy();
    advanceRecovery(s, 500);
    expect(stock(s, 'camp:101', 'wood')).toBe(1);
    expect(stock(s, 'post:street', 'wood')).toBe(3);
    removeRoute(s, 2);
    removeRoute(s, 1);
    expect(remove()).toBeTruthy();
    moveStock(s, a, 'camp:101', 'wood', 1, false);
    expect(remove()).toBe('');
    check(s);
  });
});

describe('field to factory logistics', () => {
  it('waits for local repairs and cooldown, collects both yields on demand, then stops at target', () => {
    const { s, h } = fresh();
    const cloud = stations[2];
    const r = schedule(s, {
      from: 'post:cloud',
      to: 'depot',
      item: 'ore',
      reserve: 0,
      target: 6,
      batch: 6,
    });
    advanceRecovery(s, 301);
    expect(h.stops[2].visits).toBe(0);
    useStation(h, 2, cloud);
    useStation(h, 2, cloud);
    expect(routeStatus(s, r)).toContain('补给');
    advanceRecovery(s, 299);
    expect(h.stops[2].visits).toBe(1);
    expect(r.flight).toBeUndefined();
    advanceRecovery(s, 1);
    expect(h.stops[2].visits).toBe(2);
    expect(r.flight?.amount).toBe(6);
    const copy = recover(s);
    advanceRecovery(copy, 700);
    expect(stock(copy, 'depot', 'ore')).toBe(6);
    expect(stock(copy, 'post:cloud', 'ore')).toBe(2);
    expect(stock(copy, 'post:cloud', 'wood')).toBe(2);
    expect(copy.homestead!.stops[2].visits).toBe(2);
    check(copy);
  });
  it('runs a repaired station, a player relay, one idle-drill line and a field supply cache end to end', () => {
    const { s, h } = fresh(),
      f = s.factory!;
    deployTwinLines(f);
    for (const m of f.machines) if (m.kind === 'drill') m.enabled = false;
    const cloud = stations[2];
    useStation(h, 2, cloud);
    useStation(h, 2, cloud);
    expect(place(h, 'warehouse', a, b)).toBe('');
    expect(place(h, 'warehouse', b, a)).toBe('');
    const raw = { item: 'ore', reserve: 0, batch: 6, target: 6 } as const;
    schedule(s, { ...raw, from: 'post:cloud', to: 'store:1', via: [{ x: 118, z: 35 }] });
    schedule(s, { ...raw, from: 'store:1', to: 'mill:3:8', reserve: 1, batch: 4 });
    schedule(s, { item: 'metal', reserve: 2, from: 'out:9:8', to: 'store:2', target: 8, batch: 4 });
    schedule(s, { item: 'brick', reserve: 0, from: 'out:9:8', to: 'store:2', target: 1, batch: 1 });
    advanceRecovery(s, 437);
    const middle = recover(s);
    advanceRecovery(middle, 1900);
    advanceRecovery(s, 1900);
    expect(middle.homestead).toEqual(s.homestead);
    expect(middle.factory).toEqual(f);
    expect(stock(s, 'store:1', 'ore')).toBeGreaterThanOrEqual(1);
    expect(stock(s, 'store:2', 'metal')).toBe(8);
    expect(stock(s, 'store:2', 'brick')).toBe(1);
    expect(stock(s, 'out:9:8', 'metal')).toBeGreaterThanOrEqual(2);
    expect(stock(s, 'out:9:2', 'metal')).toBe(0);
    expect(f.stats.replenishedOre).toBeGreaterThanOrEqual(5);
    check(s);
  });
  it('keeps deliveries in a recoverable crate when a mill is removed mid-flight', () => {
    const { s, h } = fresh(),
      f = s.factory!;
    deployTwinLines(f);
    useStation(h, 2, stations[2]);
    expect(moveStock(s, stations[2], 'post:cloud', 'ore', 8, true).ok).toBe(true);
    const order = schedule(s, {
      from: 'post:cloud',
      to: 'mill:3:2',
      item: 'ore',
      reserve: 0,
      batch: 8,
      target: 8,
    });
    advanceRecovery(s, 1);
    expect(order.flight?.amount).toBe(8);
    expect(dismantleMachine(f, machineAt(f, 3, 2)!.id).ok).toBe(true);
    const copy = recover(s);
    advanceRecovery(copy, 350);
    const port = distributionPorts(copy).find((p) => p.id === order.to)!;
    expect(port.blocked).toBeTruthy();
    expect(port.stock.ore).toBe(8);
    expect(moveStock(copy, port.at, port.id, 'ore', 3, false).ok).toBe(true);
    expect(placeMachine(copy.factory!, 'mill', 3, 2, 0, { loaned: true, id: 'loan:mill' }).ok).toBe(true);
    advanceRecovery(copy, 1);
    expect(stock(copy, order.to, 'ore')).toBeLessThan(5);
    check(copy);
  });
  it('rejects malformed plans and tampering with in-flight timing, cargo, and warehouses', () => {
    const { s } = fresh();
    for (const patch of [
      { batch: 1.5 },
      { reserve: -1 },
      { via: [{ x: 0, z: 49 }] },
      { via: Array.from({ length: 4 }, (_, x) => ({ x, z: 1 })) },
      { item: 'invalid' },
      { to: 'depot' },
    ]) {
      expect(checkPlan(s, { ...plan, ...patch } as RoutePlan)).toBeTruthy();
    }
    moveStock(s, depot, 'depot', 'wood', 6, true);
    schedule(s);
    expect(checkPlan(s, plan)).toBeTruthy();
    advanceRecovery(s, 1);
    check(s);
    for (const fault of ['timing', 'amount', 'stack', 'route', 'location', 'type']) {
      const copy = structuredClone(s);
      const net = copy.homestead!.distribution!,
        r = net.routes[0];
      if (fault === 'timing') r.flight!.duration++;
      if (fault === 'amount') r.flight!.amount--;
      if (fault === 'stack') net.stores.depot.wood = 4;
      if (fault === 'route') net.routes.push({ ...r });
      if (fault === 'location') r.from = 'store:999';
      if (fault === 'type') net.stores.depot.ore = -1;
      expect(validateSnapshot(copy).valid, fault).toBe(false);
    }
  });
  it('flies through the waypoint in world space and accounts for the detour and relay', () => {
    const start = { x: 0, y: 0, z: 0 },
      end = { x: 10, y: 0, z: 10 },
      via = [{ x: 0, z: 10 }];
    expect(routeDistance(start, end, via)).toBe(20);
    expect(routeDistance(start, end, via)).toBeGreaterThan(routeDistance(start, end, []));
    expect(routeTicks(start, end, via, true)).toBeLessThan(routeTicks(start, end, via, false));
    const pos = routePosition(start, end, via, 0.5);
    expect(pos.x).toBeCloseTo(0);
    expect(pos.z).toBeCloseTo(10);
    expect(routePosition(start, end, via, 0.93).y).toBeLessThan(pos.y);
  });
});
