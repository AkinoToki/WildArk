import type { NetworkPort } from './distributionTypes';
import { FACTORY_CONFIG, type FactoryState, type PlacedMachine } from './factory';
import { coordinates, traceFactory, type LineGroup } from './factoryNetwork';
import { addStock, ensureFactoryStorage, syncStock } from './factoryStock';
import { exchangeRates, type Supply } from './homestead';
import { WORLD_CONFIG, type RecoverySnapshot } from './types';

const origin = WORLD_CONFIG.yard.factoryOrigin;
const hopperCapacity = FACTORY_CONFIG.inputBatches * FACTORY_CONFIG.machines.mill.input.feOre;
const transferLimit = 10_000_000; // Homestead ledger bound, in ingots or road bricks.

export const machinePortId = (m: PlacedMachine) => `${m.kind === 'outBin' ? 'out' : 'mill'}:${m.gx}:${m.gz}`;

function blocked(s: RecoverySnapshot, m: PlacedMachine, paused: boolean) {
  if (!s.rewards.firstIrrigation || !s.factory?.unlocked) return '首泵通水后开放';
  if (paused) return '产线已暂停';
  if (!m.enabled) return '设备已停机';
}

/**
 * Older snapshots have one pooled stock. Preview the same one-time allocation
 * used by the simulation without migrating the live save on a read or refusal.
 */
function stockView(f: FactoryState) {
  if (f.storage) return f.machines;
  const preview = { ...f, machines: f.machines.map((m) => ({ ...m, stock: { ...m.stock } })) };
  ensureFactoryStorage(preview);
  return preview.machines;
}

export function industrialPorts(s: RecoverySnapshot): NetworkPort[] {
  const f = s.factory;
  if (!f?.machines.length) return [];
  const { groups, outputs } = traceFactory(f);
  const lines = new Map<PlacedMachine, LineGroup>();
  for (const line of groups) for (const m of line.members) lines.set(m, line);
  const view = stockView(f);
  const result: NetworkPort[] = [];
  for (const [index, m] of f.machines.entries()) {
    if (m.kind !== 'outBin' && m.kind !== 'mill') continue;
    const line = lines.get(m)!;
    const bin = m.kind === 'outBin';
    const cell = coordinates(m);
    const stock = view[index].stock;
    const port: NetworkPort = {
      id: machinePortId(m),
      name: line.name.endsWith(cell) ? line.name : `${line.name} · ${bin ? '成品仓' : '破碎机'} ${cell}`,
      kind: bin ? 'output' : 'mill',
      at: { x: origin.x + m.gx + 0.5, y: origin.y, z: origin.z + m.gz + 0.5 },
      stock: bin
        ? {
            metal: (stock?.fe ?? 0) * exchangeRates.fe.metal,
            brick: (stock?.roadBrick ?? 0) * exchangeRates.roadBrick.brick,
          }
        : { ore: stock?.feOre ?? 0 },
    };
    const reason = blocked(s, m, line.paused);
    if (reason) port.blocked = reason;
    if (bin && (stock?.fe ?? 0) + (stock?.roadBrick ?? 0) >= f.outBinCap) port.binFull = true;
    if (!bin) {
      if (m.status === 'STARVED' && !stock?.feOre && !m.inProgress) port.starved = true;
      const waiting = s.homestead?.distribution?.stores[port.id]?.ore ?? 0;
      // Follow the actual outgoing belts. Parallel branches in the same
      // plant group need not feed the same washer or finished goods bin.
      const wash = outputs.get(m), furnace = wash && outputs.get(wash);
      const out = furnace && outputs.get(furnace);
      const binStock = out && view[f.machines.indexOf(out)].stock;
      if (!wash || !furnace || !out || m.status === 'DISCONNECTED')
        port.backpressure = '产线断线 · 检查连接';
      else if ((binStock?.fe ?? 0) + (binStock?.roadBrick ?? 0) >= f.outBinCap) {
        port.backpressure = '成品仓已满 · 等待外运';
        port.fullOutput = machinePortId(out);
      }
      else if (wash.status === 'TAILINGS_FULL') port.backpressure = '尾料堵塞 · 检查尾料箱';
      else if (wash.status === 'NO_WATER') port.backpressure = '洗矿缺水 · 检查水泵';
      else if (waiting && (stock?.feOre ?? 0) >= hopperCapacity)
        port.backpressure = '料斗已满 · 待消耗收货箱';
    }
    result.push(port);
  }
  return result;
}

