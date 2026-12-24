import { remapWater } from '../src/recovery/sim/homeWater';
import { expect, it } from 'vitest';
import { createRecoveryWorld, stepRecovery, verifyConservation } from '../src/recovery/sim/engine';
import { newHomestead } from '../src/recovery/sim/homestead';
import { preset, type StudioHouse } from '../src/recovery/sim/studio';
import { connect, wire, toggleWiring, validWiring, plugged } from '../src/recovery/sim/houseWiring';
import { breaker, beginPower, finishPower, meter, poweredLayout } from '../src/recovery/sim/homePower';
function setup() {
  const state = createRecoveryWorld(),
    h = (state.homestead = newHomestead());
  const s: StudioHouse = {
    id: 1,
    at: { x: 45, y: 0, z: 4, turn: 1 },
    design: { ...preset(), width: 7, depth: 5 },
    items: [{ kind: 'stove', x: 1, z: 0, level: 0, turn: 0 }],
  };
  h.studios = [s];
  state.battery.switchOn = true;
  const p = connect(s);
  return { s, state, p };
}
it('keeps local generation, curtailment and spending balanced through day and night', () => {
  const { s, p } = setup();
  p.solar = p.wind = true;
  p.hybrid = false;
  for (let i = 0; i < 1000; i++) {
    beginPower(s, undefined, { rain: 0, wind: 1 });
    finishPower(s);
  }
  expect(p).toMatchObject({ charge: 24000, produced: 50000, curtailed: 8000, used: 18000 });
  beginPower(s, undefined, { rain: 0, wind: 0, phase: 2 });
  finishPower(s);
  expect(p.charge).toBe(23982);
  expect(validWiring(s)).toBe(true);
  p.used++;
  expect(validWiring(s)).toBe(false);
});
it('draws only the missing joules and never spends partial energy when isolated', () => {
  const { s, state, p } = setup();
  p.charge = p.produced = 7;
  p.hybrid = false;
  stepRecovery(state);
  expect(p.charge).toBe(7);
  p.hybrid = true;
  expect(stepRecovery(state).energySpentJ).toBe(11);
  expect(p.used).toBe(7);
  expect(verifyConservation(state).ok).toBe(true);
});
it('routes the stove through its socket and switch and restores the network after reload', () => {
  const { s, state } = setup();
  toggleWiring(s, 0);
  wire(s, '0:-2:0', 'panel');
  wire(s, '0:-1:0', 'switch');
  wire(s, '0:0:0', 'socket');
  expect(stepRecovery(state).energySpentJ).toBe(18);
  wire(s, '0:-1:0', 'switch');
  expect(stepRecovery(state).energySpentJ).toBe(0);
  expect(poweredLayout(s).items[0].on).toBe(false);
  const t = structuredClone(s);
  expect(validWiring(t)).toBe(true);
  wire(t, '0:-1:0', 'switch');
  expect(plugged(t, 0, t.items[0])).toBe(true);
  wire(t, '0:-2:0', 'erase');
  expect(plugged(t, 0, t.items[0])).toBe(false);
});
it('latches a trip until reset', () => {
  const { s, state, p } = setup();
  p.limit = 300;
  s.items.push({ ...s.items[0], x: -1 });
  stepRecovery(state);
  expect(p.trip).toBe(true);
  s.items.pop();
  stepRecovery(state);
  expect(meter(s)?.draw).toBe(0);
  breaker(s);
  stepRecovery(state);
  expect(meter(s)?.draw).toBe(180);
});
it('does not route across a partition or retain a cable after removing its floor', () => {
  const { s } = setup();
  s.design.floors = 2;
  s.design.dividers = [{ a: { x: 0, z: -2.5 }, b: { x: 0, z: 2.5 }, door: false, level: 0 }];
  toggleWiring(s, 0);
  wire(s, '0:-2:0', 'panel');
  wire(s, '0:-1:0', 'socket');
  expect(plugged(s, 0, { x: 0.5, z: 0 })).toBe(false);
  expect(wire(s, '0:0:0', 'wire')).toContain('不可布线');
  wire(s, '1:1:0', 'panel');
  expect(s.rain!.wiring!.tiles['1:1:0']).toBe('panel');
  const next = { ...s.design, floors: 1 as const };
  remapWater(newHomestead(), s, next);
  s.design = next;
  expect(s.rain!.wiring!.tiles['1:1:0']).toBeUndefined();
  expect(validWiring(s)).toBe(true);
  s.rain!.wiring!.tiles['0:99:99'] = 'socket';
  expect(validWiring(s)).toBe(false);
});
it('pauses the solar clock and makes no power from a calm night', () => {
  const { s, state, p } = setup();
  p.solar = p.wind = true;
  stepRecovery(state, { paused: true });
  expect(p.produced).toBe(0);
  for (const phase of [0, 1, 2] as const) {
    beginPower(s, undefined, { rain: 0, wind: 0, phase });
    expect(meter(s)?.solar).toBe([320, 90, 0][phase]);
    finishPower(s);
  }
  expect(p.produced).toBe(41);
  expect(validWiring(s)).toBe(true);
});
