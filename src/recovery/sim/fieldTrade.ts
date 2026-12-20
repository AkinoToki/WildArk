import { consumeEcologyStock } from './ecology';
import { consumeIndustrialStock } from './engine';
import { replenishFactorySeam } from './factory';
import { acceptTransfer, type Transfer, describe, exchangeRates } from './homestead';
import type { RecoverySnapshot, Vec3Like } from './types';

export function byFactory(p: Vec3Like) {
  return p.x >= 35 && p.x <= 56 && p.z >= -15 && p.z <= 4 && p.y >= -0.25 && p.y < 2.5;
}

/** The backpack can carry ore home, but only a real visit to the yard unloads it. */
export function deliverOre(state: RecoverySnapshot, feet: Vec3Like) {
  const h = state.homestead,
    f = state.factory;
  if (!byFactory(feet)) return '带回 07 号站洗矿场再装填';
  if (!h || !f?.unlocked) return '首泵通水后可补充矿带';
  if (!h.cargo.ore) return '可在旧城或逐云台地找到矿料';
  const amount = replenishFactorySeam(f, h.cargo.ore);
  if (!amount) return '支线矿带已满，先在检修台切换支线开采';
  f.seamMode = 'branch';
  h.ledger.sentOre += amount;
  h.cargo.ore -= amount;
  return '装入 ' + amount + ' 份矿料，已切换到支线';
}
export function transfer(state: RecoverySnapshot, item: Transfer) {
  if (!state.homestead || !state.rewards.firstIrrigation) return '通水后可使用检修院库存';
  const moved =
    item === 'fe' || item === 'roadBrick'
      ? consumeIndustrialStock(state, item)
      : consumeEcologyStock(state, item);
  if (!moved) return item === 'wood' || item === 'grain' ? '林田库存不足' : '请先领取工业成品';
  acceptTransfer(state.homestead, item);
  return '已装入行囊 · ' + describe(exchangeRates[item]);
}
