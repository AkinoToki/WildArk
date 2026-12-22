import { it, expect } from 'vitest';
import { createIrrigatedTrial, RecoveryStore, validateSnapshot } from '../src/recovery/storage/store';
import { advanceRecovery, verifyConservation } from '../src/recovery/sim/engine';
import { newHomestead, place, stations, useStation } from '../src/recovery/sim/homestead';
import { distributionPorts, moveStock, previewLoad, routeDiagnosis, routeStatus, saveRoute, toggleRoute } from '../src/recovery/sim/distribution';
import type { RoutePlan } from '../src/recovery/sim/distributionTypes';
import { deployTwinLines } from '../src/recovery/sim/factory';
import { recentArrivals, recentProduction } from '../src/recovery/sim/networkMetrics';

const a = { x: 60, y: 0, z: 27, turn: 0 }, b = { ...a, x: 66 };
const line = (from: string, to: string, target = 6): RoutePlan =>
  ({ from, to, item: 'wood', reserve: 0, batch: 6, target, via: [], repeat: true });
const ab = line('store:1', 'store:2'), ba = line('store:2', 'store:1');

function pair(n = 6) {
  const s = createIrrigatedTrial(), h = s.homestead = newHomestead();
  expect(place(h, 'warehouse', a, b)).toBe('');
  expect(place(h, 'warehouse', b, a)).toBe('');
  expect(moveStock(s, a, ab.from, 'wood', n, true).ok).toBe(true);
  expect(saveRoute(s, ab).ok).toBe(true);
  return { s, net: h.distribution! };
}

it('keeps material available throughout two minutes of opposing repeat deliveries, then rebalances a pickup', () => {
  const { s, net } = pair();
  expect(saveRoute(s, ba).ok).toBe(true);
  for (let i = 0; i < 1200; ++i) {
    advanceRecovery(s, 1);
    if (!net.stores[ab.from]?.wood && !net.stores[ab.to]?.wood) throw Error('All cargo in transit');
  }
  expect(net.routes.map((r) => r.delivered)).toEqual([3, 0]);
  expect(net.routes.every((r) => routeStatus(s, r).includes('回流保护'))).toBe(true);
  expect(moveStock(s, b, ab.to, 'wood', 2, false).ok).toBe(true);
  advanceRecovery(s, 120);
  expect(Object.values(net.stores).map((store) => store.wood)).toEqual([2, 2]);
  expect(validateSnapshot(s).valid && verifyConservation(s).ok).toBe(true);
});

it('respects asymmetric targets and protects in-flight goods across a normal JSON import', () => {
  const { s, net } = pair();
  saveRoute(s, { ...ba, target: 3 });
  advanceRecovery(s, 1);
  expect(net.routes[0].flight?.amount).toBe(4);
  const db = new RecoveryStore(null);
  const loaded = db.importJson(db.exportJson(s)).snapshot!;
  advanceRecovery(loaded, 300);
  const after = loaded.homestead!.distribution!;
  expect(after.stores[ab.from].wood).toBe(2);
  expect(after.stores[ab.to].wood).toBe(4);
  expect(after.routes[1].delivered).toBe(0);
  expect(validateSnapshot(loaded).valid).toBe(true);
});

it('balances integer leftovers around a three-stop loop without holding up a normal relay', () => {
  const { s, net } = pair(5);
  saveRoute(s, line(ab.to, 'depot'));
  advanceRecovery(s, 400);
  expect(net.stores.depot.wood).toBe(5);
  saveRoute(s, line('depot', ab.from));
  advanceRecovery(s, 600);
  expect([net.stores.depot.wood, net.stores[ab.from].wood, net.stores[ab.to].wood]).toEqual([2, 2, 1]);
  const prior = JSON.stringify(net);
  advanceRecovery(s, 600);
  expect(JSON.stringify(net)).toBe(prior);
  expect(validateSnapshot(s).valid).toBe(true);
});

it('exempts one-shot, different cargo, paused and replaced routes, and honors higher manual reserves', () => {
  const { s, net } = pair();
  const ports = distributionPorts(s);
  const find = (id: string) => ports.find((p) => p.id === id)!;
  const load = (p: RoutePlan, id?: number) => previewLoad(s, p, find(p.from), find(p.to), id);
  saveRoute(s, { ...ba, item: 'seed' });
  expect(load(ab, 1).amount).toBe(6);
  saveRoute(s, ba, 2);
  expect(load({ ...ab, reserve: 5 }, 1).amount).toBe(1);
  expect(load({ ...ab, repeat: false }, 1).amount).toBe(6);
  expect(load(line(ab.from, 'depot'), 1).balance).toBeUndefined();
  toggleRoute(s, 2);
  expect(load(ab, 1).amount).toBe(6);
  advanceRecovery(s, 1);
  expect(net.routes[0].flight?.amount).toBe(6);
});

it('identifies the exact co-product and frees a stopped mine by shipping its wood', () => {
  const s = createIrrigatedTrial(), h = s.homestead = newHomestead();
  useStation(h, 2, stations[2]);
  useStation(h, 2, stations[2]);
  const base = line('post:cloud', 'depot', 8);
  expect(saveRoute(s, { ...base, item: 'ore', batch: 8 }).ok).toBe(true);
  const net = h.distribution!, r = net.routes[0];
  const at = distributionPorts(s).find((p) => p.id === 'depot')!.at;
  for (let i = 0; i < 65; i++) {
    advanceRecovery(s, 300);
    const q = net.stores.depot?.ore ?? 0;
    if (q) moveStock(s, at, 'depot', 'ore', q, false);
  }
  expect(r.delivered).toBe(480);
  expect(routeDiagnosis(s, r).blocked).toMatchObject({ item: 'wood', shortage: 2, reserved: 120 });
  expect(saveRoute(s, { ...base, target: 120 }).ok).toBe(true);
  advanceRecovery(s, 600);
  expect(r.delivered).toBeGreaterThan(480);
  expect(routeDiagnosis(s, r).blocked).toBeUndefined();
  expect(validateSnapshot(s).valid && verifyConservation(s).ok).toBe(true);
});

it('counts landed shipments only and expires observations after 60 simulation seconds', () => {
  const { s, net } = pair();
  advanceRecovery(s, 1);
  expect(recentArrivals(net.routes[0], s.header.tick)).toBe(0);
  advanceRecovery(s, 120);
  saveRoute(s, { ...ab, batch: 4 }, 1);
  expect(recentArrivals(net.routes[0], s.header.tick)).toBe(6);
  advanceRecovery(s, 600);
  expect(recentArrivals(net.routes[0], s.header.tick)).toBe(0);
  expect(net.routes[0].delivered).toBe(6);
});

it('measures actual input, consumption and output stock over a bounded rolling window outside the save', () => {
  const s = createIrrigatedTrial(), f = s.factory!;
  deployTwinLines(f);
  advanceRecovery(s, 120);
  expect(recentProduction(f)?.seconds).toBe(12);
  const prior = { ...f.stats };
  advanceRecovery(s, 600);
  const ore = f.stats.extractedOre - prior.extractedOre;
  const used = (f.stats.crushedSand - prior.crushedSand) / 2;
  expect(ore).toBeGreaterThan(0);
  expect(recentProduction(f)).toMatchObject({ seconds: 60, ore, used, net: ore - used,
    ingots: f.stats.smeltedIngots - prior.smeltedIngots - f.stats.collectedIngots + prior.collectedIngots });
  expect(recentProduction(structuredClone(f))).toBeUndefined();
  expect(validateSnapshot(s).valid).toBe(true);
});
