import { it, expect } from 'vitest';
import { connect, toggleWiring } from '../src/recovery/sim/houseWiring';
import { configure, crossing, shutter, validAir, climateReading } from '../src/recovery/sim/indoorClimate';
import { areas } from '../src/recovery/sim/roomAir';
import { newHomestead } from '../src/recovery/sim/homestead';
import { tickRunoff } from '../src/recovery/sim/homeWater';
import { preset, type StudioHouse } from '../src/recovery/sim/studio';
function setup() {
  const h = newHomestead(),
    s: StudioHouse = {
      id: 1,
      at: { x: 45, y: 0, z: 4, turn: 1 },
      design: {
        ...preset(),
        width: 7,
        depth: 5,
        dividers: [{ level: 0, a: { x: 0, z: -2.5 }, b: { x: 0, z: 2.5 }, door: true }],
      },
      items: [],
    };
  h.studios = [s];
  const p = connect(s);
  p.wind = true;
  p.hybrid = false;
  const tick = (n = 1) => {
    for (let i = 0; i < n; i++) tickRunoff(h, { phase: 2, wind: 1, rain: 1 });
  };
  tick(30);
  return { s, p, a: areas(s, 0), tick };
}
it('insulates the envelope and only cuts adjoining air exchange while the automatic partition is closed', () => {
  const { s, tick, a } = setup();
  configure(s, 0, 0, 'sealed');
  configure(s, 0, 0, 'insulated');
  tick(100);
  expect(a[0].temp).toBeGreaterThan(a[1].temp);
  expect(shutter(s, 0, 0)).toBe('closed');
  crossing(s, 0, { x: 0, z: 0.1 });
  expect(shutter(s, 0, 0)).toBe('open');
  expect(shutter(structuredClone(s), 0, 0)).toBe('closed');
});
it('conditions a humid room only when powered and keeps settings through a reload', () => {
  const { s, p, a, tick } = setup();
  configure(s, 0, 0, 'condition');
  a[0].rh = 870;
  tick();
  expect(p.used).toBe(21);
  expect(a[0].rh).toBe(858);
  tick(80);
  expect(a[0].rh).toBeLessThanOrEqual(565);
  expect(a[0].temp).toBeGreaterThan(a[1].temp);
  expect(validAir(structuredClone(s))).toBe(true);
  toggleWiring(s, 0);
  s.rain!.modes.w0 = 'open';
  const used = p.used;
  tick(70);
  expect(p.used).toBe(used);
  expect(climateReading(a[0])?.paid).toBe(false);
  expect(a[0].rh).toBeGreaterThan(565);
  Object.assign(a[0], { condition: 'invalid' });
  expect(validAir(s)).toBe(false);
});
