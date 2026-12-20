import { describe, expect, it } from 'vitest';
import { editKit, kitError } from '../src/recovery/sim/architecture';
import { advanceRecovery, createRecoveryWorld } from '../src/recovery/sim/engine';
import {
  collectFreight,
  dispatchFreight,
  freightCollectionError,
  freightContracts,
  freightError,
  freightLimit,
  freightPorts,
  freightPosition,
  freightQuote,
  freightSlotLimit,
  freightTrips,
  freightUsesCamp,
  nearbyFreightPort,
  stopFreight,
  tickFreight,
  validateFreight,
} from '../src/recovery/sim/freight';
import { deployStarterLine } from '../src/recovery/sim/factory';
import { deliverOre } from '../src/recovery/sim/fieldTrade';
import { toggleGear } from '../src/recovery/sim/gear';
import {
  newHomestead,
  pack,
  place,
  stations,
  tend,
  tickHomestead,
  useStation,
  validateHomestead,
  type HomesteadState,
} from '../src/recovery/sim/homestead';
import type { RecoverySnapshot } from '../src/recovery/sim/types';
import { createIrrigatedTrial, validateSnapshot } from '../src/recovery/storage/store';

const depot = { x: 53.48, y: 0, z: 1.32 };
const camp = { x: 65, y: 0, z: 28, turn: 0 };
const builder = { ...camp, x: 61 };
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));

function valid(h: HomesteadState) {
  return validateHomestead({ homestead: h, ledger: {} } as RecoverySnapshot);
}
function fly(h: HomesteadState, ticks: number) {
  for (let i = 0; i < ticks; i++) tickFreight(h);
  expect(valid(clone(h))).toBe(true);
}
function send(h: HomesteadState, contract: string, repeat = false) {
  const result = dispatchFreight(h, depot, 'depot', contract, repeat);
  expect(result.ok).toBe(true);
  return result.id!;
}

