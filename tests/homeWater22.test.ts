import { expect, it } from 'vitest';
import { newHomestead, tickHomestead, place } from '../src/recovery/sim/homestead';
import { preset, dismantle, type StudioHouse } from '../src/recovery/sim/studio';
import {
  apertures,
  controls,
  exposed,
  gateTravel,
  remapWater,
  stream,
  validRunoff,
} from '../src/recovery/sim/homeWater';
const rain = { rain: 1, wind: 0.48 };
function setup(turn = 1) {
  const h = newHomestead(),
    s: StudioHouse = {
      id: 1,
      at: { x: 45, y: 0.18, z: 4, turn },
      design: { ...preset(), width: 7, depth: 5, windows: 2 },
      items: [],
    };
  h.studios = [s];
  return { s, h, r: controls(s) };
}
it('exposes only the occupied part of the active windward stream and dries after closing', () => {
  const { s, h, r } = setup(),
    a = apertures(s.design)[1],
    p = stream(s, a, 0.48)!.end;
  expect(exposed(s, p, 0, rain)).toBe(false);
  r.modes.w0 = 'open';
  expect(exposed(s, p, 0, rain)).toBe(true);
  expect(exposed(s, p, 1, rain)).toBe(false);
  expect(exposed(s, { x: 0, z: 0 }, 0, rain)).toBe(false);
  expect(exposed(s, p, 0, { ...rain, wind: 0 })).toBe(false);
  tickHomestead(h, true, true);
  expect(r.pools.w0).toBeGreaterThan(1);
  r.modes.w0 = 'closed';
  expect(exposed(s, p, 0, rain)).toBe(false);
  for (let i = 0; i < 12; i++) tickHomestead(h, true, true);
  expect(r.pools).toEqual({});
  expect(validRunoff(h, 0)).toBe(true);
});
it('stops driven rain at the first partition and keeps leeward glass dry', () => {
  const { s } = setup();
  s.design.dividers = [{ level: 0, a: { x: -3, z: -1.75 }, b: { x: 3, z: -1.75 }, door: false }];
  const a = apertures(s.design)[1];
  expect(stream(s, a, 0.48)!.end.z).toBeLessThan(-1.75);
  s.at.turn = 0;
  expect(stream(s, a, 0.48)).toBeUndefined();
  gateTravel(s, 0, true);
  const door = stream(s, apertures(s.design)[0], 0.48)!;
  expect(exposed(s, door.end, 0, rain)).toBe(true);
  expect(exposed(structuredClone(s), door.end, 0, rain)).toBe(false);
});
it('accounts for every mL during filling, overflow, remodel and teardown', () => {
  const { s, h, r } = setup();
  r.gutter = true;
  r.modes.w1 = 'open';
  for (let i = 0; i < 400; i++) tickHomestead(h, true, true);
  expect(h.ledger.rain!.input).toBe(35 * 400);
  expect(r.tankMl).toBe(6000);
  expect(r.pools.w1).toBe(450);
  const spreadMl = Object.values(r.film ?? {}).reduce((a, b) => a + b, 0);
  expect(spreadMl).toBeGreaterThan(0);
  const next = { ...s.design, windows: 1 };
  remapWater(h, s, next);
  s.design = next;
  expect(r.modes).toEqual({});
  expect(h.ledger.rain!.drained).toBe(450);
  expect(validRunoff(h, 0)).toBe(true);
  expect(dismantle(h, 1, s.at)).toBe(true);
  // R23 retains overflow on the unchanged floor even when its source window is removed.
  expect(h.ledger.rain!.drained).toBe(6450 + spreadMl);
  expect(validRunoff(h, 0)).toBe(true);
});
it('only transfers on a dry shortfall, in whole growth units, to nearby plots', () => {
  const { s, h, r } = setup();
  r.auto = r.gutter = true;
  const at = { ...s.at, x: 39 };
  expect(place(h, 'plot', at, { ...at, x: 36 })).toBe('');
  tickHomestead(h, true, true);
  expect(r.tankMl).toBe(35);
  s.at.x += 10;
  tickHomestead(h);
  expect(r.tankMl).toBe(35);
  s.at.x -= 10;
  r.auto = false;
  tickHomestead(h);
  expect(r.tankMl).toBe(35);
  r.auto = true;
  for (let i = 0; i < 9; i++) tickHomestead(h);
  expect(h.ledger.rain!.watered).toBe(35);
  expect(h.pieces[0].growth).toBe(8);
  expect(validRunoff(h, 40)).toBe(true);
});
it('rejects nonexistent windows, inflated reservoirs and non-integer accounts', () => {
  const { h, r } = setup();
  r.gutter = true;
  tickHomestead(h, true, true);
  expect(validRunoff(h, 0)).toBe(true);
  r.modes.d3 = 'closed';
  expect(validRunoff(h, 0)).toBe(false);
  delete r.modes.d3;
  r.tankMl++;
  expect(validRunoff(h, 0)).toBe(false);
  r.tankMl--;
  h.ledger.rain!.overflow = 0.5;
  expect(validRunoff(h, 0)).toBe(false);
});

