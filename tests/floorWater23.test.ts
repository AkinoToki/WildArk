import { it, expect } from 'vitest';
import { filmVolume, spread, floorTotal, slipAt, spill, type Film } from '../src/recovery/sim/floorWater';
import { controls, validRunoff, remapWater } from '../src/recovery/sim/homeWater';
import { newHomestead, tickHomestead } from '../src/recovery/sim/homestead';
import { preset, type StudioHouse } from '../src/recovery/sim/studio';
import { roofGarden } from '../src/recovery/view/StudioPlans';
function setup() {
  const h = newHomestead(),
    s: StudioHouse = {
      id: 1,
      at: { x: 39, z: 6, y: 0, turn: 1 },
      design: { ...preset(), depth: 6, width: 8 },
      items: [],
    };
  h.studios = [s];
  const r = controls(s);
  return { h, s, r };
}
it.each([false, true])('spreads through a divider only through its actual opening (%s)', (door) => {
  const { s } = setup();
  s.design.dividers = [{ level: 0, door, a: { x: 0, z: -3 }, b: { x: 0, z: 3 } }];
  const d = s.design;
  let film: Film = { '0:-1:0': 80 };
  let total = 80;
  for (let i = 0; i < 60; i++) {
    film = spread(d, film);
    const n = Math.min(8, 80 - film['0:-1:0']);
    film['0:-1:0'] += n;
    total += n;
    expect(filmVolume(d, film)).toBe(total);
  }
  expect(Object.keys(film).some((k) => +k.split(':')[1] > 0)).toBe(door);
  expect(Object.keys(film).some((k) => k.startsWith('1:'))).toBe(false);
});
it('rejects floating, negative, fractional and aliased cells, including upper voids', () => {
  const { s, h, r } = setup();
  for (const k of ['1:0:0', '0:90:12', '0:1.2:0', '0:00:0', '0:0:-0']) {
    r.film = { [k]: 1 };
    expect(validRunoff(h, 0)).toBe(false);
  }
  s.design = roofGarden(s.design, 'atrium');
  const p = s.design.atrium!;
  expect(spill(s, 1, p, 12)).toBe(12);
  expect(spill(s, 0, p, 12)).toBe(0);
  for (const n of [-1, 1.5, 81, NaN]) expect(filmVolume(s.design, { '0:0:0': n })).toBeNaN();
});
it('keeps evaporation, pump discharge, irrigation storage and remodel water balanced on every step', () => {
  const { h, s, r } = setup();
  r.modes.w0 = 'open';
  r.gutter = true;
  for (let i = 0; i < 300; i++) tickHomestead(h, true, true);
  expect(floorTotal(r)).toBeGreaterThan(450);
  expect(r.tankMl).toBe(6000);
  const b = h.ledger.rain!;
  r.drain = true;
  r.modes.w0 = 'closed';
  tickHomestead(h);
  expect(b.drained).toBe(40);
  remapWater(h, s, { ...s.design, depth: 4 });
  s.design = { ...s.design, depth: 4 };
  for (let i = 0; i < 80; i++) {
    tickHomestead(h);
    expect(validRunoff(h, 0)).toBe(true);
  }
  expect(floorTotal(r)).toBe(0);
  expect(b.dried).toBeGreaterThan(0);
});
it('recovers into spare capacity without double credit and resumes from a mid-flood save', () => {
  const { s, r, h } = setup();
  r.modes.w0 = 'open';
  for (let i = 0; i < 260; i++) tickHomestead(h, true, true);
  expect(Object.keys(r.film!).length).toBeGreaterThan(5);
  const copy = structuredClone(h);
  for (const state of [h, copy]) {
    const room = state.studios![0],
      m = room.rain!;
    m.gutter = m.drain = true;
    m.modes.w0 = 'closed';
    for (let i = 0; i < 55; i++) {
      tickHomestead(state);
      expect(validRunoff(state, 0)).toBe(true);
    }
    expect(m.tankMl).toBeGreaterThan(450);
    expect(state.ledger.rain!.drained).toBe(0);
  }
  expect(copy).toEqual(h);
});
it('only changes traction on the wet side and floor', () => {
  const { s, r } = setup();
  r.film = { '0:0:0': 35 };
  expect(slipAt(s, { x: 0, z: 0 }, 0)).toBe(1);
  expect(slipAt(s, { x: 0, z: 0 }, 1)).toBe(0);
  expect(slipAt(s, { x: 1, z: 1 }, 0)).toBe(0);
});

it('evaporates upstairs even when downstairs rain keeps overflowing', () => {
  const { h, s, r } = setup();
  s.design = { ...s.design, floors: 2 };
  r.film = { '1:-3:2': 10 };
  expect(filmVolume(s.design, r.film)).toBe(10);
  r.modes.w3 = 'open';
  r.pools = { w3: 450 };
  h.ledger.collectedMl = 460;
  h.ledger.rain = { input: 460, watered: 0, dried: 0, drained: 0, overflow: 0 };
  for (let i = 0; i < 10; i++) tickHomestead(h, true, true);
  expect(r.film?.['1:-3:2']).toBeUndefined();
  expect(floorTotal(r)).toBeGreaterThan(450);
  expect(validRunoff(h, 0)).toBe(true);
});
