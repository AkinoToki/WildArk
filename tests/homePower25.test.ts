import { expect, it } from 'vitest';
import { createRecoveryWorld, stepRecovery, verifyConservation } from '../src/recovery/sim/engine';
import { newHomestead } from '../src/recovery/sim/homestead';
import { controls } from '../src/recovery/sim/homeWater';
import { freshAir, ventilation } from '../src/recovery/sim/indoorClimate';
import { preset, type StudioHouse } from '../src/recovery/sim/studio';
import { breaker, energized, meter, poweredLayout, validBoard } from '../src/recovery/sim/homePower';
import { homeOptions } from '../src/recovery/world/HomeActions';
function sample() {
  const state = createRecoveryWorld(),
    h = (state.homestead = newHomestead()),
    s: StudioHouse = {
      id: 1,
      at: { x: 45, y: 0, z: 4, turn: 1 },
      design: { ...preset(), width: 7, depth: 5 },
      items: [
        { kind: 'lamp', x: -2, z: 0, turn: 0, level: 0 },
        { kind: 'stove', x: 1, z: 0, turn: 0, level: 0 },
      ],
    };
  h.studios = [s];
  state.battery.switchOn = true;
  const r = controls(s);
  r.air = [{ ...freshAir(), fan: 'on' }];
  r.drain = true;
  return { state, h, s, r, b: state.battery };
}
it('preserves autonomous legacy homes and debits the connected panel every 100 ms, never while paused', () => {
  const { s, state, b, r } = sample();
  expect(stepRecovery(state).energySpentJ).toBe(0);
  breaker(s);
  const before = b.energyJ;
  expect(stepRecovery(state).energySpentJ).toBe(23);
  expect(b.energyJ).toBe(before - 23);
  expect(meter(s)?.draw).toBe(230);
  expect(b.lastDrawW).toBe(230);
  stepRecovery(state, { paused: true });
  expect(b.indoorJ).toBe(23);
  expect(verifyConservation(state).ok).toBe(true);
  breaker(s, 1);
  expect(stepRecovery(state).energySpentJ).toBe(5);
  expect(ventilation(s, 0).heat).toBe(false);
  expect(homeOptions(s, { x: 1, z: 1 }, 0, state).some((o) => o.action === 'cook')).toBe(false);
  expect(s.items[1].on).toBeUndefined();
  expect(poweredLayout(s).items[1].on).toBe(false);
  breaker(s);
  stepRecovery(state);
  expect(b.lastDrawW).toBe(0);
  expect(r.board?.spentJ).toBe(28);
});
it('handles depletion and a shared cap without negative charge or a partial electric load', () => {
  const { s, state, b } = sample();
  breaker(s);
  b.maxW = 60;
  stepRecovery(state);
  expect(b.lastDrawW).toBe(50);
  expect(energized(s, 1)).toBe(false);
  b.energyJ = 1;
  stepRecovery(state);
  expect(b.energyJ).toBe(1);
  expect(energized(s, 0)).toBe(false);
  b.energyJ = 100;
  stepRecovery(state, { powered: false });
  expect(b.energyJ).toBe(100);
});
it('uses pump energy only when water can be moved, and forbids forged residential bills', () => {
  const { s, r, state, b } = sample();
  breaker(s);
  r.pools.w0 = 62;
  b.switchOn = false;
  stepRecovery(state);
  expect(r.pools.w0).toBe(61);
  b.switchOn = true;
  stepRecovery(state);
  expect(r.pools.w0).toBe(20);
  expect(b.lastDrawW).toBe(350);
  stepRecovery(state);
  stepRecovery(state);
  expect(b.lastDrawW).toBe(230);
  r.board!.spentJ++;
  expect(verifyConservation(state).ok).toBe(false);
  r.board!.mask = 16;
  expect(validBoard(s)).toBe(false);
});
