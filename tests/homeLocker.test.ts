import { describe, expect, it } from 'vitest';
import {
  lockerCapacity,
  lockerUsed,
  moveLocker,
  newHomestead,
  stations,
  useStation,
} from '../src/recovery/sim/homestead';
import { createIrrigatedTrial, validateSnapshot } from '../src/recovery/storage/store';

describe('Personal sideboard', () => {
  it('balances locker and pack across a save cycle and rejects invented goods', () => {
    const state = createIrrigatedTrial();
    const h = (state.homestead = newHomestead());
    const before = structuredClone(h);
    expect(moveLocker(h, 'wood', true)).toBe(false);
    expect(moveLocker(h, 'grain', false)).toBe(false);
    expect(h).toEqual(before);
    expect(moveLocker(h, 'wood', false)).toBe(true);
    expect(moveLocker(h, 'metal', false)).toBe(true);
    const read = JSON.parse(JSON.stringify(state));
    expect(validateSnapshot(read).valid).toBe(true);
    expect(read.homestead.locker).toEqual({ wood: 1, metal: 1 });
    expect(moveLocker(read.homestead, 'wood', true)).toBe(true);
    expect(moveLocker(read.homestead, 'metal', true)).toBe(true);
    expect(read.homestead).toEqual(before);
    expect(validateSnapshot(read).valid).toBe(true);
    for (const invalid of [null, [], { iron: 1 }, { wood: 2, metal: 1 }, { wood: 1.5 }, { wood: -2 }]) {
      read.homestead.locker = invalid;
      expect(validateSnapshot(read).valid).toBe(false);
    }
  });

  it('enforces one shared capacity, not a separate capacity for each type', () => {
    const state = createIrrigatedTrial();
    const h = (state.homestead = newHomestead());
    useStation(h, 0, stations[0]);
    for (let i = 0; i < 13; i++) expect(moveLocker(h, 'wood', false)).toBe(true);
    for (let i = 0; i < 10; i++) expect(moveLocker(h, 'seed', false)).toBe(true);
    expect(moveLocker(h, 'brick', false)).toBe(true);
    expect(lockerUsed(h)).toBe(lockerCapacity);
    expect(moveLocker(h, 'brick', false)).toBe(false);
    expect(validateSnapshot(state).valid).toBe(true);
    h.cargo.brick--;
    h.locker!.brick = 2;
    expect(validateSnapshot(state).valid).toBe(false);
  });
});