// Receiving crates retry every 100 ms. Resolve just the addressed socket.
// Retrace connected components only when a paused line may include this machine.
function endpointAt(s: RecoverySnapshot, kind: 'mill' | 'outBin', id: string) {
  const f = s.factory;
  if (!f) return;
  const index = f.machines.findIndex((m) => m.kind === kind && machinePortId(m) === id);
  if (index < 0) return;
  const machine = f.machines[index];
  const paused = f.machines.some((m) => m.linePaused) && traceFactory(f).paused.has(machine);
  if (blocked(s, machine, paused)) return;
  return { machine, stock: stockView(f)[index].stock };
}

function validAmount(n: number) {
  return Number.isSafeInteger(n) && n > 0;
}

/**
 * Convert directly at one physical bin. Recovery records the same collection
 * and spending as manual pickup. The route owns the resulting field supplies.
 * The caller commits the shipment and advances the world revision.
 */
export function takeOutput(s: RecoverySnapshot, id: string, item: Supply, amount: number): boolean {
  const f = s.factory,
    h = s.homestead;
  if (!f || !h || !validAmount(amount) || (item !== 'metal' && item !== 'brick')) return false;
  const key = item === 'metal' ? 'fe' : 'roadBrick';
  const units = amount / (item === 'metal' ? exchangeRates.fe.metal : exchangeRates.roadBrick.brick);
  if (!validAmount(units)) return false;
  const endpoint = endpointAt(s, 'outBin', id);
  if (!endpoint) return false;
  const available = endpoint.stock?.[key] ?? 0;
  if (!validAmount(available) || available < units) return false;

  const collected = item === 'metal' ? 'collectedIngots' : 'collectedBricks';
  const transferred = h.ledger.transfers[key];
  const produced = s.ledger.produced[key] ?? 0;
  const consumed = s.ledger.consumed[key] ?? 0;
  if (
    transferred !== (s.ledger.transferred?.[key] ?? 0) ||
    transferred + units > transferLimit ||
    ![produced, consumed, transferred, f.stats[collected]].every(
      (n) => n >= 0 && Number.isSafeInteger(n + units),
    )
  )
    return false;

  ensureFactoryStorage(f);
  addStock(endpoint.machine, key, -units);
  f.stats[collected] += units;
  s.ledger.produced[key] = produced + units;
  s.ledger.consumed[key] = consumed + units;
  (s.ledger.transferred ??= {})[key] = transferred + units;
  h.ledger.transfers[key] += units;
  syncStock(f);
  return true;
}

/**
 * Deliver into the selected hopper, leaving ore already in a batch untouched.
 * Each delivered unit enters the plant as both supplied and extracted, so it
 * never changes either seam. The caller removes only the accepted quantity.
 */
export function feedMill(s: RecoverySnapshot, id: string, amount: number): number {
  const f = s.factory,
    h = s.homestead;
  if (!f || !h || !validAmount(amount)) return 0;
  const endpoint = endpointAt(s, 'mill', id);
  if (!endpoint) return 0;
  const supplied = f.stats.replenishedOre ?? 0;
  const waiting = endpoint.stock?.feOre ?? 0;
  if (waiting < 0 || !Number.isSafeInteger(waiting) || supplied < 0 || !Number.isSafeInteger(supplied))
    return 0;
  const accepted = Math.min(amount, hopperCapacity - waiting, FACTORY_CONFIG.maxReplenishedOre - supplied);
  if (
    !validAmount(accepted) ||
    supplied !== h.ledger.sentOre ||
    !Number.isSafeInteger(f.stats.extractedOre + accepted)
  )
    return 0;

  ensureFactoryStorage(f);
  addStock(endpoint.machine, 'feOre', accepted);
  f.stats.replenishedOre = supplied + accepted;
  f.stats.extractedOre += accepted;
  h.ledger.sentOre += accepted;
  syncStock(f);
  return accepted;
}
