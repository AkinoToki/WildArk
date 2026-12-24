import { it, expect } from 'vitest';
import { preset, type StudioHouse } from '../src/recovery/sim/studio';
import { newHomestead } from '../src/recovery/sim/homestead';
import { tickRunoff, validRunoff, remapWater } from '../src/recovery/sim/homeWater';
import { connect, validWiring } from '../src/recovery/sim/houseWiring';
import { toggleFilter, toggleCollector, toggleHeat, validBath } from '../src/recovery/sim/domestic';
import { expandStorage, craftRoof, auditRoof, place, serviceLife } from '../src/recovery/sim/roofPlan';
function setup() {
  const h = newHomestead(),
    s: StudioHouse = {
      id: 1,
      at: { x: 45, y: 0, z: 4, turn: 1 },
      design: { ...preset(), seed: 2418, width: 7, depth: 5 },
      items: [{ kind: 'heater', x: 0, z: 0, level: 0, turn: 0 }],
    };
  h.studios = [s];
  h.cargo.wood = 0;
  h.cargo.metal = 0;
  h.locker = { wood: 5, metal: 4 };
  const p = connect(s);
  p.hybrid = false;
  p.solar = true;
  const r = s.rain!;
  r.gutter = true;
  const tick = (n = 1, rain = 0, phase: 0 | 1 | 2 = 0) => {
    for (let i = 0; i < n; i++) tickRunoff(h, { rain, wind: 0, phase });
  };
  toggleFilter(s);
  tick(100, 1);
  toggleFilter(s);
  p.solar = false;
  expect(craftRoof(h, s, 'collector')).toContain('完成');
  expect(place(s, 2, { x: -2, z: -1.25 })).toContain('安装');
  toggleCollector(s);
  return { s, h, p, r, tick, t: r.bath!.boiler!, v: r.bath!.thermal! };
}
it('keeps heat separate from electricity and respects night, rain, a full tank, stowage and wear', () => {
  const { s, h, p, r, tick, t, v } = setup(),
    before = p.produced;
  tick(10, 0, 2);
  expect(v.captured).toBe(0);
  tick(1, 1);
  expect(v.buffer).toBe(2);
  tick(1, 0, 1);
  expect(v.buffer).toBe(6);
  tick(1);
  expect(t.hot).toBe(5);
  expect(t.joules).toBe(0);
  tick(200);
  expect(t.hot).toBe(1000);
  expect(r.bath?.clean).toBe(1000);
  expect(v).toMatchObject({ captured: 2418, useful: 2400, spill: 18, buffer: 0 });
  expect(p.produced).toBe(before);
  expect(validRunoff(h, 0)).toBe(true);
  place(s, 2);
  tick(5);
  expect(v.captured).toBe(2418);
  place(s, 2, { x: -2, z: -1.25 });
  p.units![2].age = serviceLife;
  tick();
  expect(v.captured).toBe(2418);
  v.spill++;
  expect(validBath(s)).toBe(false);
});
it('combines solar and electric heating in integer half batches without exceeding shared storage', () => {
  const { s, h, p, tick, t, v } = setup();
  toggleHeat(s);
  p.solar = true;
  tick(67);
  expect(t.hot).toBe(1000);
  expect(t.joules + v.useful).toBe(2400);
  expect(t.joules).toBe(1596);
  expect(v.useful).toBe(804);
  expect(validRunoff(h, 0)).toBe(true);
  t.joules += 12;
  expect(validBath(s)).toBe(false);
});
it('expands usable capacity without filling it, meters surplus, and reuses modules after demolition', () => {
  const { s, h, p, tick } = setup(),
    before = p.charge;
  for (let i = 0; i < 3; i++) expect(expandStorage(h, s)).toContain('扩容');
  expect(p.charge).toBe(before);
  expect(p.capacity).toBe(60000);
  expect(expandStorage(h, s)).toContain('满级');
  expect(h.locker?.metal).toBeUndefined();
  p.solar = true;
  tick(2000);
  expect(p.charge).toBe(60000);
  expect(p.curtailed).toBeGreaterThan(0);
  expect(validWiring(s)).toBe(true);
  p.capacity++;
  expect(validWiring(s)).toBe(false);
  p.capacity--;
  expect(auditRoof(h, { ...h.cargo })).toBe(true);
  remapWater(h, s);
  h.studios = [];
  expect(h.cellStock).toBe(3);
  expect(auditRoof(h, { ...h.cargo })).toBe(true);
  const next = { ...s, rain: undefined };
  h.studios = [next];
  expect(expandStorage(h, next)).toContain('扩容');
  expect(connect(next).charge).toBe(0);
  expect(craftRoof(h, next, 'collector')).toContain('取回');
  expect(auditRoof(h, { ...h.cargo })).toBe(true);
  h.cellStock = 3;
  expect(auditRoof(h, { ...h.cargo })).toBe(false);
});
