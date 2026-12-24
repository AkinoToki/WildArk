import { it, expect } from 'vitest';
import { cyclePump, toggleDraw } from '../src/recovery/sim/flow';
import { connect } from '../src/recovery/sim/houseWiring';
import { tickRunoff, validRunoff } from '../src/recovery/sim/homeWater';
import { preset, type StudioHouse } from '../src/recovery/sim/studio';
import { toggleFilter, toggleHeat, cycleMix, mixNeeds } from '../src/recovery/sim/domestic';
import { newHomestead } from '../src/recovery/sim/homestead';
import { channels, laySupply, switchSupply } from '../src/recovery/sim/supplyPlan';
import { breaker } from '../src/recovery/sim/homePower';
function setup() {
  const s: StudioHouse = {
    id: 1,
    at: { x: 45, y: 0, z: 4, turn: 1 },
    design: { ...preset(), width: 10, depth: 8, floors: 2 },
    items: [
      { kind: 'shower', x: 1, z: 0, turn: 0, level: 1 },
      { kind: 'sink', x: 0, z: 0, turn: 0, level: 0 },
      { kind: 'heater', x: -2, z: 0, turn: 0, level: 0 },
      { kind: 'wc', x: 0, z: 1, turn: 0, level: 0 },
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
    for (let i = 0; i < n; i++) {
      tickRunoff(h, { rain, wind: 0 });
      expect(validRunoff(h, 0)).toBe(true);
    }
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
    for (const [k, v] of [
      ['0:-2:0', 'stack'],
      ['0:-1:0', 'valve'],
      ['0:0:0', 'tap'],
      ['1:0:0', 'stack'],
      ['1:1:0', 'pipe'],
      ['1:2:0', 'tap'],
      ['0:0:1', 'tap'],
    ] as const)
      laySupply(s, c, k, v);
  }
  cyclePump(s);
  const v = r.delivery!.flow!,
    b = r.bath!;
  return { s, h, p, tick, v, b, start: (i: number) => toggleDraw(s, s.items[i]) };
}
it('ramps head across storeys, shares a 48 mL/s header and settles after the last outlet', () => {
  const { s, p, tick, v, b, start } = setup();
  const initial = p.used;
  start(0);
  tick(8);
  const solo = mixNeeds(s, s.items[0]);
  expect(v.speed).toBe(5);
  expect(v.runs[0].rate).toBe(40);
  start(1);
  tick();
  expect(mixNeeds(s, s.items[0]).pressure).toBeLessThan(solo.pressure);
  tick(4);
  expect(v.speed).toBe(6);
  expect(v.runs.map((j) => j.rate)).toEqual([32, 16]);
  tick(63);
  expect(v.runs).toHaveLength(1);
  expect(v.runs[0].rate).toBe(40);
  tick(90);
  expect(v.runs).toHaveLength(0);
  expect(v.speed).toBe(0);
  expect(b).toMatchObject({ clean: 750, grey: 500, boiler: { hot: 750 } });
  expect(p.used - initial).toBe(v.driveJ);
});
it('accounts only delivered pulses on a partial stop and never repeats a pulse after a mid-draw resume', () => {
  const { s, h, tick, v, b, start } = setup();
  start(0);
  tick(13);
  expect(b.washed).toBeGreaterThan(0);
  const copy = structuredClone(h);
  for (let i = 0; i < 8; i++) tickRunoff(copy, { rain: 0, wind: 0 });
  tick(8);
  expect(copy).toEqual(h);
  const washed = b.washed;
  start(0);
  tick(100);
  expect(b.washed).toBe(washed);
  start(1);
  laySupply(s, 'grey', '0:-1:0', 'valve');
  tick();
  expect(v.runs).toHaveLength(0);
  expect(b.washed).toBe(washed);
});
it('stops when pressure cannot recover, rejects invalid saved jobs and isolates a blocked return', () => {
  const { s, h, tick, v, b, start } = setup();
  start(0);
  v.runs[0].left = 999;
  expect(validRunoff(h, 0)).toBe(false);
  v.runs[0].left = 400;
  breaker(s);
  tick(60);
  expect(v.runs).toHaveLength(0);
  expect(b.washed).toBe(0);
  breaker(s);
  start(0);
  tick(130);
  start(3);
  tick(11);
  start(3);
  expect(b.flushed).toBe(40);
  expect(b.grey).toBe(360);
});
it('feeds an upstairs water heater without an open tap and stops once full', () => {
  const { s, tick, v, b, start } = setup();
  start(0);
  tick(130);
  Object.assign(s.items[2], { x: 1, level: 1 });
  expect(v.speed).toBe(0);
  const before = b.boiler!.hot;
  toggleHeat(s);
  tick(8);
  expect(v.speed).toBeGreaterThan(0);
  expect(b.boiler!.hot).toBeGreaterThan(before);
  tick(50);
  expect(b.boiler!.hot).toBe(1000);
  expect(v.speed).toBe(0);
});
it('caps six equal outlets, rejects a seventh and cannot overdraw the last shared tank pulses', () => {
  const { s, v, b, tick, start } = setup();
  switchSupply(s, 0);
  s.items = Array.from({ length: 7 }, (_, i) => ({
    ...s.items[1],
    x: (i % 4) * 2 - 3,
    z: i < 4 ? -2 : 2,
  }));
  for (let batch = 0; batch < 4; batch++) {
    for (let i = 0; i < 6; i++) expect(start(i)).toContain('开始');
    expect(start(6)).toContain('上限');
    tick(10);
    expect(v.runs.map((j) => j.rate)).toEqual([8, 8, 8, 8, 8, 8]);
    tick(120);
    expect(v.runs).toHaveLength(0);
    expect(b.grey).toBe(Math.min(2000, (batch + 1) * 600));
  }
  expect(b).toMatchObject({ clean: 0, grey: 2000, washed: 2000, boiler: { hot: 0, drawn: 1000 } });
});
