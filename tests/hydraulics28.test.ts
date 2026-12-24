import { expect, it } from 'vitest';
import { preset, type StudioHouse } from '../src/recovery/sim/studio';
import { newHomestead } from '../src/recovery/sim/homestead';
import { tickRunoff, validRunoff } from '../src/recovery/sim/homeWater';
import { connect } from '../src/recovery/sim/houseWiring';
import { toggleFilter, toggleHeat, cycleMix, useFixture, mixNeeds } from '../src/recovery/sim/domestic';
import { setDelivery, delivery } from '../src/recovery/sim/hydraulics';
import { switchSupply, laySupply, channels, route } from '../src/recovery/sim/supplyPlan';
import { breaker } from '../src/recovery/sim/homePower';
function setup() {
  const h = newHomestead(),
    s: StudioHouse = {
      id: 1,
      at: { x: 45, y: 0, z: 4, turn: 1 },
      design: { ...preset(), width: 10, depth: 8, floors: 2 },
      items: [
        { kind: 'shower', x: 1, z: 0, turn: 0, level: 1 },
        { kind: 'heater', x: -1, z: 0, turn: 0, level: 0 },
      ],
    };
  h.studios = [s];
  const p = connect(s);
  p.solar = true;
  p.hybrid = false;
  const r = s.rain!;
  r.gutter = true;
  const tick = (n = 1, rain = 0) => {
    for (let i = 0; i < n; i++) tickRunoff(h, { rain, wind: 0 });
  };
  toggleFilter(s);
  tick(100, 1);
  toggleFilter(s);
  toggleHeat(s);
  tick(100);
  toggleHeat(s);
  cycleMix(s);
  switchSupply(s, 0);
  switchSupply(s, 1);
  for (const c of channels) {
    for (const [k, t] of [
      ['0:-2:0', 'stack'],
      ['0:-1:0', 'valve'],
      ['0:0:0', 'pipe'],
      ['1:0:0', 'stack'],
      ['1:1:0', 'pipe'],
      ['1:2:0', 'tap'],
    ] as const)
      laySupply(s, c, k, t);
  }
  const f = s.items[0],
    wash = () => useFixture(h, s, f);
  return { s, h, p, r, f, tick, wash };
}
it('follows the aligned riser, isolates a closed downstairs feed and charges only an energized pump', () => {
  const { s, h, p, r, f, tick, wash } = setup();
  expect(route(s, f, 'cold')).toBe(10);
  expect(mixNeeds(s, f)).toMatchObject({ pressure: 14, need: 38, ok: false });
  const b = structuredClone(r.bath);
  expect(wash()).toContain('水压不足');
  expect(r.bath).toEqual(b);
  setDelivery(s, 'boost');
  const before = p.used;
  tick();
  expect(p.used - before).toBe(8);
  expect(mixNeeds(s, f).pressure).toBe(70);
  laySupply(s, 'hot', '0:-1:0', 'valve');
  expect(wash()).toContain('热水未接通');
  expect(r.bath).toEqual(b);
  laySupply(s, 'hot', '0:-1:0', 'valve');
  expect(wash()).toContain('淋浴完成');
  expect(r.bath).toMatchObject({ grey: 400, clean: 800, boiler: { hot: 800 } });
  breaker(s);
  tick();
  expect(wash()).toContain('水压不足');
  expect(r.delivery?.pumpJ).toBe(8);
  expect(validRunoff(h, 0)).toBe(true);
  r.delivery!.pumpJ++;
  expect(validRunoff(h, 0)).toBe(false);
});
it('uses the shortest live branch, cools between draws and reduces loss under insulation', () => {
  const { s, f, wash, tick, r } = setup();
  setDelivery(s, 'boost');
  tick();
  const first = mixNeeds(s, f);
  expect(first.mixed).toBeLessThan(350);
  expect(first.mixed).toBeGreaterThan(300);
  const tap = delivery(s, f, 0);
  expect(tap.mixed).toBe(tap.inlet);
  expect(tap.inlet).toBeGreaterThan(150);
  wash();
  const warm = mixNeeds(s, f);
  expect(warm.outlet).toBeGreaterThan(first.outlet);
  tick(200);
  expect(r.delivery!.warm[1]).toBe(0);
  const cold = mixNeeds(s, f);
  expect(cold.outlet).toBeLessThan(warm.outlet);
  setDelivery(s, 'wrapped');
  expect(mixNeeds(s, f).mixed).toBeGreaterThan(cold.mixed);
  laySupply(s, 'hot', '0:0:0', 'stack');
  expect(route(s, f, 'hot')).toBe(8);
  expect(mixNeeds(s, f).pressure).toBe(70);
  switchSupply(s, 0);
  laySupply(s, 'hot', '0:0:0', 'erase');
  expect(route(s, f, 'hot')).toBe(8);
  switchSupply(s, 0);
  expect(route(s, f, 'hot')).toBe(Infinity);
});
