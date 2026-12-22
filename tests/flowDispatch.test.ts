import { describe, expect, it } from 'vitest';
import { createIrrigatedTrial, RecoveryStore, validateSnapshot } from '../src/recovery/storage/store';
import { createLineTrial } from '../src/recovery/storage/deliveryTrial';
import { advanceRecovery, verifyConservation } from '../src/recovery/sim/engine';
import { deployTwinLines, verifyFactoryConservation } from '../src/recovery/sim/factory';
import { newHomestead } from '../src/recovery/sim/homestead';
import { flightProgress } from '../src/recovery/sim/airway';
import { autoPreview, dispatchBoard, distributionPorts, moveStock, saveRoute, saveWave, tickDistribution, toggleRoute } from '../src/recovery/sim/distribution';
import type { RoutePlan } from '../src/recovery/sim/distributionTypes';

const hub = 'depot', lake = 'post:shore', town = 'post:street', sky = 'post:cloud';
function order(to = town, sources = [hub]): RoutePlan {
  return { from: sources[0], to, batch: 12, target: 12, item: 'wood', reserve: 0, repeat: true, via: [],
    auto: { strategy: 'flow', sources, low: 2, urgent: false } };
}
function setup() {
  const s = createIrrigatedTrial(), h = s.homestead = newHomestead();
  function stage(id: string, n: number) {
    const port = distributionPorts(s).find((p) => p.id === id)!;
    expect(moveStock(s, port.at, id, 'wood', n, true).ok).toBe(true);
  }
  return { s, h, stage };
}
describe('R7 line scheduling', () => {
  it('splits real surplus, respects the shared reserve and smaller requests', () => {
    const { s, h, stage } = setup();
    stage(hub, 10);
    expect(saveRoute(s, { ...order(), reserve: 2 }).ok).toBe(true);
    expect(saveRoute(s, order(sky)).ok).toBe(true);
    expect(saveRoute(s, { ...order(lake), target: 2 }).ok).toBe(true);
    const net = h.distribution!;
    const before = JSON.stringify(s);
    expect(autoPreview(s, net.routes[0], 1)).toMatchObject({ shared: 2, winner: { amount: 3 } });
    expect(JSON.stringify(s)).toBe(before);
    advanceRecovery(s, 1);
    expect(net.routes.map((r) => r.flight?.amount)).toEqual([3, 3, 2]);
    expect(net.stores[hub].wood).toBe(2);
    expect(validateSnapshot(s).valid).toBe(true);
  });
  it('leaves a sole supplier available to a less flexible route', () => {
    const { s, h, stage } = setup();
    stage(hub, 6); stage(lake, 4);
    saveRoute(s, order(town, [hub, lake])); saveRoute(s, order(sky));
    advanceRecovery(s, 1);
    expect(h.distribution!.routes.map((r) => [r.from, r.flight?.amount])).toEqual([[lake, 4], [hub, 6]]);
  });
  it('excludes paused peers and never changes the priority or routing of older plans', () => {
    const { s, h, stage } = setup();
    stage(hub, 10);
    saveWave(s, order(), [town, sky]);
    toggleRoute(s, 2);
    advanceRecovery(s, 1);
    expect(h.distribution!.routes[0].flight?.amount).toBe(10);
    expect(h.distribution!.routes[1].flight).toBeUndefined();
  });
  it('rejects the whole wave if a later receiver conflicts or is also a supplier', () => {
    const { s, h } = setup();
    expect(saveRoute(s, order(sky)).ok).toBe(true);
    const saved = JSON.stringify(h);
    for (const targets of [[lake, sky], [town, hub], [lake, lake], [town, 'out:9:8'], []])
      expect(saveWave(s, order(), targets).ok).toBe(false);
    expect(JSON.stringify(h)).toBe(saved);
  });
  it('splits a physical bin into whole ingots and debits the matching output only', () => {
    const { s, h } = setup();
    deployTwinLines(s.factory!);
    advanceRecovery(s, 600);
    const pair = { ...order(town, ['out:9:2']), item: 'metal' as const, reserve: 18 };
    expect(saveWave(s, pair, [town, lake]).ok).toBe(true);
    tickDistribution(s);
    expect(h.distribution!.routes.map((r) => r.flight?.amount)).toEqual([6, 4]);
    expect(distributionPorts(s).filter((p) => p.kind === 'output').map((p) => p.stock.metal)).toEqual([18, 28]);
    expect(verifyFactoryConservation(s.factory!).ok).toBe(true);
    expect(validateSnapshot(s).valid).toBe(true);
  });
  it('gives waiting couriers the next free slot, without double-counting arrivals across reload', () => {
    const s = createLineTrial(), net = s.homestead!.distribution!;
    const before = JSON.stringify(s);
    const board = dispatchBoard(s);
    expect(board).toMatchObject({ queue: [5, 6], free: 0, waiting: 2, release: 50 });
    expect(JSON.stringify(s)).toBe(before);
    expect(net.routes.slice(0, 2).map((r) => r.flight?.amount)).toEqual([4, 4]);
    expect(net.routes[2].from).not.toBe(net.routes[3].from);
    const db = new RecoveryStore(null);
    const other = db.importJson(db.exportJson(s)).snapshot!;
    advanceRecovery(s, board.release);
    expect(net.routes[4].flight?.elapsed).toBe(0);
    expect(net.routes[2].delivered).toBe(6);
    advanceRecovery(s, 650);
    advanceRecovery(other, 700);
    expect(net).toEqual(other.homestead!.distribution);
    expect(net.routes.slice(2).map((r) => r.delivered)).toEqual([18, 18, 6, 6]);
    expect(verifyConservation(s).ok && verifyFactoryConservation(s.factory!).ok && validateSnapshot(s).valid).toBe(true);
  });
  it('stops additional ore on a jam and releases automatically when the jam clears', () => {
    const s = createLineTrial(), net = s.homestead!.distribution!;
    advanceRecovery(s, 200);
    const r = net.routes[0], source = s.homestead!.stops[2];
    source.cooldown = 0;
    const m = s.factory!.machines.find((m) => m.kind === 'mill' && m.gz === 2)!;
    const prev = m.status;
    m.status = 'DISCONNECTED';
    expect(autoPreview(s, r, r.id)?.reason).toContain('断线');
    expect(autoPreview(s, r, r.id)?.winner).toBeUndefined();
    m.status = prev;
    advanceRecovery(s, 200);
    expect(r.flight || r.delivered > 4).toBeTruthy();
  });
  it('uses the street access leg when reporting flight phase', () => {
    const a = { x: 110, y: 0, z: 24 }, b = { x: 4, y: 0, z: 8 };
    const f = { amount: 1, duration: 100, elapsed: 19, relay: false };
    expect(flightProgress(a,b,f).phase).toBe('起飞');
    expect(flightProgress(b,a,f).phase).toBe('巡航');
    expect(flightProgress(b,a,{ ...f, elapsed: 82 })).toEqual({ phase: '进场', ratio: .82, remaining: 18 });
  });
});