describe('Inter-region freight', () => {
  it('offers all three unvisited destinations, pays on departure and changes cargo at the far pad', () => {
    const h = newHomestead();
    const stops = clone(h.stops);
    expect(nearbyFreightPort(h, depot)?.id).toBe('depot');
    expect(new Set(freightContracts.map((c) => c.station))).toEqual(new Set([0, 1, 2]));
    for (const c of ['timber', 'brick', 'ore']) expect(freightError(h, depot, 'depot', c)).toBe('');
    expect(h.freight).toBeUndefined();
    const id = send(h, 'timber');
    const [trip] = freightTrips(h);
    expect(trip).toMatchObject({
      id,
      elapsed: 0,
      progress: 0,
      cargo: { seed: 1 },
      pending: {},
      bonus: false,
    });
    expect(h.cargo).toMatchObject({ seed: 5, wood: 10 });
    fly(h, trip.duration / 2 - 1);
    expect(freightTrips(h)[0].returning).toBe(false);
    fly(h, 1);
    expect(freightTrips(h)[0]).toMatchObject({
      progress: 0.5,
      returning: true,
      cargo: { wood: 3 },
      pending: {},
      position: { x: -9, z: 5 },
    });
    fly(h, trip.duration / 2 - 1);
    expect(collectFreight(h, depot, id).ok).toBe(false);
    fly(h, 1);
    expect(freightTrips(h)[0]).toMatchObject({
      complete: true,
      progress: 1,
      cargo: {},
      pending: { wood: 3 },
    });
    expect(h.cargo.wood).toBe(10);
    expect(h.stops).toEqual(stops);
    expect(collectFreight(h, stations[0], id).ok).toBe(false);
    expect(collectFreight(h, depot, id).ok).toBe(true);
    expect(collectFreight(h, depot, id).ok).toBe(false);
    expect(h.cargo.wood).toBe(13);
    expect(freightTrips(h)).toEqual([]);
    expect(valid(h)).toBe(true);
  });

  it('uses only world ticks, keeps paused time frozen and resumes at the same tick after a reload', () => {
    const state = createRecoveryWorld();
    state.homestead = newHomestead();
    send(state.homestead, 'ore', true);
    advanceRecovery(state, 137);
    expect(freightTrips(state.homestead)[0].elapsed).toBe(137);
    const save = clone(state);
    expect(validateSnapshot(save).valid).toBe(true);
    advanceRecovery(state, 93, { paused: true });
    expect(state).toEqual(save);
    advanceRecovery(state, 770);
    advanceRecovery(save, 770);
    expect(state).toEqual(save);
    expect(validateSnapshot(state).valid).toBe(true);
    expect(freightTrips(state.homestead)[0].deliveries).toBe(2);
  });

  it('rejects remote, underground, same-port, unknown or unaffordable dispatches without side effects', () => {
    const h = newHomestead();
    const before = clone(h);
    expect(dispatchFreight(h, depot, 'post:cloud', 'timber').ok).toBe(false);
    expect(dispatchFreight(h, { ...depot, y: -4 }, 'depot', 'ore').ok).toBe(false);
    expect(dispatchFreight(h, stations[1], 'post:street', 'brick').ok).toBe(false);
    expect(dispatchFreight(h, depot, 'depot', 'metal').ok).toBe(false);
    expect(dispatchFreight(h, depot, 'depot', '__proto__').ok).toBe(false);
    expect(dispatchFreight(h, depot, 'camp:5', 'timber').ok).toBe(false);
    expect(h).toEqual(before);
    const result = dispatchFreight(h, stations[2], 'post:cloud', 'brick');
    expect(result.ok).toBe(true);
    fly(h, freightTrips(h)[0].duration);
    expect(freightCollectionError(h, depot, result.id!)).toContain(stations[2].name);
    expect(collectFreight(h, stations[2], result.id!).ok).toBe(true);
    expect(h.cargo.brick).toBe(4);
    expect(h.stops).toEqual(before.stops);
    expect(valid(h)).toBe(true);
  });

  it('lets a harvest pay for metal, preserving the crop and shipment ledgers together', () => {
    const h = newHomestead();
    expect(place(h, 'plot', camp, builder)).toBe('');
    for (let i = 0; i < 240; i++) tickHomestead(h, true);
    expect(tend(h, h.pieces[0], camp)).toContain('谷物');
    const id = send(h, 'metal');
    fly(h, freightTrips(h)[0].duration);
    expect(collectFreight(h, depot, id).ok).toBe(true);
    expect(h.cargo).toMatchObject({ metal: 5, grain: 1 });
    expect(valid(h)).toBe(true);
  });

  it('refills a working factory branch with collected ore exactly once', () => {
    const state = createIrrigatedTrial();
    const h = (state.homestead = newHomestead());
    const f = state.factory!;
    deployStarterLine(f, true);
    f.seamMode = 'branch';
    const id = send(h, 'ore');
    advanceRecovery(state, freightTrips(h)[0].duration);
    const remaining = f.branchIronRemaining;
    expect(h.cargo.ore).toBe(0);
    expect(collectFreight(h, depot, id).ok).toBe(true);
    expect(h.cargo.ore).toBe(4);
    deliverOre(state, depot);
    deliverOre(state, depot);
    expect(h.cargo.ore).toBe(0);
    expect(h.ledger.sentOre).toBe(4);
    expect(f.stats.replenishedOre).toBe(4);
    expect(f.branchIronRemaining).toBe(remaining + 4);
    expect(validateSnapshot(state).valid).toBe(true);
    state.homestead.cargo.ore++;
    expect(validateSnapshot(state).valid).toBe(false);
  });

  it('shares two drones, bounds returned cargo slots, and frees a slot only on pickup', () => {
    const h = newHomestead();
    expect(freightLimit).toBe(2);
    expect(freightSlotLimit).toBe(8);
    for (let i = 0; i < freightSlotLimit; i += 2) {
      send(h, 'brick');
      send(h, 'brick');
      const before = clone(h);
      expect(dispatchFreight(h, depot, 'depot', 'brick').ok).toBe(false);
      expect(h).toEqual(before);
      fly(h, freightTrips(h)[0].duration);
    }
    expect(freightTrips(h).every((t) => t.complete)).toBe(true);
    expect(dispatchFreight(h, depot, 'depot', 'brick').ok).toBe(false);
    const first = freightTrips(h)[0].id;
    expect(collectFreight(h, depot, first).ok).toBe(true);
    expect(send(h, 'brick')).toBeGreaterThan(freightSlotLimit);
    expect(collectFreight(h, depot, first).ok).toBe(false);
    expect(valid(h)).toBe(true);
  });

  it('reserves the last payment once when concurrent repeats finish on the same tick', () => {
    const h = newHomestead();
    const a = send(h, 'ore', true);
    const b = send(h, 'ore', true);
    const duration = freightTrips(h)[0].duration;
    fly(h, duration * 2);
    expect(h.cargo.wood).toBe(0);
    expect(freightTrips(h).filter((t) => !t.complete)).toHaveLength(1);
    fly(h, duration * 2);
    expect(freightTrips(h).map((t) => t.deliveries)).toEqual([3, 2]);
    expect(freightTrips(h).every((t) => t.complete && !t.repeat)).toBe(true);
    expect(collectFreight(h, depot, a).ok).toBe(true);
    expect(collectFreight(h, depot, b).ok).toBe(true);
    expect(h.cargo.ore).toBe(20);
    expect(valid(h)).toBe(true);
  });

  it('supports in-flight pickup of prior loads and lets a stopped repeat finish without another charge', () => {
    const h = newHomestead();
    const id = send(h, 'timber', true);
    const duration = freightTrips(h)[0].duration;
    fly(h, duration + 35);
    expect(h.cargo.seed).toBe(4);
    expect(collectFreight(h, depot, id).ok).toBe(true);
    expect(collectFreight(h, depot, id).ok).toBe(false);
    expect(freightTrips(h)[0]).toMatchObject({ repeat: true, elapsed: 35, deliveries: 0 });
    expect(stopFreight(h, id).ok).toBe(true);
    expect(stopFreight(h, id).ok).toBe(false);
    fly(h, duration * 2);
    expect(h.cargo).toMatchObject({ seed: 4, wood: 13 });
    expect(collectFreight(h, depot, id).ok).toBe(true);
    expect(h.cargo).toMatchObject({ seed: 4, wood: 16 });
    expect(valid(h)).toBe(true);
  });

  it('snapshots relay speed and destination bonus at each paid departure, even if gear changes', () => {
    const h = newHomestead();
    const id = send(h, 'timber', true);
    const base = freightTrips(h)[0].duration;
    useStation(h, 0, stations[0]);
    useStation(h, 0, stations[0]);
    useStation(h, 1, stations[1]);
    toggleGear(h, 'relay');
    const before = h.cargo.wood;
    const stops = clone(h.stops);
    expect(freightTrips(h)[0]).toMatchObject({ duration: base, relay: false, reward: { wood: 3 } });
    fly(h, base);
    const second = freightTrips(h)[0];
    expect(second).toMatchObject({
      elapsed: 0,
      duration: (base * 4) / 5,
      relay: true,
      bonus: true,
      pending: { wood: 3 },
      reward: { wood: 4 },
    });
    toggleGear(h, 'relay');
    expect(freightQuote(h, 'depot', 'timber')?.duration).toBe(base);
    expect(freightTrips(h)[0].duration).toBe(second.duration);
    stopFreight(h, id);
    fly(h, second.duration);
    expect(h.stops).toEqual(stops);
    expect(freightTrips(h)[0].pending).toEqual({ wood: 7 });
    expect(collectFreight(h, depot, id).ok).toBe(true);
    expect(h.cargo.wood).toBe(before + 7);
    expect(valid(h)).toBe(true);
  });
});

