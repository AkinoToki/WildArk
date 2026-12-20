import { describe, expect, it } from 'vitest';
import {
  acceptTransfer,
  bookJourney,
  encourage,
  halfSize,
  newHomestead,
  pack,
  place,
  stage,
  stations,
  tend,
  tickHomestead,
  useStation,
  validateHomestead,
  type Location,
  type Structure,
} from '../src/recovery/sim/homestead';
import type { RecoverySnapshot } from '../src/recovery/sim/types';

const point = (x: number, z = 28, turn = 0): Location => ({ x, y: 0, z, turn });
function setup() {
  const h = newHomestead(),
    feet = point(61);
  const put = (kind: Structure, x: number, z?: number, turn?: number) =>
    place(h, kind, point(x, z, turn), feet);
  const advance = (ticks: number, rain = false) => {
    for (let i = 0; i < ticks; i++) tickHomestead(h, rain);
  };
  const check = () => validateHomestead({ homestead: h, ledger: {} } as RecoverySnapshot);
  return { h, feet, put, advance, check };
}
describe('Free settlements', () => {
  it('checks the actual rotated footprint, terrain reservations and range before charging', () => {
    const { h, feet, put, check } = setup();
    expect(halfSize('plot', 1)).toEqual({ x: 0.75, z: 1.1 });
    expect(put('shelter', 65)).toBe('');
    const saved = JSON.stringify(h);
    expect(put('maple', 65)).toBeTruthy();
    expect(put('shelter', 61)).toBeTruthy();
    expect(put('maple', 91)).toBeTruthy();
    expect(place(h, 'plot', point(53, -6), point(53, 1))).toContain('矿井');
    expect(JSON.stringify(h)).toBe(saved);
    expect(pack(h, 1, feet)).toBe(true);
    expect(put('shelter', 66, 28, 1)).toBe('');
    expect(h.cargo.wood).toBe(6);
    expect(h.pieces.length).toBe(1);
    expect(check()).toBe(true);
  });
  it('stores the same living object in a portable kit and never refills it on placement', () => {
    const { h, put, advance, feet, check } = setup();
    put('plot', 63);
    const p = h.pieces[0];
    tend(h, p, feet);
    advance(80);
    expect(p.waterMl).toBe(800);
    expect(pack(h, p.id, feet)).toBe(true);
    advance(80, true);
    expect(p.growth).toBe(80);
    expect(put('plot', 64)).toBe('');
    advance(160);
    expect(stage(p)).toBe(2);
    expect(tend(h, p, feet)).toBe('');
    expect(tend(h, p, point(63))).toContain('谷物 ×2');
    expect(h.cargo.grain).toBe(2);
    expect(check()).toBe(true);
  });
  it('accounts for every mL across two dry plots sharing a trickle, showers, pollination and Bio acceleration', () => {
    const { h, put, advance, check } = setup();
    put('plot', 63);
    put('plot', 66);
    put('flowers', 64, 26);
    advance(15);
    expect(h.pieces[0].growth).toBe(0);
    put('cistern', 65, 30);
    expect(encourage(h, point(63), 1)).toBe(1);
    for (let i = 0; i < 125; i++) {
      advance(1);
      expect(check()).toBe(true);
    }
    advance(250, true);
    tend(h, h.pieces[0], point(63));
    tend(h, h.pieces[1], point(66));
    expect(h.cargo.grain).toBe(8);
    expect(h.ledger.consumedMl).toBe(2400);
    expect(check()).toBe(true);
    h.pieces[3].waterMl--;
    expect(check()).toBe(false);
  });
  it('carries island supplies back and rewards non-linear repair without triggering it on proximity', () => {
    const { h, check, advance } = setup();
    expect(useStation(h, 1, stations[0])).toBe('');
    expect(useStation(h, 0, { ...stations[0], y: 14 })).toBe('');
    useStation(h, 1, stations[1]);
    useStation(h, 0, stations[0]);
    expect(h.stops[0].restored).toBe(false);
    useStation(h, 0, stations[0]);
    expect(h.stops[0].restored).toBe(true);
    expect(place(h, 'plot', point(-6, 6), stations[0])).toBe('');
    advance(240);
    expect(h.pieces[0].growth).toBe(240);
    expect(check()).toBe(true);
    useStation(h, 2, stations[2]);
    useStation(h, 2, stations[2]);
    expect(h.stops[2].restored).toBe(true);
    advance(300);
    useStation(h, 2, stations[2]);
    expect(check()).toBe(true);
    h.cargo.ore++;
    expect(check()).toBe(false);
  });
  it('links two real cabins with a harvested meal, and refuses a packed destination', () => {
    const { h, put, advance, check } = setup();
    put('shelter', 65);
    put('shelter', 57);
    put('plot', 61, 25);
    expect(bookJourney(h, 1, 2, point(65))).toBe(false);
    advance(240, true);
    tend(h, h.pieces[2], point(61, 25));
    expect(bookJourney(h, 1, 2, point(65))).toBe(true);
    expect(h.cargo.grain).toBe(0);
    pack(h, 2, point(57));
    expect(bookJourney(h, 1, 2, point(65))).toBe(false);
    expect(check()).toBe(true);
  });
  it('allows connected paving, refuses duplicate materials, non-finite coordinates and malformed transfers', () => {
    const { h, put, check } = setup();
    expect(put('path', 64)).toBe('');
    expect(put('path', 66)).toBe('');
    expect(put('path', 68)).toContain('砖材');
    expect(check()).toBe(true);
    h.pieces[0].at!.z = Infinity;
    expect(check()).toBe(false);
    h.pieces[0].at!.z = 28;
    acceptTransfer(h, 'fe');
    expect(check()).toBe(false);
  });
});
