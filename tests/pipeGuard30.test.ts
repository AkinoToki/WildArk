import { it, expect } from 'vitest';
import { connect } from '../src/recovery/sim/houseWiring';
import { tickRunoff, validRunoff } from '../src/recovery/sim/homeWater';
import { newHomestead } from '../src/recovery/sim/homestead';
import { preset, type StudioHouse } from '../src/recovery/sim/studio';
import { toggleFilter, mixNeeds } from '../src/recovery/sim/domestic';
import { toggleDraw } from '../src/recovery/sim/flow';
import { monitor, isolated, valve, servicePipe, fault } from '../src/recovery/sim/pipeGuard';
import { breaker } from '../src/recovery/sim/homePower';
import { floorTotal } from '../src/recovery/sim/floorWater';
function setup() {
  const h = newHomestead(),
    s: StudioHouse = {
      id: 1,
      design: { ...preset(), width: 7, depth: 5 },
      at: { x: 45, y: 0, z: 4, turn: 1 },
      items: [{ kind: 'sink', level: 0, x: 1, z: 1, turn: 0 }],
    };
  h.studios = [s];
  const p = connect(s);
  p.solar = true;
  p.hybrid = false;
  const r = s.rain!;
  r.gutter = true;
  const tick = (n = 1, rain = 0) => {
    for (let i = 0; i < n; i++) {
      tickRunoff(h, { rain, wind: 0 });
      expect(validRunoff(h, 0)).toBe(true);
    }
  };
  toggleFilter(s);
  tick(50, 1);
  toggleFilter(s);
  return { h, s, p, tick, g: monitor(s), r, b: r.bath! };
}
it('cuts the supply mechanically on the third sample even without power and pays only for powered repair steps', () => {
  const { h, s, p, tick, g, r, b } = setup();
  g.auto = true;
  toggleDraw(s, s.items[0]);
  breaker(s);
  const clean = b.clean;
  fault(s, 1);
  tick(2);
  expect(isolated(s)).toBe(false);
  const clone = structuredClone(h);
  tick();
  tickRunoff(clone, { rain: 0, wind: 0 });
  expect(clone).toEqual(h);
  expect(isolated(s)).toBe(true);
  expect(g.lost).toBe(30);
  expect(floorTotal(r)).toBe(30);
  expect(r.delivery!.flow!.runs).toEqual([]);
  expect(toggleDraw(s, s.items[0])).toContain('隔离');
  tick(20);
  expect(g.work).toBe(0);
  expect(b.clean).toBe(clean - 30);
  breaker(s);
  const used = p.used;
  tick(59);
  expect(isolated(s)).toBe(true);
  tick();
  expect(isolated(s)).toBe(false);
  expect(g.fixes).toBe(1);
  expect(p.used - used).toBe(360);
  expect(g.energy).toBe(360);
  expect(b.washed).toBe(0);
  g.lost++;
  expect(validRunoff(h, 0)).toBe(false);
});
it('keeps a manual shutoff closed through repairs and restores pressure after clearing a clog', () => {
  const { s, tick, g } = setup();
  const pressure = () => mixNeeds(s, s.items[0]).pressure;
  const before = pressure();
  fault(s, 2);
  expect(pressure()).toBe(before - 32);
  servicePipe(s);
  expect(pressure()).toBe(before);
  fault(s, 1);
  tick();
  valve(s);
  tick(10);
  expect(g.lost).toBe(10);
  expect(valve(s)).toContain('修复');
  servicePipe(s);
  expect(pressure()).toBe(0);
  valve(s);
  expect(pressure()).toBe(before);
});
it('accumulates wear from actual flow and performs preventive maintenance before failure', () => {
  const { s, tick, g } = setup();
  g.wear = 79999;
  g.auto = true;
  toggleDraw(s, s.items[0]);
  tick(61);
  expect(g).toMatchObject({ fixes: 1, wear: 0, energy: 360, lost: 0 });
  g.auto = false;
  g.wear = 99999;
  toggleDraw(s, s.items[0]);
  tick(2);
  expect(g.fault).toBe(2);
});
