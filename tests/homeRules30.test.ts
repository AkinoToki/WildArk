import { it, expect } from 'vitest';
import { connect } from '../src/recovery/sim/houseWiring';
import { tickRunoff, validRunoff } from '../src/recovery/sim/homeWater';
import { newHomestead } from '../src/recovery/sim/homestead';
import { preset, type StudioHouse } from '../src/recovery/sim/studio';
import { editRule, signal, validRules } from '../src/recovery/sim/homeRules';
import { meter } from '../src/recovery/sim/homePower';
import { fault } from '../src/recovery/sim/pipeGuard';
import { floorTotal } from '../src/recovery/sim/floorWater';
function setup() {
  const h = newHomestead(),
    s: StudioHouse = {
      id: 1,
      design: { ...preset(), width: 8, depth: 6 },
      at: { x: 45, y: 0, z: 4, turn: 1 },
      items: [
        { kind: 'heater', level: 0, x: -1, z: 1, turn: 0 },
        { kind: 'sink', level: 0, x: 1, z: 1, turn: 0 },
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
  const enable = (i: number) => editRule(s, i, 'enabled');
  tick(70, 1);
  return { h, s, p, tick, r, enable };
}
it('runs low-level filtration and heating with hysteresis, then returns ownership to manual settings', () => {
  const { s, r, tick, enable } = setup();
  enable(1);
  tick(44);
  const b = r.bath!;
  expect(b.clean).toBe(1100);
  tick(1);
  expect(signal(s, 'filter')).toBe(false);
  enable(2);
  tick(31);
  expect(signal(s, 'filter')).toBe(true);
  tick(31);
  expect(b.boiler!.hot).toBe(600);
  expect(signal(s, 'heat')).toBe(false);
  expect(signal(s, 'filter')).toBe(false);
  expect(b.clean).toBe(1000);
  expect(r.rules!.slots[1].starts).toBe(2);
  enable(1);
  expect(signal(s, 'filter')).toBeUndefined();
  expect(b.purify).toBe(false);
});
it('samples a real pipe leak on the next tick and powers drainage independently of the cutoff', () => {
  const { s, r, tick, enable, h } = setup();
  enable(0);
  enable(1);
  tick(46);
  fault(s, 1);
  tick();
  expect(floorTotal(r)).toBe(10);
  tick();
  expect(signal(s, 'drain')).toBe(true);
  expect(meter(s)!.draw).toBe(120);
  tick(3);
  expect(floorTotal(r)).toBe(0);
  expect(signal(s, 'drain')).toBe(false);
  expect(r.rules!.slots[0].starts).toBe(1);
  expect(r.guard?.lost).toBe(30);
  expect(validRunoff(h, 0)).toBe(true);
});
it('prevents conflicting ownership and keeps ventilation active until the release threshold', () => {
  const { s, r, tick, enable } = setup();
  enable(1);
  editRule(s, 0, 'output');
  expect(enable(0)).toContain('已有规则');
  enable(3);
  const air = r.air![0];
  air.rh = 660;
  tick();
  expect(meter(s)!.draw).toBe(90);
  air.rh = 615;
  tick();
  expect(signal(s, 'vent')).toBe(true);
  air.rh = 600;
  tick();
  expect(signal(s, 'vent')).toBe(false);
  r.rules!.slots[0].enabled = true;
  expect(validRules(s)).toBe(false);
});
it('persists a timed circulation window and never overwrites the manual mode', () => {
  const { s, r, tick, enable, h } = setup();
  enable(1);
  enable(2);
  tick(80);
  enable(4);
  tick(5);
  expect(r.loop!.ml).toBeGreaterThan(0);
  expect(r.loop!.mode).toBe(0);
  const clone = structuredClone(h);
  tick(20);
  for (let i = 0; i < 20; i++) tickRunoff(clone, { rain: 0, wind: 0 });
  expect(clone).toEqual(h);
  expect(signal(s, 'loop')).toBe(false);
  r.rules!.clock = 0;
  tick();
  expect(signal(s, 'loop')).toBe(true);
});
