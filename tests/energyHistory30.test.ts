import { it, expect } from 'vitest';
import { connect } from '../src/recovery/sim/houseWiring';
import { tickRunoff, validRunoff } from '../src/recovery/sim/homeWater';
import { newHomestead } from '../src/recovery/sim/homestead';
import { preset, type StudioHouse } from '../src/recovery/sim/studio';
import { setDelivery } from '../src/recovery/sim/hydraulics';
import { summary } from '../src/recovery/sim/energyHistory';
import { cycleDispatch } from '../src/recovery/sim/homePower';
function setup() {
  const h = newHomestead(),
    s: StudioHouse = {
      id: 1,
      design: { ...preset(), width: 8, depth: 6 },
      at: { x: 45, y: 0, z: 4, turn: 1 },
      items: [],
    };
  h.studios = [s];
  const p = connect(s);
  p.solar = true;
  p.hybrid = false;
  setDelivery(s, 'boost');
  const tick = (n: number) => {
    for (let i = 0; i < n; i++) tickRunoff(h, { rain: 0, wind: 0 });
  };
  return { h, s, p, tick, r: s.rain! };
}
it('retains the last twelve buckets with paid load and peak, rejects altered totals', () => {
  const { s, h, p, r, tick } = setup();
  tick(650);
  const a = summary(r.history!);
  expect(a.ticks).toBe(600);
  expect(a.used).toBe(4800);
  expect(a.peak).toBe(80);
  expect(a.lines[7]).toBe(4800);
  expect(a.sun).toBe(600 * 32);
  expect(p.used).toBe(5200);
  expect(validRunoff(h, 0)).toBe(true);
  r.history![0].lines[3] = 3;
  expect(validRunoff(h, 0)).toBe(false);
});
it('excludes deferred and unpaid demand from consumption', () => {
  const { s, h, p, r, tick } = setup();
  p.solar = false;
  cycleDispatch(s, 'mode');
  tick(10);
  expect(summary(r.history!).used).toBe(0);
  expect(validRunoff(h, 0)).toBe(true);
});
