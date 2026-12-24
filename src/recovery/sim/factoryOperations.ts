import config from '../../../data/recovery/factory.json';
import type { FactoryDiagnosis, FactoryState, MachineStatus, PlacedMachine } from './factory';
import { coordinates, traceFactory, type FactoryNetwork } from './factoryNetwork';
import { addStock, ensureFactoryStorage, syncStock } from './factoryStock';

const defs = config.machines;
const washMl = defs.wash.waterNeedMl;
const activeSeam = (f: FactoryState) =>
  f.seamMode === 'sample' ? 'sampleSeamRemaining' : 'branchIronRemaining';

function hold(m: PlacedMachine, status: MachineStatus, detail: string): false {
  m.status = status;
  m.detail = detail;
  return false;
}

function ready(f: FactoryState, m: PlacedMachine, net: FactoryNetwork): boolean {
  if (m.linePaused || net.paused.has(m)) return hold(m, 'DISABLED', '本线已暂停');
  if (!m.enabled) return hold(m, 'DISABLED', '已手动停机');
  const gap = net.gaps.get(m);
  if (gap) return hold(m, 'DISCONNECTED', gap);

  const target = net.outputs.get(m);
  const finishing = m.ticksDone + 1 === defs[m.kind].cycleTicks;
  // The next machine's hopper holds only two deliveries. On a jam, the
  // current batch waits in escrow and the upstream line backs up in turn.
  if (target && finishing && (m.kind === 'drill' || m.kind === 'mill' || m.kind === 'wash')) {
    const item = m.kind === 'drill' ? 'feOre' : m.kind === 'mill' ? 'feSand' : 'feConc';
    const units = item === 'feOre' ? 1 : 2;
    if ((target.stock?.[item] ?? 0) + units > config.inputBatches * units) {
      return hold(m, 'OUTPUT_FULL', `${coordinates(target)} · ${defs[target.kind].name}进料口已满`);
    }
  }
  if ((m.kind === 'furnace' || m.kind === 'brickPress') && target &&
      (target.stock?.fe ?? 0) + (target.stock?.roadBrick ?? 0) >= f.outBinCap) {
    return hold(m, 'OUTPUT_FULL', `${coordinates(target)} · 成品仓已满，请领取`);
  }

  switch (m.kind) {
    case 'belt':
      return hold(m, 'IDLE', '空带 · 检查朝向和两端设备');
    case 'tailBin':
      return hold(m, 'RUNNING', `尾料 ${m.stock?.tailings ?? 0}/${f.tailBinCap}`);
    case 'outBin':
      return hold(m, 'RUNNING', `铁锭 ${m.stock?.fe ?? 0} · 路基砖 ${m.stock?.roadBrick ?? 0}`);
    case 'waterPump': {
      const wash = net.water.get(m);
      if (!wash?.enabled) return hold(m, 'IDLE', '请在洗矿机旁直线 1–2 格内接泵');
      return (wash.waterMl ?? 0) < f.waterBufferCapMl || hold(m, 'IDLE', '水压已满，按需待机');
    }
    case 'drill':
      return m.inProgress || !!m.stock?.feOre || f[activeSeam(f)] > 0 ||
        hold(m, 'SEAM_DEPLETED', '当前矿带已采尽');
    case 'mill':
      return m.inProgress || !!m.stock?.feOre || hold(m, 'STARVED', '等待本线浅钻送矿');
    case 'wash': {
      const bin = net.tails.get(m);
      if (!bin?.enabled) return hold(m, 'TAILINGS_FULL', '请在洗矿机旁直线 1–2 格内接入尾料箱');
      if ((bin.stock?.tailings ?? 0) >= f.tailBinCap) {
        return hold(m, 'TAILINGS_FULL', `${coordinates(bin)} · 尾料箱已满，请接入压砖机`);
      }
      if (m.inProgress) return true;
      if (!m.batchWater && (m.waterMl ?? 0) < washMl) {
        const pump = net.water.get(m);
        if (pump?.enabled) {
          return hold(m, 'STARVED', `本线蓄水中 · ${m.waterMl ?? 0} / ${washMl} mL`);
        }
        return hold(m, 'NO_WATER', pump ? `${coordinates(pump)} · 本线供水泵已停机` : '缺洗矿水，检查本线供水泵及间距');
      }
      return (m.stock?.feSand ?? 0) >= 2 || hold(m, 'STARVED', '等待本线破碎机输送铁砂');
    }
    case 'furnace':
      return m.inProgress || !!m.stock?.feConc || hold(m, 'STARVED', '等待本线洗矿机输送精铁矿');
    case 'brickPress':
      return m.inProgress || (m.stock?.tailings ?? 0) + (net.presses.get(m)?.stock?.tailings ?? 0) >= 2 ||
        hold(m, 'STARVED', '等待本线尾料箱累计 2 份尾料');
  }
}