import { operate } from '../src/recovery/world/RainPanel';
it('cycles a door independently from windows, collection and irrigation', () => {
  const { s, r } = setup();
  const n = apertures(s.design).length;
  operate(s, 0);
  operate(s, 1);
  operate(s, n);
  operate(s, n + 1);
  expect([r.modes.d0, r.modes.w0, r.auto, r.gutter]).toEqual(['open', 'open', true, true]);
  operate(s, 0);
  expect(r.modes.d0).toBe('closed');
  operate(s, 0);
  expect(r.modes).toEqual({ w0: 'open' });
  operate(s, 1);
  operate(s, n);
  expect([r.modes.w0, r.auto, r.gutter]).toEqual(['closed', true, false]);
});

import { roofGarden } from '../src/recovery/view/StudioPlans';
import { buildInterior } from '../src/recovery/world/StudioInterior';
import { disposeYardParts } from '../src/recovery/world/YardFinish';
it('matches both storeys of an independent outline to the live glass, skipping the terrace and artwork', () => {
  const { s } = setup();
  s.design = roofGarden(s.design, 'sky');
  s.design.decor = { lower: { art: 1 } };
  const list = apertures(s.design);
  for (const level of [0, 1]) {
    const room = buildInterior(s.design, level, true);
    const panes = list.filter((a) => !a.door && a.level === level);
    let count = 0;
    room.traverse((o) => {
      const t = o.rotation.y;
      for (const g of o.userData.glazing ?? []) {
        const x = o.position.x + g.x * Math.cos(t),
          z = o.position.z - g.x * Math.sin(t);
        expect(
          panes.some(
            (a) =>
              Math.hypot(a.x - x, a.z - z) < 0.001 &&
              Math.hypot(a.nx - Math.sin(t), a.nz - Math.cos(t)) < 0.001,
          ),
        ).toBe(true);
        count++;
      }
    });
    expect(count).toBeGreaterThan(0);
    expect(count).toBe(panes.length);
    disposeYardParts(room);
  }
});
it('draws from the nearest tank first and leaves the remainders available after a save', () => {
  const { s, h, r } = setup();
  const at = { ...s.at, x: 39 };
  expect(place(h, 'plot', at, { ...at, x: 36 })).toBe('');
  const near = structuredClone(s);
  near.at.x = 35;
  near.id = 2;
  h.studios!.push(near);
  r.auto = controls(near).auto = true;
  r.tankMl = 11;
  controls(near).tankMl = 9;
  h.ledger.collectedMl = 20;
  h.ledger.rain = { input: 20, dried: 0, drained: 0, watered: 0, overflow: 0 };
  tickHomestead(h);
  expect(r.tankMl).toBe(11);
  expect(controls(near).tankMl).toBe(4);
  const back = structuredClone(h);
  tickHomestead(back);
  tickHomestead(back);
  tickHomestead(back);
  expect(back.ledger.rain!.watered).toBe(15);
  expect(back.studios!.map((t) => t.rain!.tankMl)).toEqual([1, 4]);
  expect(validRunoff(back, 15)).toBe(true);
});
