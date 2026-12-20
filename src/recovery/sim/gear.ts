import specs from '../../../data/recovery/equipment.json';
import { shortages, supplies, type HomesteadState, type Cargo } from './homestead';

export type GearId = keyof typeof specs;
export const slots = { scope: '观测', tool: '工具', travel: '行装' };
export type Slot = keyof typeof slots;
export const equipment = specs as Record<
  GearId,
  {
    slot: Slot;
    name: string;
    series: string;
    color: string;
    cost: Partial<Cargo>;
    effect: string;
    hint: string;
  }
>;
export const gearIds = Object.keys(specs) as GearId[];
export interface GearState {
  crafted: GearId[];
  slots: Partial<Record<Slot, GearId>>;
  bonusWood: number;
}
export const owned = (h: HomesteadState, id: GearId) =>
  Object.keys(equipment[id].cost).length === 0 || !!h.gear?.crafted.includes(id);
export function hasGear(h: HomesteadState | undefined, id: string) {
  return !!h?.gear && gearIds.includes(id as GearId) && h.gear.slots[equipment[id as GearId].slot] === id;
}
export function toggleGear(h: HomesteadState, id: GearId) {
  if (!gearIds.includes(id)) return '未识别的装备';
  const item = equipment[id];
  const missing = !owned(h, id) && shortages(h.cargo, item.cost);
  if (missing) return '材料不足 · ' + missing;
  const g: GearState = (h.gear ??= { crafted: [], slots: {}, bonusWood: 0 });
  if (g.slots[item.slot] === id) {
    delete g.slots[item.slot];
    return '卸下 · ' + item.name;
  }
  const craft = !owned(h, id);
  if (craft) {
    for (const k of supplies) h.cargo[k] -= item.cost[k] ?? 0;
    g.crafted.push(id);
  }
  g.slots[item.slot] = id;
  return (craft ? '合成并装备 · ' : '装备 · ') + item.name;
}

export function validateGear(h: HomesteadState, expected: Cargo) {
  const g = h.gear;
  if (g === undefined) return true;
  if (
    !g ||
    !Array.isArray(g.crafted) ||
    g.crafted.length > gearIds.length ||
    new Set(g.crafted).size !== g.crafted.length ||
    !g.slots ||
    typeof g.slots !== 'object' ||
    Array.isArray(g.slots) ||
    !Number.isSafeInteger(g.bonusWood) ||
    g.bonusWood < 0 ||
    g.bonusWood > h.ledger.prunings ||
    (g.bonusWood > 0 && !g.crafted.includes('shears'))
  )
    return false;
  for (const id of g.crafted) {
    if (!gearIds.includes(id) || !Object.keys(equipment[id].cost).length) return false;
    for (const k of supplies) expected[k] -= equipment[id].cost[k] ?? 0;
  }
  expected.wood += g.bonusWood;
  return Object.entries(g.slots).every(
    ([slot, id]) => gearIds.includes(id) && equipment[id].slot === slot && owned(h, id),
  );
}
