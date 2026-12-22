import { describe, expect, it } from 'vitest';
import { createRescueTrial } from '../src/recovery/storage/deliveryTrial';
import { createIrrigatedTrial, RecoveryStore, validateSnapshot } from '../src/recovery/storage/store';
import { advanceRecovery, verifyConservation } from '../src/recovery/sim/engine';
import { verifyFactoryConservation } from '../src/recovery/sim/factory';
import { newHomestead } from '../src/recovery/sim/homestead';
import { autoPreview, dispatchBoard, distributionPorts, moveStock, removeRoute, saveRoute,
  shortageTicks, tickDistribution, toggleRoute } from '../src/recovery/sim/distribution';
import type { RoutePlan } from '../src/recovery/sim/distributionTypes';

const depot = 'depot', town = 'post:street', lake = 'post:shore';

function plan(to: string, urgent = false): RoutePlan {
  return { item:'wood', from:depot, to, batch:8, target:8, reserve:0, via:[], repeat:true,
    auto:{low:2, sources:[depot], urgent, strategy:'flow'} };
}

describe('Dispatch congestion and service guarantees', () => {
  it('prioritises a dry mill without stealing the next turn, including across save and reload', () => {
    const s = createRescueTrial();
    const start = s.header.tick, before = JSON.stringify(s);
    const board = dispatchBoard(s);
    expect(board.queue).toEqual([7,5,8,6]);
    expect([...board.loans]).toEqual([[7,5],[8,6]]);
    expect(board.releases).toEqual([50,100,115,160]);
    expect(JSON.stringify(s)).toBe(before);
    advanceRecovery(s,50);
    const net = s.homestead!.distribution!;
    expect(net.nextRegular).toBe(5);
    expect(net.routes[6].flight?.amount).toBe(4);
    const db = new RecoveryStore(null);
    const replay = db.importJson(db.exportJson(s)).snapshot!;
    for (const ticks of [50,15,45,130]) {
      advanceRecovery(s,ticks);
      advanceRecovery(replay,ticks);
      expect(replay.homestead!.distribution).toEqual(net);
      expect(validateSnapshot(s).valid).toBe(true);
      expect(verifyFactoryConservation(s.factory!).ok).toBe(true);
      expect(verifyConservation(s).ok).toBe(true);
      if (s.header.tick === start + 100) {
        expect(net.routes[4].flight?.amount).toBe(3);
        expect(net.routes[7].flight).toBeUndefined();
      }
    }
    expect(net.routes.map(r => r.delivered)).toEqual([6,6,3,3,3,3,4,4]);
  });

  it('keeps a player pause or deletion authoritative and rejects dangling or cross-class credits', () => {
    const s = createRescueTrial();
    advanceRecovery(s,50);
    const net = s.homestead!.distribution!;
    net.nextRegular = 444;
    expect(validateSnapshot(s).valid).toBe(false);
    net.nextRegular = 5; net.nextExpress = 5;
    expect(validateSnapshot(s).valid).toBe(false);
    delete net.nextExpress;
    const fork = structuredClone(s);
    expect(removeRoute(fork,5).ok).toBe(true);
    expect(fork.homestead!.distribution!.nextRegular).toBeUndefined();
    expect(validateSnapshot(fork).valid).toBe(true);
    expect(toggleRoute(s,5).ok).toBe(true);
    expect(net.nextRegular).toBeUndefined();
    expect(net.routes[4].emptySince).toBeUndefined();
    advanceRecovery(s,50);
    expect(net.routes[7].flight?.amount).toBe(4);
    // With 05 paused, 08 is already next in the rotation and did not take a loan.
    expect(net.nextRegular).toBeUndefined();
    expect(validateSnapshot(s).valid).toBe(true);
  });

  it('protects an empty regular stop after two supply cycles without giving it a second aircraft', () => {
    const s = createIrrigatedTrial(), h = s.homestead = newHomestead();
    saveRoute(s,plan(lake)); saveRoute(s,plan(town,true));
    advanceRecovery(s,shortageTicks);
    const [normal, express] = h.distribution!.routes;
    const yard = distributionPorts(s).find(p => p.id === depot)!;
    expect(moveStock(s,yard.at,depot,'wood',8,true).ok).toBe(true);
    expect(autoPreview(s,express,express.id)?.winner?.amount).toBe(8);
    const saved = normal.emptySince!;
    normal.emptySince = s.header.tick + 1;
    expect(validateSnapshot(s).valid).toBe(false);
    normal.emptySince = saved;
    advanceRecovery(s,1);
    expect([express.flight?.amount,normal.flight?.amount]).toEqual([4,4]);
    expect(normal.emptySince).toBeUndefined();
    expect(validateSnapshot(s).valid).toBe(true);
  });

  it('gives a full physical bin precedence over starved mills and ordinary top-ups', () => {
    const s = createRescueTrial(), f = s.factory!;
    const net = s.homestead!.distribution!;
    const north = f.machines.find(m => m.kind === 'outBin' && m.gz === 2)!;
    // Artificial edge of capacity for the dispatch probe only.
    north.stock!.fe = f.outBinCap - (north.stock!.roadBrick ?? 0);
    const output: RoutePlan = { ...plan(lake), from:'out:9:2', item:'metal',
      auto:{...plan(lake).auto!, sources:['out:9:2']} };
    expect(saveRoute(s,output).ok).toBe(true);
    expect(dispatchBoard(s).queue[0]).toBe(9);
    net.routes[0].flight!.elapsed = net.routes[0].flight!.duration - 1;
    tickDistribution(s);
    expect(net.routes[8].flight?.amount).toBe(8);
    expect(north.stock!.fe! + (north.stock!.roadBrick ?? 0)).toBe(f.outBinCap - 4);
  });

  it('does not move manual freight or a different priority class behind the rescue', () => {
    const s = createRescueTrial();
    const [a,b] = s.homestead!.distribution!.routes.slice(4);
    delete a.auto;
    expect(dispatchBoard(s).queue[0]).toBe(5);
    b.auto!.urgent = true;
    expect(dispatchBoard(s).queue.slice(0,2)).toEqual([6,5]);
  });
});
