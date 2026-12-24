import {
  ECOLOGY_CONFIG, TRANSFERABLE_STOCK, createEcologyState, cropStage, type EcologyState,
} from './ecology';
import { RECIPE_BY_ID, type RecoverySnapshot } from './types';

const { field: crop, maple: tree, apiary: bees, kitchen, spring } = ECOLOGY_CONFIG;
import { dishes, recipes, ingredients, validPantry, type Pantry } from './kitchen';
const defaults = createEcologyState();

// Keep the products of imported counters and recipe rates within safe integer range.
function count(value: unknown, max = 2 ** 40): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= max;
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function validTransfers(value: unknown, items: readonly string[]): boolean {
  return value === undefined || (record(value) && Object.entries(value).every(
    ([key, qty]) => items.includes(key) && count(qty)
  ));
}

function bloomTicks(growthTicks: number): number {
  return Math.max(0, Math.min(growthTicks, crop.bloomEndTick) - crop.bloomStartTick);
}

export function isValidEcology(value: unknown): value is EcologyState {
  if (!record(value) || value.version !== ECOLOGY_CONFIG.version) return false;
  if (!validPantry(value.pantry as Pantry | undefined)) return false;
  const { field, apiary, maple, stock, ledger } = value;
  if (!record(field) || !record(maple) || !record(apiary) || !record(stock) || !record(ledger)) return false;
  if (
    !count(field.growthTicks, crop.growthTicks) ||
    (field.stage === 'empty' ? field.growthTicks !== 0 : field.stage !== cropStage(field.growthTicks)) ||
    !count(field.moistureMl, crop.moistureCapMl) || field.moistureMl % crop.waterPerTickMl !== 0 ||
    !count(field.compostTicks, Math.max(crop.compostTicks, crop.woodCompostTicks)) ||
    !count(field.compostedGrowthTicks, field.growthTicks) ||
    !count(field.pollinationTicks, 2 * bloomTicks(field.growthTicks))
  ) return false;

  if (
    (maple.stage !== 'mature' && maple.stage !== 'felled' && maple.stage !== 'growing') ||
    !count(maple.growthTicks, tree.growthTicks - 1) ||
    (maple.stage !== 'growing' && maple.growthTicks !== 0) ||
    typeof maple.tapped !== 'boolean' || (maple.tapped && maple.stage !== 'mature') ||
    !count(maple.sapMl, tree.sapCapMl) || maple.sapMl % tree.sapPerTickMl !== 0 ||
    (!maple.tapped && maple.sapMl !== 0)
  ) return false;

  return typeof apiary.built === 'boolean' && count(apiary.honey, bees.honeyCap) &&
    count(apiary.forageTicks, (apiary.built ? bees.apiaryHoneyTicks : bees.wildHoneyTicks) - 1) &&
    Object.keys(defaults.stock).every((key) => count(stock[key])) &&
    Object.keys(defaults.ledger).every((key) => count(ledger[key])) &&
    (ledger.lockerGrain === undefined || count(ledger.lockerGrain)) &&
    validTransfers(ledger.transferred, TRANSFERABLE_STOCK) &&
    count(value.refillTicks, spring.refillTicks) && count(value.buffTicks, kitchen.buffTicks);
}

function verifyStock({ ledger, stock, maple, apiary, pantry }: EcologyState, errors: string[]): void {
  const grain = ledger.harvested * crop.grainPerHarvest +
    ledger.thrivingHarvests * crop.thrivingGrainBonus +
    ledger.pollinatedHarvests * crop.pollinationGrainBonus;
  const expected: EcologyState['stock'] = {
    seed: ledger.seedBagsOpened * crop.starterSeedCount - ledger.planted +
      ledger.harvested + ledger.thrivingHarvests,
    grain: grain - ledger.cooked * kitchen.grain,
    residue: crop.starterResidue + ledger.harvested - ledger.composted,
    sapMl: ledger.sapProducedMl - maple.sapMl - ledger.cooked * kitchen.sapMl,
    honey: ledger.honeyMade - apiary.honey - ledger.cooked * kitchen.honey,
    wood: ledger.felled * tree.woodPerTree - ledger.woodComposted,
    mapleSeed: ledger.felled - ledger.replanted,
    ration: ledger.cooked - ledger.rationsUsed,
  };
  for (const dish of dishes) {
    const made = pantry?.[dish]?.made ?? 0;
    for (const k of ingredients) expected[k] -= recipes[dish][k] * made;
  }
  // Cabinet grain has already left the field ledger. Offset only documented cooking inputs.
  const stored=ledger.lockerGrain??0;
  if(stored>grain-expected.grain)errors.push('Excess cabinet grain charged to meals');
  expected.grain+=stored;
  for (const item of TRANSFERABLE_STOCK) expected[item] -= ledger.transferred?.[item] ?? 0;
  for (const item of Object.keys(expected) as (keyof typeof expected)[]) {
    if (stock[item] !== expected[item]) errors.push(`Ecology stock mismatch for ${item}`);
  }
}

