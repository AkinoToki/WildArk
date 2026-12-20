import { describe, it, expect } from 'vitest';
import { advanceRecovery, collectFactoryToBag, verifyConservation } from '../src/recovery/sim/engine';
import {
  deployTwinLines,
  factoryLines,
  toggleFactoryLine,
  verifyFactoryConservation,
} from '../src/recovery/sim/factory';
import {
  newHomestead,
  place,
  harvestTicks,
  stations,
  tend,
  useStation,
  pack,
  bookJourney,
} from '../src/recovery/sim/homestead';
import { deliverOre, transfer } from '../src/recovery/sim/fieldTrade';
import { createIrrigatedTrial, RecoveryStore, validateSnapshot } from '../src/recovery/storage/store';

const point = (x: number, z = 28) => ({ x, y: 0, z, turn: 0 });
const resume = (s: ReturnType<typeof createIrrigatedTrial>) => {
  const store = new RecoveryStore(null);
  const read = store.importJson(store.exportJson(s));
  expect(read.ok, JSON.stringify(validateSnapshot(s))).toBe(true);
  return read.snapshot!;
};

describe('S4 · open field exchange across recovery systems', () => {
  it('returns ore from the plateau, isolates a stalled lane and builds from the other line across a save', () => {
    const s = createIrrigatedTrial(),
      h = (s.homestead = newHomestead()),
      f = s.factory!;
    expect(deployTwinLines(f)).toBe(24);
    f.seamMode = 'branch';
    advanceRecovery(s, 380);
    useStation(h, 2, stations[2]);
    const ore = h.cargo.ore;
    expect(ore).toBe(8);
    deliverOre(s, stations[2]);
    expect(h.cargo.ore).toBe(ore);
    const before = f.branchIronRemaining;
    deliverOre(s, point(53, 1));
    expect(f.branchIronRemaining).toBeGreaterThan(before);
    expect(h.cargo.ore + f.branchIronRemaining - before).toBe(ore);
    const [north, south] = factoryLines(f);
    expect(toggleFactoryLine(f, north.id)).toBe(true);
    advanceRecovery(s, 260);
    const batch = collectFactoryToBag(s, south.id);
    expect(batch.roadBrick).toBeGreaterThan(0);
    expect(batch.fe).toBeGreaterThan(0);
    expect(factoryLines(f)[0].buffers).toEqual(north.buffers);
    transfer(s, 'fe');
    transfer(s, 'roadBrick');
    expect(h.ledger.transfers).toMatchObject({ fe: 1, roadBrick: 1 });
    expect(place(h, 'path', point(65), point(60))).toBe('');
    expect(place(h, 'shelter', point(69), point(60))).toBe('');
    const read = resume(s);
    expect(read.homestead).toEqual(h);
    advanceRecovery(read, 60);
    expect(factoryLines(read.factory!)[0].buffers).toEqual(north.buffers);
    expect(verifyConservation(read).ok).toBe(true);
    expect(verifyFactoryConservation(read.factory!).ok).toBe(true);
    read.homestead!.ledger.sentOre--;
    expect(validateSnapshot(read).valid).toBe(false);
  });
  it('makes the first street repair with a dry-weather garden, then funds a cross-region trip without the factory', () => {
    const s = createIrrigatedTrial(),
      h = (s.homestead = newHomestead()),
      feet = point(61);
    expect(place(h, 'cistern', point(63), feet)).toBe('');
    expect(place(h, 'plot', point(65), feet)).toBe('');
    expect(place(h, 'flowers', point(67), feet)).toBe('');
    advanceRecovery(s, harvestTicks);
    tend(h, h.pieces[1], point(65));
    expect(h.cargo.grain).toBe(4);
    useStation(h, 1, stations[1]);
    useStation(h, 1, stations[1]);
    expect(h.stops[1].restored).toBe(true);
    expect(h.cargo.grain).toBe(0);
    useStation(h, 0, stations[0]);
    expect(place(h, 'shelter', point(57), feet)).toBe('');
    expect(place(h, 'shelter', point(-5, 6), stations[0])).toBe('');
    expect(bookJourney(h, 4, 5, point(57))).toBe(false);
    advanceRecovery(s, harvestTicks);
    tend(h, h.pieces[1], point(65));
    expect(bookJourney(h, 4, 5, point(57))).toBe(true);
    expect(pack(h, 5, point(-5, 6))).toBe(true);
    const read = resume(s);
    expect(read.homestead!.cargo.grain).toBe(2);
    expect(bookJourney(read.homestead!, 4, 5, point(57))).toBe(false);
    expect(validateSnapshot(read).valid).toBe(true);
    read.homestead!.pieces[0].at!.x = null as unknown as number;
    expect(validateSnapshot(read).valid).toBe(false);
  });
});
