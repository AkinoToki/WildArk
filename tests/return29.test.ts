import { it, expect } from 'vitest';
import { tickRunoff, validRunoff } from '../src/recovery/sim/homeWater';
import { preset, type StudioHouse } from '../src/recovery/sim/studio';
import { newHomestead } from '../src/recovery/sim/homestead';
import { connect } from '../src/recovery/sim/houseWiring';
import { toggleFilter, toggleHeat, cycleMix, mixNeeds } from '../src/recovery/sim/domestic';
import { cycleReturn, loops } from '../src/recovery/sim/recirculation';
import { switchSupply, laySupply, pairReturn } from '../src/recovery/sim/supplyPlan';
import { breaker } from '../src/recovery/sim/homePower';
function setup() {
  const s: StudioHouse = {
    id: 1,
    at: { x: 45, y: 0, z: 4, turn: 1 },
    design: { ...preset(), width: 7, depth: 5, floors: 2 },
    items: [
      { kind: 'shower', x: 1, z: 0, turn: 0, level: 1 },
      { kind: 'heater', x: -1, z: 0, turn: 0, level: 0 },
    ],
  };
  const h = newHomestead();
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
  cycleReturn(s);
  return { h, s, p, tick, r, q: r.loop!, reading: () => mixNeeds(s, s.items[0]) };
}
it('preheats a closed circuit without consuming hot or clean water and meters pump and heat separately', () => {
  const { s, h, p, tick, r, q, reading } = setup();
  const before = structuredClone(r.bath),
    temp = reading().mixed,
    j = p.used;
  tick(30);
  expect(q.mode).toBe(0);
  expect(q.ml).toBeGreaterThan(0);
  expect(p.used - j).toBe(q.pumpJ + q.heatJ);
  expect(r.bath).toEqual(before);
  expect(reading().mixed).toBeGreaterThan(temp);
  expect(validRunoff(h, 0)).toBe(true);
  q.ml += 10;
  expect(validRunoff(h, 0)).toBe(false);
});
it('requires a live return and stops on power loss, resumes under the thermostat', () => {
  const { s, tick, q } = setup();
  switchSupply(s, 1);
  laySupply(s, 'hot', '1:0:0', 'stack');
  laySupply(s, 'hot', '1:1:0', 'valve');
  laySupply(s, 'hot', '1:2:0', 'tap');
  cycleReturn(s);
  tick(10);
  expect(q.ml).toBe(0);
  pairReturn(s);
  expect(loops(s)[1]).toBe(16);
  laySupply(s, 'loop', '1:1:0', 'valve');
  pairReturn(s);
  tick();
  expect(q.ml).toBe(0);
  laySupply(s, 'loop', '1:1:0', 'valve');
  breaker(s);
  tick(10);
  expect(q.ml).toBe(0);
  breaker(s);
  tick(30);
  const amount = q.ml;
  expect(amount).toBeGreaterThan(0);
  tick(30);
  expect(q.ml).toBe(amount);
  tick(140);
  expect(q.ml).toBeGreaterThan(amount);
});