function startBatch(f: FactoryState, m: PlacedMachine, net: FactoryNetwork) {
  switch (m.kind) {
    case 'drill':
      if (m.stock?.feOre) addStock(m, 'feOre', -1); // restart refunded work before mining more
      else {
        f[activeSeam(f)]--;
        f.stats.extractedOre++;
      }
      m.escrow = { feOre: 1 };
      break;
    case 'mill':
      addStock(m, 'feOre', -1);
      m.escrow = { feOre: 1 };
      break;
    case 'wash':
      addStock(m, 'feSand', -2);
      if (!m.batchWater) m.waterMl = m.waterMl! - washMl;
      m.batchWater = true;
      m.escrow = { feSand: 2 };
      break;
    case 'furnace':
      addStock(m, 'feConc', -1);
      m.escrow = { feConc: 1 };
      break;
    case 'brickPress': {
      const recovered = Math.min(2, m.stock?.tailings ?? 0);
      if (recovered) addStock(m, 'tailings', -recovered);
      if (recovered < 2) addStock(net.presses.get(m)!, 'tailings', recovered - 2);
      m.escrow = { tailings: 2 };
      break;
    }
  }
  m.inProgress = true;
}

function execute(f: FactoryState, m: PlacedMachine, net: FactoryNetwork) {
  m.status = 'RUNNING';
  if (m.kind === 'waterPump') {
    const wash = net.water.get(m)!;
    const current = wash.waterMl ?? 0;
    const ml = Math.min(defs.waterPump.waterOutMlPerTick, f.waterBufferCapMl - current);
    wash.waterMl = current + ml;
    f.storage!.pumpedMl += ml;
    m.detail = `供水中 · ${(wash.waterMl / 1000).toFixed(1)} L`;
    return;
  }
  if (!m.inProgress) startBatch(f, m, net);
  const cycle = defs[m.kind].cycleTicks;
  m.ticksDone++;
  m.detail = `运转中 · ${Math.round(m.ticksDone * 100 / cycle)}%`;
  if (m.ticksDone < cycle) return;

  const target = net.outputs.get(m)!;
  switch (m.kind) {
    case 'drill':
      addStock(target, 'feOre', 1);
      break;
    case 'mill':
      addStock(target, 'feSand', 2);
      f.stats.crushedSand += 2;
      break;
    case 'wash':
      addStock(target, 'feConc', 2);
      addStock(net.tails.get(m)!, 'tailings', 1);
      m.batchWater = false;
      f.stats.washedConc += 2;
      f.stats.washedTailings++;
      break;
    case 'furnace':
      addStock(target, 'fe', 1);
      f.stats.smeltedIngots++;
      break;
    case 'brickPress':
      addStock(target, 'roadBrick', 1);
      f.stats.pressedBricks++;
      break;
  }
  m.escrow = {};
  m.ticksDone = 0;
  m.inProgress = false;
}

export function powerTotals(machines: PlacedMachine[]) {
  let allocatedW = 0;
  let requestedW = 0;
  for (const m of machines) {
    const watts = defs[m.kind].watts;
    if (m.status === 'RUNNING') allocatedW += watts;
    if (m.status === 'RUNNING' || m.status === 'POWER_SHED') requestedW += watts;
  }
  return { allocatedW, requestedW };
}

