import { it, expect } from 'vitest';
import { controls, remapWater, tickRunoff, validRunoff } from '../src/recovery/sim/homeWater';
import { toggleFilter, useFixture, dumpGrey } from '../src/recovery/sim/domestic';
import { connect } from '../src/recovery/sim/houseWiring';
import { newHomestead } from '../src/recovery/sim/homestead';
import { preset, type StudioHouse } from '../src/recovery/sim/studio';
import { homeOptions } from '../src/recovery/world/HomeActions';
import { createRecoveryWorld } from '../src/recovery/sim/engine';
function setup() {
  const h = newHomestead(),
    s: StudioHouse = {
      id: 1,
      at: { x: 45, y: 0, z: 4, turn: 1 },
      design: { ...preset(), width: 7, depth: 5 },
      items: [
        { kind: 'sink', level: 0, x: 1, z: 0, turn: 0 },
        { kind: 'shower', level: 0, x: -2, z: 0, turn: 0 },
        { kind: 'wc', level: 0, x: 2, z: 2, turn: 0 },
      ],
    };
  h.studios = [s];
  const r = controls(s),
    p = connect(s);
  r.gutter = true;
  p.hybrid = false;
  toggleFilter(s);
  const tick = (n = 1) => {
    for (let i = 0; i < n; i++) tickRunoff(h, { rain: 1, wind: 0 });
  };
  const use = (i: number) => useFixture(h, s, s.items[i]);
  return { h, s, r, p, b: r.bath!, tick, use };
}
it('purifies only with electricity and headroom, recovers shower water, accounts for toilets and teardown', () => {
  const { h, s, r, p, b, tick, use } = setup();
  tick(20);
  expect(b.clean).toBe(0);
  p.solar = true;
  tick(85);
  expect(b.clean).toBe(2000);
  expect(p.used).toBe(480);
  const before = r.air![0].rh;
  use(0);
  use(1);
  use(2);
  expect(r.air![0].rh).toBe(before + 255);
  expect(b).toMatchObject({ clean: 1500, grey: 300, flushed: 200, washed: 500 });
  expect(validRunoff(h, 0)).toBe(true);
  dumpGrey(h, s);
  expect(validRunoff(h, 0)).toBe(true);
  use(1);
  remapWater(h, s);
  h.studios = [];
  expect(validRunoff(h, 0)).toBe(true);
  expect(h.ledger.rain?.drained).toBe(3675);
});
it('refuses insufficient or overflowing transfers atomically and rejects forged subtotals', () => {
  const { h, p, b, tick, use } = setup();
  use(1);
  expect(b.washed).toBe(0);
  p.solar = true;
  tick(80);
  for (let i = 0; i < 5; i++) use(1);
  tick(80);
  use(0);
  expect(b.grey).toBe(2000);
  expect(b.clean).toBe(2000);
  expect(validRunoff(h, 0)).toBe(true);
  b.filtered++;
  expect(validRunoff(h, 0)).toBe(false);
});
it('offers a reachable basin via the furniture interaction list', () => {
  const { s } = setup();
  expect(
    homeOptions(s, { x: 0.8, z: 0.82 }, 0, createRecoveryWorld()).some(
      (o) => o.action === 'wash' && o.target.kind === 'sink',
    ),
  ).toBe(true);
});