describe('R7 congestion controls', () => {
  it('rotates express and ordinary queues independently and rejects a malformed turn', () => {
    const { s, h, stage } = setup();
    stage(hub, 10);
    const at = distributionPorts(s).find((p) => p.id === hub)!.at;
    for (const item of ['seed','metal'] as const) moveStock(s, at, hub, item, 3, true);
    for (const item of ['wood','seed','metal'] as const) {
      const p = order();
      p.item = item; p.batch = 1;
      p.auto!.urgent = item !== 'metal';
      expect(saveWave(s, p, [lake, town, sky]).ok).toBe(true);
    }
    const net = h.distribution!;
    net.lastExpress = 3;
    net.lastRegular = 7;
    net.cursor = 7;
    expect(dispatchBoard(s).queue.slice(0, 4)).toEqual([4, 5, 6, 8]);
    advanceRecovery(s, 1);
    expect(net.routes.filter((r) => r.flight).map((r) => r.id)).toEqual([4, 5, 6, 8]);
    expect(net.lastRegular).toBe(8);
    expect(net.lastExpress).toBe(6);
    expect(validateSnapshot(s).valid).toBe(true);
    net.lastRegular = 222;
    expect(validateSnapshot(s).valid).toBe(false);
  });

  it('maps a full bin to its actual upstream mill and suggests whole ingots for relief', () => {
    const { s, h } = setup();
    const f = s.factory!;
    deployTwinLines(f);
    advanceRecovery(s, 600);
    const north = f.machines.find((m) => m.kind === 'outBin' && m.gz === 2)!;
    // Construct a capacity boundary for the read-only troubleshooting view.
    north.stock!.fe = f.outBinCap - (north.stock!.roadBrick ?? 0);
    const ore = { ...order('mill:3:2'), item: 'ore' as const };
    expect(saveWave(s, ore, [ore.to, 'mill:3:8']).ok).toBe(true);
    const net = h.distribution!, board = dispatchBoard(s);
    expect(board.reports.get(net.routes[0].id)).toMatchObject({ source: 'out:9:2', blocked: { item: 'metal', shortage: 2 } });
    expect(board.reports.get(net.routes[1].id)?.blocked).toBeUndefined();
    north.stock!.fe = north.stock!.fe! - 1;
    expect(dispatchBoard(s).reports.get(1)?.blocked).toBeUndefined();
  });
});
