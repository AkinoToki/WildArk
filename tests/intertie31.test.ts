import { it, expect } from 'vitest';
import { newHomestead } from '../src/recovery/sim/homestead';
import { preset, type StudioHouse } from '../src/recovery/sim/studio';
import { validRunoff, tickRunoff, remapWater } from '../src/recovery/sim/homeWater';
import { balanced, exchange, cycleLink } from '../src/recovery/sim/intertie';
import { valve } from '../src/recovery/sim/pipeGuard';
import {
  createFactoryState,
  deployTwinLines,
  verifyFactoryConservation,
  isValidFactory,
} from '../src/recovery/sim/factory';
function setup() {
  const h = newHomestead();
  const room = (id: number): StudioHouse => ({
    id,
    design: { ...preset(), width: 8, depth: 6 },
    at: { x: 45 + id * 12, y: 0, z: 4, turn: 1 },
    items: [],
  });
  const a = room(1),
    b = room(2);
  h.studios = [a, b];
  for (const k of ['water', 'power'] as const) {
    cycleLink(a, k);
    cycleLink(a, k);
    cycleLink(b, k);
  }
  const r = a.rain!,
    p = r.plant!,
    z = b.rain!;
  p.charge = p.produced = 24000;
  r.gutter = true;
  for (let i = 0; i < 130; i++) tickRunoff(h, { rain: 1, wind: 0 });
  return { h, a, b, r, z, p };
}
it('routes once per tick, honours water isolation and preserves retired endpoints after demolition', () => {
  const { h, a, r, z, p } = setup();
  valve(a);
  exchange(h, undefined, 1);
  expect(z.tankMl).toBe(0);
  expect(z.plant!.charge).toBe(120);
  valve(a);
  for (let i = 2; i <= 200; i++) exchange(h, undefined, i);
  expect(r.tankMl).toBe(1000);
  expect(z.tankMl).toBe(5000);
  expect(p.charge).toBe(4800);
  expect(balanced(h)).toBe(true);
  expect(validRunoff(h, 0)).toBe(true);
  remapWater(h, a);
  h.studios!.shift();
  expect(validRunoff(h, 0)).toBe(true);
  expect(balanced(h)).toBe(true);
  z.link!.inJ++;
  expect(balanced(h)).toBe(false);
});
it('sends rain to real wash buffers, covers deficits and admits only unused factory watts', () => {
  const { h, a, r, b, z, p } = setup(),
    f = createFactoryState(true);
  deployTwinLines(f);
  cycleLink(a, 'industrial');
  cycleLink(b, 'industrial');
  cycleLink(b, 'water');
  cycleLink(b, 'water');
  cycleLink(b, 'water');
  cycleLink(b, 'power');
  cycleLink(b, 'power');
  cycleLink(b, 'power');
  f.sourceW = 14000;
  for (let i = 0; i < 135; i++) {
    const prev = p.charge;
    exchange(h, f, i);
    expect(prev - p.charge).toBe(f.intertie!.boostW / 10);
    expect(balanced(h, f)).toBe(true);
    expect(validRunoff(h, 0)).toBe(true);
    expect(isValidFactory(f, true)).toBe(true);
  }
  expect(f.intertie!.inJ).toBeGreaterThan(0);
  expect(f.intertie!.inMl).toBeGreaterThan(0);
  expect(f.intertie!.inMl + r.tankMl).toBe(6000);
  cycleLink(a, 'power');
  cycleLink(a, 'power');
  cycleLink(b, 'power');
  f.sourceW = 24000;
  for (let i = 0; i < 40; i++) {
    exchange(h, f, i);
    expect(f.allocatedW + f.intertie!.feedW).toBeLessThanOrEqual(24000);
  }
  expect(z.plant!.charge).toBeGreaterThan(0);
  expect(balanced(h, f)).toBe(true);
  expect(verifyFactoryConservation(f).ok).toBe(true);
  f.intertie!.inMl += 100;
  expect(balanced(h, f)).toBe(false);
});
