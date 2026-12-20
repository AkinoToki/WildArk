import { expect, it } from 'vitest';
import { createIrrigatedTrial } from '../src/recovery/storage/store';
import { loadoutCards } from '../src/recovery/view/Loadout';
import { newHomestead, place, pack, tickHomestead } from '../src/recovery/sim/homestead';
import { toggleGear } from '../src/recovery/sim/gear';
import { countInInventory } from '../src/recovery/sim/inventory';

it('keeps the pack read-only and distinguishes field cargo from service inventory', () => {
  const s = createIrrigatedTrial(),
    h = (s.homestead = newHomestead());
  const before = structuredClone(s);
  expect(loadoutCards('cargo', h, s).map((card) => card.id)).toEqual([...Object.keys(h.cargo), 'water']);
  const yard = loadoutCards('service', h, s);
  expect(yard.length).toBeGreaterThan(0);
  for (const c of yard)
    expect(c.count).toBe('×' + countInInventory(s.bag, c.id as Parameters<typeof countInInventory>[1]));
  expect(loadoutCards('gear', h, s)).toHaveLength(6);
  expect(loadoutCards('packed', h, s)).toHaveLength(0);
  expect(s).toEqual(before);
});

it('shows a packed cistern with its water, and withdraws it once at no new cost', () => {
  const s = createIrrigatedTrial(),
    h = (s.homestead = newHomestead());
  const at = { x: 60, y: 0, z: 27, turn: 0 };
  expect(place(h, 'cistern', at, { ...at, z: 31 })).toBe('');
  for (let i = 0; i < 20; i++) tickHomestead(h);
  const stored = h.pieces[0].waterMl;
  expect(stored).toBeGreaterThan(0);
  expect(pack(h, 1, at)).toBe(true);
  const cost = { ...h.cargo };
  expect(loadoutCards('packed', h, s)[0]).toMatchObject({
    kind: 'cistern',
    detail: '存水 ' + stored + ' mL',
    link: 'build',
  });
  expect(place(h, 'cistern', { ...at, x: 64 }, at)).toBe('');
  expect(loadoutCards('packed', h, s)).toHaveLength(0);
  expect(h.pieces[0].waterMl).toBe(stored);
  expect(h.cargo).toEqual(cost);
});

it('previews missing ingredients and distinguishes crafting from a slot change', () => {
  const s = createIrrigatedTrial(),
    h = newHomestead();
  const relay = () => loadoutCards('gear', h, s).find((c) => c.id === 'relay')!;
  h.cargo.metal = 0;
  expect(relay().locked).toBe(true);
  expect(relay().detail).toContain('铁件');
  h.cargo.metal = 1;
  expect(relay().locked).toBe(false);
  toggleGear(h, 'relay');
  expect(relay().action).toBe('卸下装备');
  toggleGear(h, 'boots');
  expect(relay()).toMatchObject({ action: '装备', count: '可装备', locked: false });
  expect(relay().detail).toContain('越野行靴');
});
