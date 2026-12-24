import { it, expect } from 'vitest';
import { preset, type StudioHouse } from '../src/recovery/sim/studio';
import { logic, editRule, editCircuit, tickRules, validRules, signal } from '../src/recovery/sim/homeRules';
function setup() {
  const s: StudioHouse = {
    id: 1,
    design: { ...preset(), width: 8, depth: 6 },
    at: { x: 45, y: 0, z: 4, turn: 1 },
    items: [],
  };
  editCircuit(s, 0, 'gate');
  editCircuit(s, 0, 'delay');
  editRule(s, 0, 'enabled');
  return s;
}
it('evaluates the complete input truth tables', () => {
  const cases = [
    [false, false],
    [false, true],
    [true, false],
    [true, true],
  ];
  expect([0, 1, 2, 3, 4, 5].map((k) => cases.map(([a, b]) => Number(logic(k, a, b))).join(''))).toEqual([
    '0011',
    '0001',
    '0111',
    '0110',
    '0010',
    '1100',
  ]);
});
it('resets an interrupted AND timer, resumes mid-count and keeps independent contact hysteresis', () => {
  const s = setup(),
    r = s.rain!,
    p = r.plant!;
  r.pools.d0 = 11;
  p.charge = 6000;
  for (let i = 0; i < 4; i++) tickRules(s);
  expect(signal(s, 'drain')).toBe(false);
  p.charge = 3500;
  tickRules(s);
  expect(r.rules!.slots[0].circuit!.wait).toBe(0);
  p.charge = 6000;
  tickRules(s);
  p.charge = 5500;
  r.pools.d0 = 5;
  const copy = structuredClone(s);
  for (let i = 0; i < 4; i++) {
    tickRules(s);
    tickRules(copy);
  }
  expect(copy).toEqual(s);
  expect(signal(s, 'drain')).toBe(true);
  expect(validRules(s)).toBe(true);
  expect(editCircuit(s, 0, 'gate')).toContain('暂停');
  r.pools.d0 = 0;
  tickRules(s);
  expect(signal(s, 'drain')).toBe(false);
  r.rules!.slots[0].circuit!.wait = 6;
  expect(validRules(s)).toBe(false);
});
