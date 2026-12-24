import { expect, it, vi } from 'vitest';
import { Group, Vector3 } from 'three';
import { living, restRate } from '../src/recovery/sim/living';
import { assignPurpose } from '../src/recovery/sim/roomStyles';
import { HomeRest } from '../src/recovery/world/HomeRest';
import { preset, type StudioHouse, type Furnishing } from '../src/recovery/sim/studio';
const bed: Furnishing = { kind: 'bed', level: 0, x: -2, z: 0, turn: 0 };
const lamp: Furnishing = { ...bed, kind: 'lamp', x: -1 };
const plant: Furnishing = { ...bed, kind: 'plant', z: -1.75 };
const house: StudioHouse = {
  id: 1,
  at: { x: 0, y: 0, z: 0, turn: 0 },
  design: assignPurpose(preset(), 0, 0, 'sleep'),
  items: [bed, lamp, plant],
};
it('keeps the standard bed rate unless all three conditions are met in this room', () => {
  expect(restRate(house, bed)).toEqual({ hp: 2, sp: 25, bonus: true });
  expect(restRate({ ...house, items: [bed, lamp] }, bed).bonus).toBe(false);
  expect(restRate({ ...house, items: [bed, { ...lamp, on: false }, plant] }, bed)).toEqual({
    hp: 1,
    sp: 20,
    bonus: false,
  });
  const next = {
    ...house,
    design: {
      ...house.design,
      dividers: [{ a: { x: 0, z: -2.5 }, b: { x: 0, z: 2.5 }, level: 0, door: true }],
    },
    items: [bed, lamp, { ...plant, x: 1 }],
  };
  expect(living(next, 0, 0).comfort).toBe(0);
  expect(living(next, 0, 1).illumination).toBe(0);
  expect(restRate({ ...house, items: [bed, lamp, { ...plant, level: 1 }] }, bed).bonus).toBe(false);
});
it('consumes complete seconds only, clamps recovery and cannot revive a fallen resident', () => {
  const refillAll = vi.fn();
  const player = {
    group: new Group(),
    hp: 5,
    maxHp: 10,
    position: new Vector3(),
    locomotion: 'grounded',
    damage: { immunity: 0 },
    castTimer: 0,
    energy: { refillAll },
  };
  const rest = new HomeRest(house, bed, player as unknown as ConstructorParameters<typeof HomeRest>[2], 1);
  rest.recover(10);
  expect(player.hp).toBe(5);
  rest.recover(11);
  rest.recover(11);
  expect(player.hp).toBe(7);
  expect(refillAll).toHaveBeenCalledTimes(1);
  expect(refillAll).toHaveBeenCalledWith(25);
  rest.recover(32);
  expect(player.hp).toBe(10);
  player.hp = 0;
  rest.recover(61);
  expect(player.hp).toBe(0);
});
it('applies a seated bonus to a furnished lounge but never to an unassigned chair', () => {
  const seat = { ...bed, kind: 'sofa' as const };
  const items = [seat, lamp, { ...bed, kind: 'rug' as const }, { ...bed, kind: 'table' as const }];
  expect(restRate({ items, design: assignPurpose(preset(), 0, 0, 'lounge') }, seat)).toEqual({
    hp: 0,
    sp: 5,
    bonus: true,
  });
  expect(restRate({ items, design: preset() }, seat)).toEqual({ hp: 0, sp: 0, bonus: false });
});