export function refreshPower(f: FactoryState) {
  Object.assign(f, powerTotals(f.machines));
  f.diagnosis = diagnoseFactory(f);
}

/** One 100 ms step. A batch delivered this tick cannot start another until the next tick. */
export function stepFactory(f: FactoryState, supportW = 0): void {
  if (!f.unlocked || !f.machines.length) {
    f.allocatedW = f.requestedW = 0;
    if (f.unlocked) f.diagnosis = { code: 'IDLE', message: '地块空闲 · 逐格建造或借用洗矿线' };
    return;
  }
  ensureFactoryStorage(f);
  f.tick++;
  const net = traceFactory(f);
  const queues: PlacedMachine[][] = [];
  for (const m of f.machines) {
    if (ready(f, m, net)) (queues[defs[m.kind].priority] ??= []).push(m);
  }

  // Protect pumps and furnaces, but rotate the first claimant among peers.
  // Recheck shared ports and the last seam unit after each funded operation.
  let budgetW = Math.min(config.debugSourceW, f.sourceW + supportW);
  for (const queue of queues) {
    if (!queue) continue;
    for (let offset = 0; offset < queue.length; offset++) {
      const m = queue[(f.tick - 1 + offset) % queue.length];
      if (!ready(f, m, net)) continue;
      const watts = defs[m.kind].watts;
      if (watts > budgetW) {
        hold(m, 'POWER_SHED', `欠电减载 · 需 ${watts / 1000} kW，余 ${budgetW / 1000} kW`);
        continue;
      }
      budgetW -= watts;
      execute(f, m, net);
    }
  }
  for (const [source, belts] of net.routes) {
    if (net.paused.has(source)) continue;
    for (const belt of belts) {
      if (source.status === 'RUNNING') {
        belt.status = 'RUNNING';
        belt.detail = '输送中';
      } else if (belt.status === 'IDLE') belt.detail = '输送带已接通，等待来料';
    }
  }
  syncStock(f);
  refreshPower(f);
}

export function factoryDiagnosis(f: FactoryState, machines: PlacedMachine[], loadW: number): FactoryDiagnosis {
  for (const status of ['DISCONNECTED', 'TAILINGS_FULL', 'NO_WATER', 'OUTPUT_FULL'] as const) {
    // Show the full collection bin before the upstream hoppers it has blocked.
    const m = (status === 'OUTPUT_FULL' && machines.find(s => s.status === status &&
      (s.kind === 'furnace' || s.kind === 'brickPress'))) || machines.find(s => s.status === status);
    if (m) return { code: status, message: m.detail, targetMachineId: m.id };
  }
  const shed = machines.find(m => m.status === 'POWER_SHED');
  if (shed) return {
    code: 'POWER_DEFICIT', targetMachineId: shed.id,
    message: `全场供电 ${f.sourceW / 1000} / ${f.requestedW / 1000} kW · 缺电 ${Math.max(0, f.requestedW - f.sourceW) / 1000} kW，优先保护泵与电炉`,
  };
  const depleted = machines.find(m => m.status === 'SEAM_DEPLETED');
  if (depleted) return {
    code: 'SEAM_DEPLETED', targetMachineId: depleted.id,
    message: f.sampleSeamRemaining || f.branchIronRemaining
      ? '当前矿带已采尽，可切换矿带' : '两条矿带已采尽，可用勘探物资补充支线',
  };
  const filling = machines.find(m => m.kind === 'wash' && m.status === 'STARVED' &&
    (m.waterMl ?? 0) < washMl && !m.batchWater);
  if (filling && loadW > 0) return {
    code: 'NOMINAL', message: `洗矿蓄水 · ${filling.waterMl ?? 0} / ${washMl} mL`, targetMachineId: filling.id,
  };
  return loadW > 0
    ? { code: 'NOMINAL', message: `加工中 · ${loadW / 1000} kW` }
    : { code: 'IDLE', message: '产线待机中' };
}

export function diagnoseFactory(f: FactoryState): FactoryDiagnosis {
  return factoryDiagnosis(f, f.machines, f.allocatedW);
}
