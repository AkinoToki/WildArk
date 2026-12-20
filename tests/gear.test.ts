import { it, expect } from 'vitest';
import { hasGear, toggleGear } from '../src/recovery/sim/gear';
import { newHomestead, place, tend, tickHomestead } from '../src/recovery/sim/homestead';
import { validateSnapshot, createIrrigatedTrial } from '../src/recovery/storage/store';
const at = { x: 60, y: 0, z: 27, turn: 0 },
  feet = { ...at, z: 31 };
it('swaps the equipment slot without charging twice and refuses impossible loadouts', () => {
  const s = createIrrigatedTrial(),
    h = (s.homestead = newHomestead());
  toggleGear(h, 'surveyor');
  expect(hasGear(h, 'surveyor')).toBe(true);
  expect(toggleGear(h, 'botany')).toContain('合成');
  expect(hasGear(h, 'surveyor')).toBe(false);
  expect(hasGear(h, 'botany')).toBe(true);
  const budget = { ...h.cargo };
  toggleGear(h, 'botany');
  toggleGear(h, 'botany');
  expect(h.cargo).toEqual(budget);
  expect(validateSnapshot(s).valid).toBe(true);
  h.gear!.slots.travel = 'relay';
  expect(validateSnapshot(s).valid).toBe(false);
  h.gear!.slots.travel = 'botany';
  expect(validateSnapshot(s).valid).toBe(false);
});
it('waters a distant seed bed from real flask contents, then trades tool range for additional cutting yield', () => {
  const s = createIrrigatedTrial(),
    h = (s.homestead = newHomestead());
  expect(place(h, 'plot', at, feet)).toBe('');
  expect(place(h, 'maple', { ...at, x: 64 }, feet)).toBe('');
  expect(tend(h, h.pieces[0], feet)).toBe('');
  toggleGear(h, 'irrigator');
  expect(tend(h, h.pieces[0], feet)).toContain('浇水');
  expect(h.flaskMl).toBe(1200);
  toggleGear(h, 'shears');
  for (let i = 0; i < 300; i++) tickHomestead(h);
  const before = h.cargo.wood;
  tend(h, h.pieces[1], { ...at, x: 64 });
  expect(h.cargo.wood).toBe(before + 4);
  expect(validateSnapshot(s).valid).toBe(true);
  h.gear!.bonusWood++;
  h.cargo.wood++;
  expect(validateSnapshot(s).valid).toBe(false);
});
it('keeps construction materials when crafting is unaffordable', () => {
  const h = newHomestead();
  h.cargo.metal = 0;
  expect(toggleGear(h, 'relay')).toContain('材料不足');
  expect(h.cargo.wood).toBe(10);
  expect(h.gear).toBeUndefined();
});
