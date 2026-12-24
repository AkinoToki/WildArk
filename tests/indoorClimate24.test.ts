import { it, expect } from 'vitest';
import { newHomestead } from '../src/recovery/sim/homestead';
import { preset, type StudioHouse } from '../src/recovery/sim/studio';
import { controls, validRunoff } from '../src/recovery/sim/homeWater';
import { ageFurniture, sealFurniture, remapCare, service } from '../src/recovery/sim/furnitureCare';
import { tickAir, ventilation, validAir, freshAir } from '../src/recovery/sim/indoorClimate';
const dry = { rain: 0, wind: 0.4 };
function setup() {
  const h = newHomestead(),
    s: StudioHouse = {
      id: 1,
      at: { x: 45, y: 0.18, z: 4, turn: 1 },
      design: { ...preset(), width: 7, depth: 5, windows: 2, floors: 2 },
      stairs: 1,
      items: [
        { kind: 'bed', x: 0, z: 0, level: 0, turn: 0 },
        { kind: 'stove', level: 1, x: -1, z: 0, turn: 0 },
      ],
    };
  h.studios = [s];
  const r = controls(s);
  r.air = [freshAir(), freshAir()];
  return { h, s, r };
}
it('tracks stove, night cooling, opposite openings and wet floor by storey', () => {
  const { s, r } = setup();
  r.pools.w0 = 410;
  r.modes.d0 = r.modes.w0 = 'open';
  expect(ventilation(s, 0).cross).toBe(true);
  for (let i = 0; i < 160; i++) tickAir(s, dry);
  const [a, b] = r.air!;
  expect(a.rh).toBeGreaterThan(b.rh);
  expect(b.temp).toBeGreaterThan(a.temp);
  const temp = b.temp;
  for (let i = 0; i < 160; i++) tickAir(s, { ...dry, phase: 2 });
  expect(b.temp).toBeLessThan(temp);
});
it('runs automatic ventilation only with drier air, accelerates drying on override', () => {
  const { s, r } = setup();
  const a = r.air![0];
  a.rh = 780;
  a.fan = 'auto';
  tickAir(s, dry);
  expect(ventilation(s, 0).fan).toBe(true);
  tickAir(s, { rain: 1, wind: 0.4 });
  expect(ventilation(s, 0).fan).toBe(false);
  r.care = { 0: { damp: 50, wear: 0, stain: true } };
  a.fan = 'on';
  ageFurniture(s);
  expect(r.care[0].damp).toBe(49);
  a.rh = 520;
  ageFurniture(s);
  expect(r.care[0].damp).toBe(47);
  a.rh = 1001;
  expect(validAir(s)).toBe(false);
});
it('preflights both materials and preserves the quarter rate across save, repacking and repair', () => {
  const { s, r, h } = setup();
  h.cargo.metal = h.cargo.wood = 0;
  h.locker = { wood: 2 };
  const old = structuredClone(h);
  expect(sealFurniture(h, s, 0)).toContain('需要');
  expect(h).toEqual(old);
  h.locker.metal = 1;
  expect(sealFurniture(h, s, 0)).toContain('防潮完成');
  sealFurniture(h, s, 0);
  expect(h.locker).toEqual({ wood: 1 });
  expect(h.ledger.seals).toBe(1);
  r.film = { '0:0:0': 30 };
  for (let i = 0; i < 43; i++) ageFurniture(s);
  expect(r.care![0]).toEqual({ damp: 10, stain: false, wear: 0, seal: 3 });
  const copy = structuredClone(s);
  ageFurniture(copy);
  expect(copy.rain!.care![0].damp).toBe(11);
  delete r.film;
  const layout = s.items;
  remapCare(s, []);
  s.items = [];
  for (let i = 0; i < 20; i++) ageFurniture(s);
  remapCare(s, layout);
  s.items = layout;
  expect(r.care![0].seal).toBe(3);
  r.care![0].wear = 75;
  service(h, s, 0);
  expect(r.care![0].wear).toBe(0);
  expect(r.care![0].seal).toBe(3);
  expect(validRunoff(h, 0)).toBe(true);
  h.ledger.seals = 0;
  expect(validRunoff(h, 0)).toBe(false);
});
it('never coats soaked furniture and rejects invalid seal remainders', () => {
  const { s, r, h } = setup();
  r.film = { '0:0:0': 18 };
  expect(sealFurniture(h, s, 0)).toContain('排水');
  delete r.film;
  r.care = { 0: { damp: 0, stain: false, wear: 0, seal: 4 } };
  h.ledger.seals = 1;
  expect(validRunoff(h, 0)).toBe(false);
});
