import { it, expect } from 'vitest';
import { craftBill, craft } from '../src/recovery/sim/crafts';
import { newHomestead, transferLocker } from '../src/recovery/sim/homestead';
import { createIrrigatedTrial, RecoveryStore, validateSnapshot } from '../src/recovery/storage/store';
it('spends the pack first and withdraws only the rest from the cabinet, including mixed costs', () => {
  const s = createIrrigatedTrial(),
    h = (s.homestead = newHomestead());
  transferLocker(h, 'wood', false, 5);
  transferLocker(h, 'metal', false, 24);
  transferLocker(h, 'seed', false, 24);
  expect(craftBill(h, 'bench')).toEqual({ carried: { wood: 1 }, stored: { seed: 1 }, missing: {} });
  expect(craft(h, 'bench')).toBe(true);
  expect(craft(h, 'console')).toBe(true);
  expect(craft(h, 'bench')).toBe(true);
  expect(craft(h, 'bench')).toBe(true);
  expect(craftBill(h, 'hutch')).toEqual({ carried: { wood: 1 }, stored: { wood: 1, metal: 1 }, missing: {} });
  expect(craft(h, 'hutch')).toBe(true);
  expect(h.locker).toEqual({ wood: 4, seed: 3, metal: 1 });
  expect(h.cargo.wood).toBe(0);
  const store = new RecoveryStore(null);
  expect(store.importJson(store.exportJson(s)).snapshot?.homestead).toEqual(h);
  h.locker!.wood!++;
  expect(validateSnapshot(s).valid).toBe(false);
});
it('does not debit either source on locked or unaffordable projects, and clears an emptied cabinet', () => {
  const h = newHomestead();
  h.cargo.wood = 0;
  h.locker = { wood: 1 };
  h.cargo.seed = 0;
  const before = structuredClone(h);
  expect(craft(h, 'hutch')).toBe(false);
  expect(craft(h, 'bench')).toBe(false);
  expect(h).toEqual(before);
  h.cargo.seed = 1;
  expect(craft(h, 'bench')).toBe(true);
  expect(h.locker).toBeUndefined();
});
