import { splitSupply, spendStored } from './lockerSupply';
import type { HomesteadState } from './homestead';
import recipes from '../../../data/recovery/homeMeals.json';
import ecology from '../../../data/recovery/ecology.json';
import type { RecoverySnapshot } from './types';
import type { EcologyState } from './ecology';
import type { PlayerController } from '../../player/PlayerController';

export { recipes };
export type Dish = keyof typeof recipes;
export type Pantry = Partial<Record<Dish, { made: number; served: number }>>;
export const dishes = Object.keys(recipes) as Dish[];
export const ingredients = ['grain', 'honey', 'sapMl'] as const;
const names = { grain: '谷物', honey: '蜂蜜', sapMl: '枫汁' };
type Recipe = Dish | 'ration';
export function portions(eco: EcologyState | undefined, dish: Recipe) {
  if (dish === 'ration') return eco?.stock.ration ?? 0;
  const n = eco?.pantry?.[dish];
  return n ? n.made - n.served : 0;
}
export function prerequisite(dish: Dish): Dish | undefined {
  const r = recipes[dish];
  return 'after' in r ? (r.after as Dish) : undefined;
}
export function lockedBy(eco: Pick<EcologyState, 'pantry'> | undefined, dish: Recipe) {
  const prior = dish === 'ration' ? undefined : prerequisite(dish);
  return prior && !eco?.pantry?.[prior]?.made ? prior : undefined;
}
export function recipeInfo(eco: EcologyState | undefined, dish: Recipe, h?: HomesteadState) {
  const cost = dish === 'ration' ? ecology.kitchen : recipes[dish];
  const parts = ingredients.filter((k) => cost[k] > 0);
  const bill = splitSupply(h, 'grain', cost.grain, eco?.stock.grain ?? 0);
  const missing = parts.filter((k) => (k === 'grain' ? bill.missing > 0 : (eco?.stock[k] ?? 0) < cost[k]));
  const quantities = parts
    .map(
      (k) =>
        names[k] +
        ' ' +
        (eco?.stock[k] ?? 0) +
        (k === 'grain' && bill.stored ? '+柜' + bill.stored : '') +
        '/' +
        cost[k] +
        (k === 'sapMl' ? ' mL' : ''),
    )
    .join('　');
  const effect =
    dish === 'ration'
      ? '行进增益 90 秒'
      : [
          recipes[dish].hp ? '生命 +' + recipes[dish].hp : '',
          recipes[dish].sp ? '四相技力各 +' + recipes[dish].sp : '',
        ]
          .filter(Boolean)
          .join(' · ');
  return {
    name: dish === 'ration' ? '枫蜜行粮' : recipes[dish].name,
    quantities,
    effect,
    missing,
    stored: bill.stored,
  };
}
export function validPantry(p: Pantry | undefined) {
  return (
    p === undefined ||
    (!!p &&
      typeof p === 'object' &&
      !Array.isArray(p) &&
      Object.entries(p).every(
        ([key, v]) =>
          Object.hasOwn(recipes, key) &&
          !lockedBy({ pantry: p }, key as Dish) &&
          v &&
          Object.keys(v).length === 2 &&
          Number.isSafeInteger(v.made) &&
          v.made > 0 &&
          v.made <= 2 ** 40 &&
          Number.isSafeInteger(v.served) &&
          v.served >= 0 &&
          v.served <= v.made,
      ))
  );
}
// All ingredients are checked before either inventory is changed.
export function payKitchen(
  eco: EcologyState,
  h: HomesteadState | undefined,
  cost: Pick<EcologyState['stock'], (typeof ingredients)[number]>,
) {
  const { stored, carried, missing } = splitSupply(h, 'grain', cost.grain, eco.stock.grain);
  if (missing || eco.stock.sapMl < cost.sapMl || eco.stock.honey < cost.honey)
    throw Error('Insufficient kitchen stock');
  if (stored) {
    spendStored(h!, 'grain', stored);
    eco.ledger.lockerGrain = (eco.ledger.lockerGrain ?? 0) + stored;
  }
  eco.stock.grain -= carried;
  eco.stock.sapMl -= cost.sapMl;
  eco.stock.honey -= cost.honey;
}
// The stove's power, floor, reach and occlusion are checked by homeOptions every frame.
export function simmer(s: RecoverySnapshot, dish: Dish) {
  const eco = s.ecology;
  if (!eco || !s.rewards.firstIrrigation) return { ok: false, message: '先完成苗床首次通水' };
  if (!Object.hasOwn(recipes, dish)) return { ok: false, message: '没有这份食谱' };
  const prior = lockedBy(eco, dish);
  if (prior) return { ok: false, message: '请先烹饪' + recipes[prior].name };
  const info = recipeInfo(eco, dish, s.homestead);
  if (info.missing.length)
    return { ok: false, message: '林田库缺少' + info.missing.map((k) => names[k]).join('、') };
  const first = !eco.pantry?.[dish]?.made;
  payKitchen(eco, s.homestead, recipes[dish]);
  const next = first ? dishes.find((k) => prerequisite(k) === dish) : undefined;
  const item = ((eco.pantry ??= {})[dish] ??= { made: 0, served: 0 });
  item.made++;
  s.header.revision++;
  return {
    ok: true,
    message:
      info.name +
      ' ×1 已做好' +
      (info.stored ? ' · 柜取谷物 ×' + info.stored : '') +
      (next ? ' · 解锁' + recipes[next].name : ' · 到餐桌享用'),
  };
}
type Diner = Pick<PlayerController, 'hp' | 'maxHp' | 'energy'>;
export function serve(s: RecoverySnapshot, dish: Dish, p: Diner) {
  const count = s.ecology?.pantry?.[dish];
  if (!Object.hasOwn(recipes, dish) || !count || count.served >= count.made || p.hp <= 0)
    return { ok: false, message: '没有可用的餐点' };
  const recipe = recipes[dish];
  if (!(recipe.hp && p.hp < p.maxHp) && !(recipe.sp && p.energy.needsRefill()))
    return { ok: false, message: '状态已满，餐点已保留' };
  count.served++;
  s.header.revision++;
  p.hp = Math.min(p.maxHp, p.hp + recipe.hp);
  if (recipe.sp) p.energy.refillAll(recipe.sp);
  return { ok: true, message: recipe.name + ' · ' + recipeInfo(s.ecology, dish).effect };
}