function validGrowth({ field, ledger, apiary }: EcologyState, elapsed: number): boolean {
  const growth = ledger.harvested * crop.growthTicks + field.growthTicks;
  const compostUsed = ledger.composted * crop.compostTicks +
    ledger.woodComposted * crop.woodCompostTicks - field.compostTicks;
  const bloom = bloomTicks(field.growthTicks);
  const period = apiary.built ? bees.apiaryHoneyTicks : bees.wildHoneyTicks;
  const maxHoney = ledger.harvested * Math.floor((crop.bloomEndTick - crop.bloomStartTick) / period) +
    Math.floor(bloom / period);
  return ledger.planted === ledger.harvested + Number(field.stage !== 'empty') &&
    ledger.thrivingHarvests <= ledger.harvested && ledger.pollinatedHarvests <= ledger.harvested &&
    field.pollinationTicks >= bloom && apiary.forageTicks <= bloom &&
    (apiary.built || (ledger.pollinatedHarvests === 0 && field.pollinationTicks === bloom)) &&
    ledger.honeyMade <= maxHoney &&
    compostUsed >= ledger.thrivingHarvests * crop.thrivingTicks + field.compostedGrowthTicks &&
    compostUsed <= growth && growth <= elapsed &&
    ledger.waterUsedMl === growth * crop.waterPerTickMl &&
    (ledger.waterUsedMl + field.moistureMl) % crop.waterDoseMl === 0;
}

/** Reconcile all cumulative totals with physical stocks and actual post-irrigation ticks. */
export function verifyEcologyConservation(state: RecoverySnapshot): string[] {
  const { ecology, ledger: { consumed, granted, transferred } } = state;
  if (!validTransfers(transferred, ['fe', 'roadBrick'])) return ['Invalid industrial transfer ledger'];
  const bricks = (consumed.roadBrick ?? 0) - (transferred?.roadBrick ?? 0);
  // Pump kits are paid for when the bench commits a job. Those ingots cannot
  // also pay for an apiary or a transfer to an outlying settlement.
  const kitCost = (state.ledger.produced.kit ?? 0) * (RECIPE_BY_ID.get('kit')?.input.fe ?? 0);
  const ingots = (consumed.fe ?? 0) - (transferred?.fe ?? 0) - kitCost;
  if (ecology === undefined) {
    return consumed.flowerSeedBag || bricks || ingots
      ? ['Ecology state is missing after bag materials were consumed'] : [];
  }
  if (!isValidEcology(ecology)) return ['Ecology state has invalid fields'];
  const start = state.rewards.firstIrrigationTick;
  if (!state.rewards.firstIrrigation || !count(start, state.header.tick) || start === 0) {
    return ['Ecology state requires first irrigation'];
  }
  const errors: string[] = [];
  const elapsed = state.header.tick - start;
  const { apiary, maple, ledger, stock, buffTicks, refillTicks } = ecology;
  verifyStock(ecology, errors);
  if (!validGrowth(ecology, elapsed)) errors.push('Ecology crop growth or harvest ledger mismatch');

  const grownTrees = ledger.replanted - Number(maple.stage === 'growing');
  const growingTicks = grownTrees * tree.growthTicks + maple.growthTicks;
  if (
    stock.mapleSeed !== Number(maple.stage === 'felled') || grownTrees < 0 ||
    ledger.sapProducedMl % tree.sapPerTickMl !== 0 ||
    growingTicks + ledger.sapProducedMl / tree.sapPerTickMl > elapsed
  ) errors.push('Ecology maple growth or production ledger mismatch');

  const fillingTime = ledger.springRefilledMl / spring.refillMl * spring.refillTicks +
    (refillTicks > 0 ? spring.refillTicks - refillTicks : 0);
  if (
    ledger.springRefilledMl % spring.refillMl !== 0 || fillingTime > elapsed ||
    (refillTicks > 0 && state.tank.capacityMl - state.tank.waterMl < spring.refillMl)
  ) errors.push('Ecology spring refill ledger mismatch');

  if (
    (consumed.flowerSeedBag ?? 0) !== ledger.seedBagsOpened ||
    ledger.seedBagsOpened > (granted.flowerSeedBag ?? 0) ||
    bricks !== (apiary.built ? bees.buildCost.roadBrick : 0) ||
    ingots !== (apiary.built ? bees.buildCost.fe : 0)
  ) errors.push('Ecology bag transfer ledger mismatch');

  const buffTime = ledger.rationsUsed * kitchen.buffTicks - buffTicks;
  if (buffTime < 0 || buffTime > elapsed) errors.push('Ecology ration buff ledger mismatch');
  return errors;
}
