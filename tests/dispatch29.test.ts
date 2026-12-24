import { it, expect } from 'vitest';
import { preset, type StudioHouse } from '../src/recovery/sim/studio';
import { newHomestead } from '../src/recovery/sim/homestead';
import { connect } from '../src/recovery/sim/houseWiring';
import {
  beginPower,
  finishPower,
  meter,
  validBoard,
  supplyClimate,
  cycleDispatch,
  supplyBooster,
  supplyLoop,
  heatingBatch,
} from '../src/recovery/sim/homePower';
function setup() {
  const s: StudioHouse = {
    id: 1,
    at: { x: 45, y: 0, z: 4, turn: 1 },
    design: { ...preset(), width: 7, depth: 5 },
    items: [],
  };
  const h = newHomestead();
  h.studios = [s];
  const p = connect(s);
  p.limit = 300;
  p.charge = p.produced = 6000;
  cycleDispatch(s, 'mode');
  return { s, p };
}
it('sheds and restores discretionary loads under a peak cap without tripping or billing rejected demand', () => {
  const { s, p } = setup();
  beginPower(s);
  supplyBooster(s, 100);
  expect(heatingBatch(s, 10, false)).toBe(5);
  expect(supplyClimate(s, 120)).toBe(false);
  expect(meter(s)?.deferred).toBe(96);
  finishPower(s);
  expect(p.used).toBe(22);
  expect(p.trip).toBe(false);
  beginPower(s);
  expect(supplyClimate(s, 120)).toBe(true);
  expect(meter(s)?.deferred).toBe(0);
  finishPower(s);
  expect(p.used).toBe(34);
});
it('keeps the reserve available to active water service, and respects the renewable-only budget at night', () => {
  const { s, p } = setup();
  cycleDispatch(s, 'reserve');
  beginPower(s);
  expect(supplyLoop(s, 30)).toBe(false);
  expect(supplyBooster(s, 80)).toBe(true);
  finishPower(s);
  expect(p.used).toBe(8);
  cycleDispatch(s, 'mode');
  p.charge = p.produced = 14000;
  p.used = 0;
  p.solar = true;
  beginPower(s, undefined, { rain: 0, phase: 2, wind: 0 });
  expect(supplyLoop(s, 30)).toBe(false);
  finishPower(s);
  beginPower(s);
  expect(supplyLoop(s, 30)).toBe(true);
  finishPower(s);
  expect(p.used).toBe(3);
  expect(p.charge + p.used).toBe(p.produced);
  s.rain!.board!.dispatch!.reserve = 98;
  expect(validBoard(s)).toBe(false);
});
