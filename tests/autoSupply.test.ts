import { describe, expect, it } from 'vitest';
import { createIrrigatedTrial, RecoveryStore, validateSnapshot } from '../src/recovery/storage/store';
import { advanceRecovery, verifyConservation } from '../src/recovery/sim/engine';
import { deployTwinLines, verifyFactoryConservation } from '../src/recovery/sim/factory';
import { autoPreview, checkPlan, distributionPorts, moveStock, occupiedPort, removeRoute, routeStatus, saveRoute, toggleRoute } from '../src/recovery/sim/distribution';
import { newHomestead, stations, useStation } from '../src/recovery/sim/homestead';
import { routeTicks } from '../src/recovery/sim/airway';
import type { RoutePlan } from '../src/recovery/sim/distributionTypes';

const hub = 'depot', lake = 'post:shore', town = 'post:street', rim = 'post:cloud';
function request(to = town, sources = [lake, hub]): RoutePlan {
  return { from: sources[0], to, via: [], item: 'wood', reserve: 1, target: 6, batch: 4, repeat: true,
    auto: { sources, low: 2, strategy: 'near', urgent: false } };
}
function world() {
  const s = createIrrigatedTrial(), h = s.homestead = newHomestead();
  function move(id: string, amount: number) {
    const at = distributionPorts(s).find((p) => p.id === id)!.at;
    expect(moveStock(s, at, id, 'wood', Math.abs(amount), amount > 0).ok).toBe(true);
  }
  function add(p: RoutePlan) {
    expect(saveRoute(s, p).ok).toBe(true);
    return h.distribution!.routes.at(-1)!;
  }
  function audit() {
    expect(verifyFactoryConservation(s.factory!).ok && verifyConservation(s).ok).toBe(true);
    expect(validateSnapshot(s).valid).toBe(true);
  }
  return { s, h, move, add, audit };
}

