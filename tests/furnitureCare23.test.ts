import { it, expect } from 'vitest';
import { ageFurniture, remapCare, service, soaking, validCare } from '../src/recovery/sim/furnitureCare';
import { controls } from '../src/recovery/sim/homeWater';
import { newHomestead } from '../src/recovery/sim/homestead';
import { preset, type StudioHouse } from '../src/recovery/sim/studio';
function setup() {
  const h = newHomestead(),
    s: StudioHouse = {
      id: 1,
      at: { x: 39, z: 6, y: 0, turn: 1 },
      design: { ...preset(), depth: 6, width: 8 },
      items: [
        { kind: 'table', x: 0, z: 0, level: 0, turn: 0, angle: 45 },
        { kind: 'lamp', x: 2, z: 1, level: 0, turn: 1 },
      ],
    };
  h.studios = [s];
  const r = controls(s);
  return { h, s, r };
}
it('tests the oriented footprint, wall and floor before raising dampness', () => {
  const { s, r } = setup();
  r.film = { '0:2:1': 40 };
  expect(soaking(s, s.items[0])).toBe(false);
  r.film = { '0:2:-1': 40 };
  expect(soaking(s, s.items[0])).toBe(true);
  expect(soaking(s, { ...s.items[0], level: 1 })).toBe(false);
  s.design = {
    ...s.design,
    dividers: [{ a: { x: 0.875, z: -2 }, b: { x: 0.875, z: 2 }, door: false, level: 0 }],
  };
  expect(soaking(s, s.items[0])).toBe(false);
});
it('brief exposure dries naturally, a stain persists, and long immersion needs a repair after cleaning', () => {
  const { s, r, h } = setup();
  r.film = { '0:0:0': 30 };
  ageFurniture(s);
  delete r.film;
  ageFurniture(s);
  expect(r.care).toBeUndefined();
  r.film = { '0:0:0': 30 };
  for (let i = 0; i < 200; i++) ageFurniture(s);
  expect(r.care![0]).toEqual({ damp: 100, stain: true, wear: 100 });
  expect(service(h, s, 0)).toContain('排水');
  delete r.film;
  for (let i = 0; i < 100; i++) ageFurniture(s);
  expect(r.care![0].stain).toBe(true);
  const before = h.cargo.wood;
  expect(service(h, s, 0)).toContain('清洁');
  expect(h.cargo.wood).toBe(before);
  expect(service(h, s, 0)).toContain('维修完成');
  expect(h.cargo.wood).toBe(before - 1);
  expect(h.ledger.repairs!.wood).toBe(1);
  service(h, s, 0);
  expect(h.cargo.wood).toBe(before - 1);
});
it('uses cabinet hardware only on success, rejects missing stock and invalid indices', () => {
  const { s, r, h } = setup();
  r.care = { 1: { stain: false, damp: 0, wear: 1 } };
  h.cargo.metal = 0;
  const snap = structuredClone(h);
  expect(service(h, s, 1)).toContain('缺少');
  expect(h).toEqual(snap);
  h.locker = { metal: 1 };
  expect(service(h, s, 1)).toContain('储物柜');
  expect(h.locker).toBeUndefined();
  expect(h.ledger.repairs!.metal).toBe(1);
  r.care = { 2: { stain: false, damp: 0, wear: 1 } };
  expect(validCare(s)).toBe(false);
  r.care = { 1: { stain: false, damp: -1, wear: 1 } };
  expect(validCare(s)).toBe(false);
});
it('preserves condition on group moves and index changes without leaking into a layout', () => {
  const { s, r } = setup();
  r.care = { 1: { stain: true, damp: 68, wear: 0 } };
  const next = [{ ...s.items[1], x: -1 }];
  remapCare(s, next);
  s.items = next;
  expect(r.care[0].damp).toBe(68);
  expect(r.care[1]).toBeUndefined();
  expect(JSON.stringify(next)).not.toContain('damp');
});

it('keeps a damaged lamp in the house through packing, save reload and placement', () => {
  const { s, r } = setup();
  r.care = { 1: { damp: 60, stain: true, wear: 39 } };
  const next = [s.items[0]],
    lamp = s.items[1];
  remapCare(s, next);
  s.items = next;
  expect(validCare(s)).toBe(true);
  const saved = structuredClone(s);
  ageFurniture(saved);
  const layout = [lamp, ...saved.items];
  remapCare(saved, layout);
  saved.items = layout;
  expect(saved.rain!.care![0]).toEqual({ damp: 59, stain: true, wear: 39 });
  expect(saved.rain!.stowed).toBeUndefined();
  expect(validCare(saved)).toBe(true);
  s.rain!.stowed![0].condition.wear = 500;
  expect(validCare(s)).toBe(false);
});
