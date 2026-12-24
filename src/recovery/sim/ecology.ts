import { payKitchen } from './kitchen';
import data from '../../../data/recovery/ecology.json';
import { countInInventory, hasItems, removeItemsAtomic } from './inventory';
import { TICK_MS, type RecoverySnapshot, type SeedbedState } from './types';

export const ECOLOGY_CONFIG = data;
const { field: crop, maple: tree, apiary: bees, kitchen, spring } = ECOLOGY_CONFIG;

export type EcologyAction =
  | 'plant' | 'water' | 'refillWater' | 'compost' | 'compostWood' | 'harvest'
  | 'buildApiary' | 'collectHoney'
  | 'tapMaple' | 'collectSap' | 'fellMaple' | 'replantMaple'
  | 'cook' | 'eat';

export interface EcologyResult {
  ok: boolean;
  message: string;
}

export const TRANSFERABLE_STOCK = ['wood', 'residue', 'grain', 'ration', 'honey', 'sapMl'] as const;
export type TransferableStock = typeof TRANSFERABLE_STOCK[number];

export interface EcologyState {
  pantry?: import('./kitchen').Pantry;
  version: number;
  field: {
    stage: 'empty' | 'growing' | 'bloom' | 'mature';
    growthTicks: number;
    moistureMl: number;
    compostTicks: number;
    compostedGrowthTicks: number;
    pollinationTicks: number;
  };
  maple: {
    stage: 'mature' | 'felled' | 'growing';
    growthTicks: number;
    tapped: boolean;
    sapMl: number;
  };
  apiary: { built: boolean; honey: number; forageTicks: number };
  stock: Record<TransferableStock | 'seed' | 'mapleSeed', number>;
  refillTicks: number;
  buffTicks: number;
  ledger: {
    seedBagsOpened: number;
    planted: number;
    harvested: number;
    thrivingHarvests: number;
    pollinatedHarvests: number;
    composted: number;
    woodComposted: number;
    waterUsedMl: number;
    springRefilledMl: number;
    honeyMade: number;
    sapProducedMl: number;
    felled: number;
    replanted: number;
    cooked: number;
    lockerGrain?: number;
    rationsUsed: number;
    transferred?: Partial<Record<TransferableStock, number>>;
  };
}

export function createEcologyState(): EcologyState {
  return {
    version: data.version,
    field: {
      stage: 'empty', growthTicks: 0, moistureMl: 0, compostTicks: 0,
      compostedGrowthTicks: 0, pollinationTicks: 0,
    },
    maple: { stage: 'mature', growthTicks: 0, tapped: false, sapMl: 0 },
    apiary: { built: false, honey: 0, forageTicks: 0 },
    stock: {
      seed: 0, grain: 0, residue: crop.starterResidue, sapMl: 0, honey: 0,
      wood: 0, mapleSeed: 0, ration: 0,
    },
    refillTicks: 0,
    buffTicks: 0,
    ledger: {
      seedBagsOpened: 0, planted: 0, harvested: 0, thrivingHarvests: 0, pollinatedHarvests: 0,
      composted: 0, woodComposted: 0, waterUsedMl: 0, springRefilledMl: 0, honeyMade: 0,
      sapProducedMl: 0, felled: 0, replanted: 0, cooked: 0, rationsUsed: 0,
    },
  };
}

/** Transfers to a different activity are distinct from compost, meals or sprint use.
 * The caller advances revision once for the entire transaction. */
export function consumeEcologyStock(
  state: RecoverySnapshot,
  item: TransferableStock,
  qty = 1
): boolean {
  const ecology = state.ecology;
  if (!ecology || !state.rewards.firstIrrigation || !TRANSFERABLE_STOCK.includes(item) ||
      !Number.isSafeInteger(qty) || qty <= 0 || ecology.stock[item] < qty) return false;
  const transferred = ecology.ledger.transferred ??= {};
  ecology.stock[item] -= qty;
  transferred[item] = (transferred[item] ?? 0) + qty;
  return true;
}

export function computeSeedbedStage(waterMl: number, capacityMl: number): SeedbedState['stage'] {
  if (waterMl >= capacityMl) return 3;
  if (waterMl >= 6000) return 2;
  if (waterMl >= 2500) return 1;
  return 0;
}

function result(ok: boolean, success: string, failure: string): EcologyResult {
  return { ok, message: ok ? success : failure };
}

