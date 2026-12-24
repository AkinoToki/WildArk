import { it, expect } from 'vitest';
import { controls, remapWater } from '../src/recovery/sim/homeWater';
import { preset, type StudioHouse } from '../src/recovery/sim/studio';
import { tickAir, validAir } from '../src/recovery/sim/indoorClimate';
import { newHomestead } from '../src/recovery/sim/homestead';
import { wellbeing, liveRest } from '../src/recovery/sim/living';
import { areas, zones } from '../src/recovery/sim/roomAir';
function room(door = false) {
  const s: StudioHouse = {
    id: 1,
    at: { x: 45, y: 0, z: 4, turn: 1 },
    design: {
      ...preset(),
      width: 7,
      depth: 5,
      roomStyles: [{ level: 0, room: 0, purpose: 'sleep' }],
      dividers: [{ level: 0, door, a: { x: 0, z: -2.5 }, b: { x: 0, z: 2.5 } }],
    },
    items: [
      { kind: 'bed', level: 0, x: -2, z: 0, turn: 0 },
      { kind: 'lamp', level: 0, x: -1, z: 1, turn: 0 },
      { kind: 'plant', level: 0, x: -1, z: -1, turn: 0 },
      { kind: 'stove', level: 0, x: 1, z: 0, turn: 0 },
    ],
  };
  const r = controls(s);
  r.film = { '0:2:0': 80, '0:3:0': 80, '0:4:0': 80, '0:5:0': 80 };
  for (let i = 0; i < 250; i++) tickAir(s, { rain: 0, wind: 0.35 });
  return { s, r, a: areas(s, 0) };
}
it('keeps heat and moisture local behind solid walls, trades through doors using both prior readings', () => {
  const { s, a } = room(),
    b = room(true).a;
  expect(a).toHaveLength(2);
  expect(zones(s.design, 0).doors).toHaveLength(0);
  expect(a[0].temp).toBeLessThan(b[0].temp);
  expect(a[0].rh).toBeLessThan(b[0].rh);
  expect(a[1].temp).toBeGreaterThan(b[1].temp);
  expect(wellbeing(s, 0, 1).wet).toBe(320);
  expect(wellbeing(s, 0, 0).wet).toBe(0);
});
it('remaps surviving climate settings and rejects wrong counts and invalid humidity', () => {
  const { s, r, a } = room(true);
  a[0].fan = 'on';
  remapWater(newHomestead(), s, { ...s.design, lighting: 1 });
  expect(validAir(s)).toBe(true);
  expect(r.areas![0][0].fan).toBe('on');
  r.areas![0][0].rh = -1;
  expect(validAir(s)).toBe(false);
  r.areas![0].pop();
  expect(validAir(s)).toBe(false);
  remapWater(newHomestead(), s, { ...s.design, dividers: [] });
  expect(r.areas).toBeUndefined();
});
it('rewards a furnished dry bedroom and reduces recovery when flooded, leaving the other room unchanged', () => {
  const { s, r } = room();
  const bed = s.items[0];
  expect(wellbeing(s, 0, 0).score).toBeGreaterThanOrEqual(85);
  expect(liveRest(s, bed)).toEqual({ hp: 3, sp: 30, bonus: true });
  const before = wellbeing(s, 0, 1);
  r.film!['0:-4:0'] = 40;
  expect(liveRest(s, bed)).toEqual({ hp: 1, sp: 15, bonus: false });
  expect(wellbeing(s, 0, 1)).toEqual(before);
});
