import { it, expect } from 'vitest';
import { newHomestead } from '../src/recovery/sim/homestead';
import { controls, remapWater, tickRunoff, validRunoff } from '../src/recovery/sim/homeWater';
import { toggleFilter, toggleHeat, cycleMix, useFixture, validBath } from '../src/recovery/sim/domestic';
import { preset, type StudioHouse } from '../src/recovery/sim/studio';
import { connect, toggleWiring } from '../src/recovery/sim/houseWiring';
import { channels, laySupply, piped, switchSupply, validSupply } from '../src/recovery/sim/supplyPlan';
import { breaker, meter } from '../src/recovery/sim/homePower';
function setup() {
  const h = newHomestead(),
    s: StudioHouse = {
      id: 1,
      at: { x: 45, y: 0, z: 4, turn: 1 },
      design: { ...preset(), width: 7, depth: 5 },
      items: [
        { kind: 'heater', x: -2, z: 0, level: 0, turn: 0 },
        { kind: 'shower', x: 1, z: 0, level: 0, turn: 0 },
        { kind: 'wc', x: 1, z: 1, level: 0, turn: 0 },
      ],
    };
  h.studios = [s];
  const r = controls(s),
    p = connect(s);
  p.hybrid = false;
  p.solar = true;
  r.gutter = true;
  toggleFilter(s);
  function tick(n = 1, rain = 0) {
    for (let i = 0; i < n; i++) tickRunoff(h, { rain, wind: 0 });
  }
  tick(100, 1);
  toggleFilter(s);
  toggleHeat(s);
  cycleMix(s);
  const b = r.bath!,
    t = b.boiler!,
    wash = () => useFixture(h, s, s.items[1]);
  return { s, h, p, r, b, t, wash, tick };
}
it('charges exactly 24J per batch, idles when full and balances teardown after mixing', () => {
  const { s, h, p, t, b, wash, tick } = setup();
  tick(125);
  expect(t).toMatchObject({ hot: 1000, heated: 1000, joules: 2400 });
  expect(p.used).toBe(2880);
  expect(meter(s)?.draw).toBe(0);
  expect(b.clean).toBe(1000);
  wash();
  cycleMix(s);
  wash();
  useFixture(h, s, s.items[2]);
  expect(t.hot).toBe(500);
  expect(b.clean).toBe(700);
  expect(b.grey).toBe(600);
  expect(validRunoff(h, 0)).toBe(true);
  remapWater(h, s);
  h.studios = [];
  expect(validRunoff(h, 0)).toBe(true);
  expect(h.ledger.rain?.drained).toBe(3500);
});
it('keeps independent parallel lines, rejects a closed return or moved shower without taking water', () => {
  const { s, h, b, wash, tick } = setup();
  tick(30);
  switchSupply(s, 0);
  for (const c of channels) {
    laySupply(s, c, '0:0:0', 'stack');
    laySupply(s, c, '0:1:0', 'valve');
    laySupply(s, c, '0:2:0', 'tap');
  }
  expect(validSupply(s)).toBe(true);
  for (const c of channels) {
    laySupply(s, c, '0:1:0', 'valve');
    const prev = structuredClone(b);
    expect(wash()).toContain('未接通');
    expect(b).toEqual(prev);
    laySupply(s, c, '0:1:0', 'valve');
  }
  s.items[1].z = 1.5;
  expect(wash()).toContain('未接通');
  s.items[1].z = 0;
  wash();
  expect(b.grey).toBe(400);
  expect(validRunoff(h, 0)).toBe(true);
});
it('stops heating without cold feed, heater, socket or electricity; rejects invalid meters', () => {
  const { s, t, tick, wash, b } = setup();
  switchSupply(s, 0);
  tick();
  expect(t.hot).toBe(0);
  laySupply(s, 'cold', '0:-3:0', 'stack');
  laySupply(s, 'cold', '0:-4:0', 'tap');
  expect(piped(s, s.items[0], 'cold')).toBe(true);
  tick();
  expect(t.hot).toBe(10);
  toggleWiring(s, 0);
  tick();
  toggleWiring(s, 0);
  breaker(s);
  tick();
  breaker(s);
  s.items[0].x = 0;
  tick();
  expect(t.hot).toBe(10);
  switchSupply(s, 0);
  expect(wash()).toContain('热水不足');
  expect(b.grey).toBe(0);
  expect(validBath(s)).toBe(true);
  t.joules++;
  expect(validBath(s)).toBe(false);
  s.rain!.supply!.cold['0:90:0'] = 'pipe';
  expect(validSupply(s)).toBe(false);
});
it('stops exactly at capacity after a 75 mL hot draw, including the last half batch', () => {
  const { s, t, h, b, tick } = setup();
  tick(100);
  cycleMix(s);
  const basin = { kind: 'sink', x: 0, z: 0, level: 0, turn: 0 } as const;
  s.items.push(basin);
  useFixture(h, s, basin);
  expect(t.hot).toBe(925);
  tick(8);
  expect(meter(s)?.draw).toBe(120);
  expect(t.hot).toBe(1000);
  expect(t.joules).toBe(2580);
  expect(b.clean).toBe(900);
  tick();
  expect(meter(s)?.draw).toBe(0);
  expect(validRunoff(h, 0)).toBe(true);
});
