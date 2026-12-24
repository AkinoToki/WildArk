import { expect, it } from 'vitest';
import { WeatherCycle } from '../src/core/Weather';
import { newClimate, phaseIndex, selectPhase, sunReport, advanceClimate } from '../src/recovery/sim/climate';
import { createIrrigatedTrial, RecoveryStore, validateSnapshot } from '../src/recovery/storage/store';
import { advanceRecovery, stepRecovery } from '../src/recovery/sim/engine';
it('keeps weather independent of the 60 second sky and pauses both in menus', () => {
  const state = createIrrigatedTrial(),
    c = (state.climate = newClimate());
  c.pace = 6;
  const start = structuredClone(c);
  stepRecovery(state, { paused: true });
  expect(c).toEqual(start);
  advanceRecovery(state, 299);
  expect(phaseIndex(c)).toBe(0);
  stepRecovery(state);
  expect(phaseIndex(c)).toBe(1);
  advanceRecovery(state, 100);
  expect(phaseIndex(c)).toBe(2);
  expect(c.front.index).toBe(1);
  advanceRecovery(state, 200);
  expect(phaseIndex(c)).toBe(0);
  expect(c.front.index).toBe(2);
  expect(sunReport(c)).toContain('30 秒');
});
it('pins a manual phase and restores an in-flight rain blend in an isolated save', () => {
  const state = createIrrigatedTrial(),
    c = (state.climate = newClimate());
  selectPhase(c, 'night');
  advanceRecovery(state, 620);
  expect(c.front.state.rain).toBeGreaterThan(0);
  expect(c.front.state.rain).toBeLessThan(1);
  const store = new RecoveryStore(null),
    b = store.importJson(store.exportJson(state)).snapshot!;
  expect(b.climate).toEqual(c);
  advanceRecovery(state, 300);
  advanceRecovery(b, 300);
  expect(b.climate).toEqual(c);
  expect(phaseIndex(c)).toBe(2);
  selectPhase(c, 'day', false);
  expect(c.solar).toBe(0);
  expect(c.pace).toBe(0);
});
it('can hold rain while cycling daylight and rejects invalid climate snapshots', () => {
  const state = createIrrigatedTrial(),
    c = (state.climate = newClimate()),
    w = new WeatherCycle();
  w.select('rain');
  c.front = w.snapshot();
  for (let n = 0; n < 1800; n++) advanceClimate(c);
  expect(phaseIndex(c)).toBe(1);
  expect(c.front.state.rain).toBe(1);
  expect(validateSnapshot(state).valid).toBe(true);
  c.front.age = 36;
  expect(validateSnapshot(state).valid).toBe(false);
  c.front.age = 0;
  c.solar = -1;
  expect(validateSnapshot(state).valid).toBe(false);
});

it('completes the automatic weather cycle without accelerating production or losing wetness at the front', () => {
  const s = createIrrigatedTrial();
  const c = s.climate = newClimate();
  c.pace = 6;
  const start = s.header.tick;
  advanceRecovery(s, 960);
  expect(c.front.index).toBe(3);
  expect(c.front.state.wet).toBeCloseTo(1);
  advanceRecovery(s, 280);
  expect(c.front.index).toBe(0);
  expect(c.front.state.wet).toBeGreaterThan(0);
  expect(s.header.tick - start).toBe(1240);
  expect(c.solar).toBe(240);
});
