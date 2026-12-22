import type { SupplyRoute } from './distributionTypes';
import type { FactoryState } from './factory';
import { TICK_MS } from './types';

const windowTicks = 60_000 / TICK_MS;
type Sample = { ore: number; used: number; metal: number; brick: number };
type Window = { history: Sample[]; next: number };

// Observations are deliberately outside the deterministic save. A new world or
// an imported snapshot starts its own measurement period, even at the same tick.
const production = new WeakMap<FactoryState, Window>();
const arrivals = new WeakMap<SupplyRoute, { tick: number; amount: number }[]>();

export function sampleProduction(f: FactoryState) {
  let w = production.get(f);
  if (!w) {
    w = { history: [], next: 0 };
    production.set(f, w);
  }
  const v = w.history[w.next] ??= { ore: 0, used: 0, metal: 0, brick: 0 };
  v.ore = f.stats.extractedOre;
  v.used = f.stats.crushedSand / 2;
  v.metal = f.stats.smeltedIngots - f.stats.collectedIngots;
  v.brick = f.stats.pressedBricks - f.stats.collectedBricks;
  w.next = (w.next + 1) % windowTicks;
}

export function recentProduction(f: FactoryState) {
  const w = production.get(f);
  if (!w) return;
  const start = w.history[w.next] ?? w.history[0];
  const ore = f.stats.extractedOre - start.ore;
  const used = f.stats.crushedSand / 2 - start.used;
  return {
    seconds: w.history.length * TICK_MS / 1000, ore, used, net: ore - used,
    ingots: f.stats.smeltedIngots - f.stats.collectedIngots - start.metal,
    bricks: f.stats.pressedBricks - f.stats.collectedBricks - start.brick,
  };
}

export function recordArrival(r: SupplyRoute, tick: number, amount: number) {
  const log = arrivals.get(r) ?? [];
  while (log.length && tick - log[0].tick >= windowTicks) log.shift();
  log.push({ tick, amount });
  arrivals.set(r, log);
}

export function recentArrivals(r: SupplyRoute, tick: number) {
  return arrivals.get(r)?.reduce((n, e) => n + (tick - e.tick < windowTicks ? e.amount : 0), 0) ?? 0;
}

export function retainArrivals(old: SupplyRoute, next: SupplyRoute) {
  const log = arrivals.get(old);
  if (log) arrivals.set(next, log);
}
