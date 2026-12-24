import { it, expect } from 'vitest';
import { connect } from '../src/recovery/sim/houseWiring';
import { tickRunoff, validRunoff } from '../src/recovery/sim/homeWater';
import { newHomestead } from '../src/recovery/sim/homestead';
import { preset, type StudioHouse } from '../src/recovery/sim/studio';
import { toggleFilter, mixNeeds } from '../src/recovery/sim/domestic';
import { toggleDraw, cyclePump } from '../src/recovery/sim/flow';
import { branchAction, outlets } from '../src/recovery/sim/branchService';
import { breaker } from '../src/recovery/sim/homePower';
import { laySupply, switchSupply } from '../src/recovery/sim/supplyPlan';
function setup() {
  const h = newHomestead(),
    s: StudioHouse = {
      id: 1,
      design: { ...preset(), width: 8, depth: 6, floors: 2 },
      at: { x: 45, y: 0, z: 4, turn: 1 },
      items: [
        { kind: 'sink', level: 1, x: 1, z: 0, turn: 0 },
        { kind: 'sink', level: 0, x: 1, z: 0, turn: 0 },
      ],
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
  cyclePump(s);
  return { h, s, p, tick, r, b: r.bath! };
}
it('isolates just the upstairs leak, meters the spill and keeps downstairs running', () => {
  const { s, tick, r, b } = setup(),
    key = outlets(s)[0];
  expect(key).toBe('1:2:0');
  for (const f of s.items) toggleDraw(s, f);
  branchAction(s, key, 'leak');
  tick(3);
  expect(r.guard!.lost).toBe(15);
  expect(Object.keys(r.film!).every((k) => k.startsWith('1:'))).toBe(true);
  expect(r.delivery!.flow!.runs.map((j) => j.i)).toEqual([1]);
  tick(60);
  expect(b.washed).toBe(100);
  expect(mixNeeds(s, s.items[0]).missing).toContain('冷水');
  for (let i = 0; i < 3; i++) branchAction(s, key, 'repair');
  expect(mixNeeds(s, s.items[0]).missing).toBe('');
});
it('shares a physical tap, respects manual closure and resumes powered servicing', () => {
  const { s, tick, r, p } = setup();
  switchSupply(s, 1);
  laySupply(s, 'cold', '1:1:0', 'stack');
  laySupply(s, 'cold', '1:2:0', 'tap');
  s.items.push({ ...s.items[0], x: 1.5 });
  const key = outlets(s)[0],
    pressure = () => mixNeeds(s, s.items[0]).pressure;
  const normal = pressure();
  branchAction(s, key, 'clog');
  expect(pressure()).toBeLessThan(normal);
  branchAction(s, key, 'valve');
  branchAction(s, key, 'auto');
  breaker(s);
  tick(15);
  expect(r.service!.sites[key].work).toBe(0);
  breaker(s);
  const used = p.used;
  tick(30);
  expect(p.used - used).toBe(180);
  expect(mixNeeds(s, s.items[2]).missing).toContain('冷水');
  branchAction(s, key, 'valve');
  expect(pressure()).toBe(normal);
});