describe('R6 multi-warehouse dispatch', () => {
  it('takes the nearer real stock first, switches supplier, and finishes a multi-leg refill after reload', () => {
    const { s, h, move, add, audit } = world();
    move(lake, 6); move(hub, 4);
    const plan = request(), r = add(plan);
    plan.auto!.sources.splice(0);
    const before = JSON.stringify(s);
    expect(autoPreview(s, r, r.id)?.winner?.port.id).toBe(hub);
    expect(JSON.stringify(s)).toBe(before);
    advanceRecovery(s, 1);
    expect(r.from).toBe(hub);
    expect(r.flight?.amount).toBe(3);
    expect(r.filling).toBe(true);
    expect(occupiedPort(h, lake)).toBe(true);
    const db = new RecoveryStore(null);
    const after = db.importJson(db.exportJson(s)).snapshot!;
    const remaining = r.flight!.duration;
    advanceRecovery(s, remaining);
    expect(r.from).toBe(lake);
    expect(r.flight?.amount).toBe(3);
    advanceRecovery(s, 500);
    advanceRecovery(after, 500 + remaining);
    const net = h.distribution!;
    expect(net.stores).toEqual({ [lake]: { wood: 3 }, [hub]: { wood: 1 }, [town]: { wood: 6 } });
    expect(after.homestead!.distribution).toEqual(net);
    expect(r.filling).toBeUndefined();
    move(town, -4);
    advanceRecovery(s, 100);
    expect(r.flight).toBeUndefined();
    expect(routeStatus(s, r)).toContain('补货线');
    move(town, -1);
    advanceRecovery(s, 1);
    expect(r.flight?.amount).toBe(2);
    audit();
  });

  it('uses surplus instead of proximity and locks the leg even when another warehouse gets stocked', () => {
    const { s, move, add, audit } = world();
    move(lake, 5); move(hub, 2);
    const p = request();
    p.auto!.strategy = 'stock';
    p.via = [{ x: 42, z: -16 }];
    const r = add(p);
    advanceRecovery(s, 1);
    expect(r.from).toBe(lake);
    expect(r.flight?.duration).toBe(routeTicks(stations[0], stations[1], p.via, false));
    move(hub, 3);
    toggleRoute(s, r.id);
    expect(saveRoute(s, request(), r.id).ok || removeRoute(s, r.id).ok).toBe(false);
    advanceRecovery(s, 500);
    expect(r.from).toBe(lake);
    expect(r.delivered).toBe(4);
    expect(r.enabled).toBe(false);
    audit();
  });

  it('protects another enabled reserve and subtracts an existing manual flight from a shared goal', () => {
    const { s, h, move, add, audit } = world();
    move(hub, 5); move(lake, 5);
    add({ ...request(), from: hub, auto: undefined, batch: 3, reserve: 2 });
    const r = add({ ...request(), reserve: 0 });
    advanceRecovery(s, 1);
    expect(r.from).toBe(lake);
    expect(r.flight?.amount).toBe(3);
    expect(h.distribution!.stores[hub]?.wood).toBe(2);
    advanceRecovery(s, 600);
    expect(h.distribution!.stores[town].wood).toBe(6);
    audit();
  });

  it('shares the last units between competing receivers without overdrawing', () => {
    const { s, h, move, add, audit } = world();
    move(hub, 6);
    add(request(town, [hub]));
    const rush = request(rim, [hub]);
    rush.auto!.urgent = true;
    add(rush);
    advanceRecovery(s, 1);
    expect(h.distribution!.routes.map((r) => r.flight?.amount)).toEqual([1, 4]);
    expect(h.distribution!.stores[hub].wood).toBe(1);
    audit();
  });

  it('reserves a turn for standard freight after three urgent launches', () => {
    const { s, h, move, add, audit } = world();
    move(hub, 8);
    moveStock(s, distributionPorts(s)[0].at, hub, 'seed', 4, true);
    for (const [i, to] of [rim, town, lake, rim, town].entries()) {
      const p = request(to, [hub]);
      if (i >= 3) p.item = 'seed';
      p.auto!.urgent = i < 4;
      add({ ...p, batch: 1 });
    }
    advanceRecovery(s, 1);
    expect(h.distribution!.routes.map((r) => !!r.flight)).toEqual([true, true, true, false, true]);
    advanceRecovery(s, 300);
    expect(h.distribution!.routes.every((r) => r.delivered || r.flight)).toBe(true);
    audit();
  });

  it('includes dormant supplier legs in loop protection and never circulates a balanced load', () => {
    const { s, h, move, add, audit } = world();
    move(lake, 6);
    add({ ...request(town, [hub, lake]), reserve: 0 });
    add({ ...request(lake, [town]), reserve: 0 });
    advanceRecovery(s, 1200);
    expect(h.distribution!.routes.map((r) => r.delivered)).toEqual([3, 0]);
    expect(h.distribution!.stores[town].wood).toBe(3);
    audit();
  });

  it('collects only on demand after repair and preserves the byproduct', () => {
    const { s, h, add, audit } = world();
    const r = add({ ...request(hub, [lake, rim]), item: 'ore', batch: 6, reserve: 0 });
    advanceRecovery(s, 400);
    expect(r.delivered).toBe(0);
    useStation(h, 2, stations[2]); useStation(h, 2, stations[2]);
    advanceRecovery(s, 1600);
    expect(h.distribution!.stores[rim]).toEqual({ ore: 2, wood: 2 });
    expect(r.delivered).toBe(6);
    audit();
  });

  it('sends to the selected mill and sources finished iron in whole ingots', () => {
    const { s, h, add, audit } = world();
    deployTwinLines(s.factory!);
    useStation(h, 2, stations[2]); useStation(h, 2, stations[2]);
    add({ ...request('mill:3:8', [hub, rim]), item: 'ore', reserve: 0 });
    const r = add({ ...request(town, ['out:9:2', 'out:9:8']), item: 'metal', reserve: 0 });
    advanceRecovery(s, 1900);
    expect(r.delivered).toBeGreaterThan(0);
    expect(r.delivered % 2).toBe(0);
    expect(h.distribution!.routes[0].delivered).toBeGreaterThan(0);
    audit();
  });

  it('rejects bad pools, unknown sockets, duplicate orders and forged origins or thresholds', () => {
    const { s, add, audit } = world();
    const p = request();
    for (const sources of [[], [lake, lake], [lake, town], [lake, 'store:999'], [hub]])
      expect(checkPlan(s, { ...p, auto: { ...p.auto!, sources } })).toBeTruthy();
    const r = add(p);
    expect(checkPlan(s, request(town, [rim]))).toBeTruthy();
    audit();
    for (const change of [{ low: 0 }, { low: 7 }, { urgent: 'yes' }, { strategy: 'bad' }, { sources: [rim] }]) {
      r.auto = { ...p.auto!, ...change } as RoutePlan['auto'];
      expect(validateSnapshot(s).valid).toBe(false);
    }
  });
});

it('retains an open refill across a dry interval and a player edit of the eligible suppliers', () => {
  const { s, h, move, add, audit } = world();
  move(hub, 4);
  const order = add(request(town, [hub]));
  advanceRecovery(s, 350);
  expect(order).toMatchObject({ delivered: 3, filling: true });
  move(lake, 4);
  expect(saveRoute(s, request(town, [lake]), order.id).ok).toBe(true);
  advanceRecovery(s, 350);
  expect(h.distribution!.routes[0].delivered).toBe(6);
  expect(h.distribution!.stores[town]?.wood).toBe(6);
  audit();
});