describe('Flight geography and import integrity', () => {
  it('locks a cabin until the final pickup and rejects altered port positions', () => {
    const h = newHomestead();
    expect(place(h, 'shelter', camp, builder)).toBe('');
    expect(nearbyFreightPort(h, camp)?.id).toBe('camp:1');
    const id = dispatchFreight(h, camp, 'camp:1', 'brick').id!;
    expect(freightUsesCamp(h, 1)).toBe(true);
    expect(pack(h, 1, builder)).toBe(false);
    const moved = clone(h);
    moved.pieces[0].at!.x += 1;
    expect(valid(moved)).toBe(false);
    fly(h, freightTrips(h)[0].duration);
    expect(pack(h, 1, builder)).toBe(false);
    expect(collectFreight(h, depot, id).ok).toBe(false);
    expect(collectFreight(h, camp, id).ok).toBe(true);
    expect(pack(h, 1, builder)).toBe(true);
    expect(valid(h)).toBe(true);
  });

  it('makes a modular house a real origin only once its roof and entrance are usable', () => {
    const h = newHomestead();
    expect(editKit(h, { kind: 'base', at: camp }, builder)).toBe('');
    expect(editKit(h, { kind: 'door', at: camp }, builder)).toBe('');
    expect(editKit(h, { kind: 'wall', at: { ...camp, turn: 2 } }, builder)).toBe('');
    expect(dispatchFreight(h, camp, 'camp:101', 'ore').ok).toBe(false);
    expect(editKit(h, { kind: 'roof', at: camp }, builder)).toBe('');
    const id = dispatchFreight(h, camp, 'camp:101', 'ore').id!;
    expect(freightUsesCamp(h, 101)).toBe(true);
    const remove = { kind: 'roof' as const, at: camp, remove: true };
    expect(kitError(h, remove, builder)).toContain('货运');
    fly(h, freightTrips(h)[0].duration);
    expect(editKit(h, remove, builder)).toContain('货运');
    expect(collectFreight(h, camp, id).ok).toBe(true);
    expect(editKit(h, remove, builder)).toBe('');
    expect(freightUsesCamp(h, 101)).toBe(false);
    expect(valid(h)).toBe(true);
  });

  it('uses one reversible position for the map and world, approaching the street under the viaduct', () => {
    const ports = freightPorts(newHomestead());
    for (const a of ports) {
      for (const b of ports) {
        if (a.id === b.id) continue;
        expect(freightPosition(a, b, 0)).toEqual({ ...a.at, y: a.at.y + 5.6 });
        expect(freightPosition(a, b, 0.5)).toEqual({ ...b.at, y: b.at.y + 5.6 });
        for (let i = 0; i <= 50; i++) {
          const out = freightPosition(a, b, i / 100);
          const back = freightPosition(a, b, 1 - i / 100);
          expect(out.x).toBeCloseTo(back.x, 8);
          expect(out.z).toBeCloseTo(back.z, 8);
          expect(out.y).toBeCloseTo(back.y, 8);
        }
      }
    }
    const street = ports.find((p) => p.id === 'post:street')!;
    const approach = freightPosition(ports[0], street, 0.48);
    expect(approach.x).toBeCloseTo(107);
    expect(approach.y).toBeCloseTo(5.6);
    expect(approach.z).toBeCloseTo(24);
  });

  it('rejects altered timing, cargo, bonuses, forged receipts and silent cancellations', () => {
    const h = newHomestead();
    const expected = clone(h.cargo);
    expect(validateFreight(h, expected)).toBe(true);
    send(h, 'brick', true);
    send(h, 'timber');
    fly(h, 225);
    expect(validateFreight(h, expected)).toBe(true);
    expect(expected).toEqual(h.cargo);
    const mutations: ((s: HomesteadState) => void)[] = [
      (s) => {
        s.freight!.orders.pop();
      },
      (s) => {
        s.freight!.orders[1].id = s.freight!.orders[0].id;
      },
      (s) => {
        s.freight!.orders[0].elapsed = -1;
      },
      (s) => {
        s.freight!.orders[0].elapsed = 0.5;
      },
      (s) => {
        s.freight!.orders[0].duration--;
      },
      (s) => {
        s.freight!.orders[0].originId = 'post:cloud';
      },
      (s) => {
        s.freight!.orders[0].contractId = '__proto__';
      },
      (s) => {
        s.freight!.orders[0].at.x += 1;
      },
      (s) => {
        s.freight!.orders[0].relay = true;
      },
      (s) => {
        s.freight!.orders[0].bonus = true;
      },
      (s) => {
        s.freight!.orders[0].deliveries++;
      },
      (s) => {
        s.freight!.orders[1].repeat = true;
      },
      (s) => {
        s.freight!.ledger.brick.collected++;
      },
      (s) => {
        s.freight!.ledger.brick.sent++;
      },
      (s) => {
        s.freight!.ledger.timber.bonusReturned++;
      },
      (s) => {
        s.freight!.ledger.missing = s.freight!.ledger.timber;
      },
      (s) => {
        s.cargo.brick++;
      },
      (s) => {
        Object.assign(s.freight!.orders[0], { reward: { ore: 1000 } });
      },
    ];
    for (const mutate of mutations) {
      const bad = clone(h);
      mutate(bad);
      expect(valid(bad), mutate.toString()).toBe(false);
    }
  });
});