/** Read-only check shared by button availability, hints and the actual transaction. */
export function checkEcologyAction(state: RecoverySnapshot, action: EcologyAction): EcologyResult {
  if (!state.rewards.firstIrrigation || !state.ecology) {
    return { ok: false, message: '先完成苗床首次通水，才能复种林田' };
  }
  const { field, maple, apiary, stock, refillTicks, buffTicks } = state.ecology;
  switch (action) {
    case 'plant':
      if (field.stage !== 'empty') return { ok: false, message: '田里已有作物，成熟后先收割' };
      return result(stock.seed > 0 || countInInventory(state.bag, 'flowerSeedBag') > 0,
        '已播下谷物与供蜂采蜜的花带', '背包里没有起始花种袋，检查检修区回收箱');
    case 'water':
      if (state.seedbed.waterMl < crop.waterDoseMl) {
        return { ok: false, message: '苗床蓄水不足，检查水箱、电池和水泵' };
      }
      return result(field.moistureMl <= crop.moistureCapMl - crop.waterDoseMl,
        '已引苗床水灌溉田地', '田里水分充足，等作物吸水后再灌溉');
    case 'refillWater':
      if (refillTicks > 0) return { ok: false, message: '正在从地下泉眼取水' };
      return result(state.tank.capacityMl - state.tank.waterMl >= spring.refillMl,
        `开始从地下泉眼取水，水箱将收到 ${spring.refillMl / 1000} L`, '水箱存水充足，等水泵送水后再取水');
    case 'compost':
    case 'compostWood':
      if (field.compostTicks > 0) return { ok: false, message: '田中堆肥尚未用完' };
      return action === 'compost'
        ? result(stock.residue > 0, '已用落叶或残茬给田地堆肥', '缺少堆肥残茬，收割作物可以补充')
        : result(stock.wood > 0, '已把木料碎屑铺成缓释堆肥', '缺少木料，可伐取成熟枫树');
    case 'harvest':
      return result(field.stage === 'mature', '已收割谷物、留种和残茬', '等田里的作物成熟后收割');
    case 'buildApiary':
      if (apiary.built) return { ok: false, message: '砖基蜂箱已建成' };
      return result(hasItems(state.bag, bees.buildCost),
        '已用铁锭和尾料路基砖建成蜂箱，花期授粉与产蜜增加',
        `背包需要 ${bees.buildCost.fe} 铁锭和 ${bees.buildCost.roadBrick} 尾料路基砖，可领取洗矿线成品`);
    case 'collectHoney':
      return result(apiary.honey > 0, '已取蜜入库', '要等田间开花、野蜂或蜂箱酿出蜜');
    case 'tapMaple':
      if (maple.tapped) return { ok: false, message: '取汁管已经装好，等树液流入收集桶' };
      return result(maple.stage === 'mature', '已在成熟枫树上装好取汁管', '先等枫树长成');
    case 'collectSap':
      return result(maple.sapMl > 0, '已将枫汁倒入厨房储罐', '枫汁桶还空着，等取汁管流出枫汁');
    case 'fellMaple':
      return result(maple.stage === 'mature', '已收取木料、枫种和桶中的枫汁', '只有成熟的枫树可采伐');
    case 'replantMaple':
      return result(maple.stage === 'felled' && stock.mapleSeed > 0,
        '已补种枫苗', '采伐成熟枫树后可用留下的枫种补种');
    case 'cook':
      return result(stock.grain + (state.homestead?.locker?.grain ?? 0) >= kitchen.grain && stock.sapMl >= kitchen.sapMl && stock.honey >= kitchen.honey,
        '已用谷物、枫汁和蜂蜜制成 1 份行粮',
        `每份行粮需要 ${kitchen.grain} 谷物、${kitchen.sapMl} mL 枫汁和 ${kitchen.honey} 蜂蜜`);
    case 'eat':
      if (buffTicks > 0) return { ok: false, message: '行粮效果仍在持续' };
      return result(stock.ration > 0, `已食用 1 份行粮，获得 ${kitchen.buffTicks * TICK_MS / 1000} 秒行进增益`, '厨房里没有可用的行粮');
    default:
      return { ok: false, message: '未知的林田操作' };
  }
}

export function applyEcologyAction(state: RecoverySnapshot, action: EcologyAction): EcologyResult {
  const check = checkEcologyAction(state, action);
  const ecology = state.ecology;
  if (!check.ok || !ecology) return check;
  const { field, maple, apiary, stock, ledger } = ecology;
  const { consumed } = state.ledger;
  switch (action) {
    case 'plant':
      if (!stock.seed) {
        removeItemsAtomic(state.bag, { flowerSeedBag: 1 });
        consumed.flowerSeedBag = (consumed.flowerSeedBag ?? 0) + 1;
        ledger.seedBagsOpened++;
        stock.seed += crop.starterSeedCount;
      }
      stock.seed--;
      ledger.planted++;
      field.stage = 'growing';
      break;
    case 'water':
      state.seedbed.waterMl -= crop.waterDoseMl;
      state.seedbed.stage = computeSeedbedStage(state.seedbed.waterMl, state.seedbed.capacityMl);
      field.moistureMl += crop.waterDoseMl;
      break;
    case 'refillWater':
      ecology.refillTicks = spring.refillTicks;
      break;
    case 'compost':
      stock.residue--;
      ledger.composted++;
      field.compostTicks = crop.compostTicks;
      break;
    case 'compostWood':
      stock.wood--;
      ledger.woodComposted++;
      field.compostTicks = crop.woodCompostTicks;
      break;
    case 'harvest':
      harvest(ecology);
      break;
    case 'buildApiary':
      removeItemsAtomic(state.bag, bees.buildCost);
      for (const [item, count] of Object.entries(bees.buildCost)) {
        consumed[item] = (consumed[item] ?? 0) + count;
      }
      apiary.built = true;
      apiary.forageTicks = 0;
      break;
    case 'collectHoney':
      stock.honey += apiary.honey;
      apiary.honey = 0;
      break;
    case 'tapMaple':
      maple.tapped = true;
      break;
    case 'collectSap':
      stock.sapMl += maple.sapMl;
      maple.sapMl = 0;
      break;
    case 'fellMaple':
      stock.sapMl += maple.sapMl;
      stock.wood += tree.woodPerTree;
      stock.mapleSeed++;
      ledger.felled++;
      maple.stage = 'felled';
      maple.tapped = false;
      maple.sapMl = 0;
      break;
    case 'replantMaple':
      stock.mapleSeed--;
      ledger.replanted++;
      maple.stage = 'growing';
      maple.growthTicks = 0;
      break;
    case 'cook':
      payKitchen(ecology,state.homestead,kitchen);
      stock.ration++;
      ledger.cooked++;
      break;
    case 'eat':
      stock.ration--;
      ledger.rationsUsed++;
      ecology.buffTicks = kitchen.buffTicks;
      break;
  }
  state.header.revision++;
  return check;
}

function harvest({ field, apiary, stock, ledger }: EcologyState): void {
  ledger.harvested++;
  stock.grain += crop.grainPerHarvest;
  stock.seed++;
  stock.residue++;
  if (field.compostedGrowthTicks >= crop.thrivingTicks) {
    ledger.thrivingHarvests++;
    stock.grain += crop.thrivingGrainBonus;
    stock.seed++;
  }
  if (field.pollinationTicks >= crop.pollinationBonusTicks) {
    ledger.pollinatedHarvests++;
    stock.grain += crop.pollinationGrainBonus;
  }
  // Moisture and any unused compost stay with the soil for the next crop.
  field.stage = 'empty';
  field.growthTicks = 0;
  field.compostedGrowthTicks = 0;
  field.pollinationTicks = 0;
  apiary.forageTicks = 0;
}

export function cropStage(ticks: number): EcologyState['field']['stage'] {
  if (ticks >= crop.growthTicks) return 'mature';
  if (ticks >= crop.bloomStartTick && ticks < crop.bloomEndTick) return 'bloom';
  return 'growing';
}

function canGrow(field: EcologyState['field']): boolean {
  return (field.stage === 'growing' || field.stage === 'bloom') && field.moistureMl >= crop.waterPerTickMl;
}

/** Only live timers or resource production require periodic saves. */
export function isEcologyActive(ecology?: EcologyState): boolean {
  if (!ecology) return false;
  const { field, maple, buffTicks, refillTicks } = ecology;
  return buffTicks > 0 || refillTicks > 0 || canGrow(field) || maple.stage === 'growing' ||
    (maple.tapped && maple.sapMl < tree.sapCapMl);
}

function growCrop({ field, apiary, ledger }: EcologyState): void {
  if (!canGrow(field)) return;
  field.moistureMl -= crop.waterPerTickMl;
  ledger.waterUsedMl += crop.waterPerTickMl;
  if (field.compostTicks > 0) {
    field.compostTicks--;
    field.compostedGrowthTicks++;
  }
  // The flowering interval is [bloomStartTick, bloomEndTick) in hydrated steps.
  if (field.stage === 'bloom') {
    field.pollinationTicks += apiary.built ? 2 : 1;
    if (apiary.honey < bees.honeyCap) {
      apiary.forageTicks++;
      if (apiary.forageTicks === (apiary.built ? bees.apiaryHoneyTicks : bees.wildHoneyTicks)) {
        apiary.honey++;
        apiary.forageTicks = 0;
        ledger.honeyMade++;
      }
    }
  }
  field.growthTicks++;
  field.stage = cropStage(field.growthTicks);
}

export function stepEcology(state: RecoverySnapshot): void {
  const ecology = state.ecology;
  if (!ecology) return;
  const { maple, ledger } = ecology;
  if (ecology.buffTicks > 0) ecology.buffTicks--;
  if (ecology.refillTicks > 0) {
    ecology.refillTicks--;
    if (ecology.refillTicks === 0) {
      state.tank.waterMl += spring.refillMl;
      ledger.springRefilledMl += spring.refillMl;
    }
  }
  growCrop(ecology);
  if (maple.stage === 'growing') {
    maple.growthTicks++;
    if (maple.growthTicks === tree.growthTicks) {
      maple.stage = 'mature';
      maple.growthTicks = 0;
    }
  }
  if (maple.tapped) {
    const amount = Math.min(tree.sapPerTickMl, tree.sapCapMl - maple.sapMl);
    maple.sapMl += amount;
    ledger.sapProducedMl += amount;
  }
}
