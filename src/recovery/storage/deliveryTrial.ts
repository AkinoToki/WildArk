import { advanceRecovery } from '../sim/engine';
import { deployTwinLines } from '../sim/factory';
import { distributionPorts, moveStock, saveRoute, saveWave } from '../sim/distribution';
import { newHomestead, type Supply, stations, useStation } from '../sim/homestead';
import { createIrrigatedTrial, validateSnapshot } from './store';

// Only the temporary yard calls this. Use the regular starter bag and the
// public transfer/order rules so the demo can be replicated in a fresh world.
export function createDeliveryTrial() {
  const trial = createIrrigatedTrial();
  trial.homestead = newHomestead();
  const ports = distributionPorts(trial);
  function stage(id: string, item: Supply, amount: number) {
    const port = ports.find((p) => p.id === id)!;
    const result = moveStock(trial, port.at, id, item, amount, true);
    if (!result.ok) throw new Error(result.message);
  }
  stage('depot', 'wood', 4);
  stage('post:shore', 'wood', 6);
  stage('post:shore', 'seed', 2);
  const refill = saveRoute(trial, {
    from: 'depot', to: 'post:street', item: 'wood', batch: 4, reserve: 1, target: 6, repeat: true, via: [],
    auto: { sources: ['depot', 'post:shore'], low: 2, strategy: 'near', urgent: false },
  });
  const express = saveRoute(trial, {
    from: 'post:shore', to: 'post:cloud', item: 'seed', batch: 2, reserve: 0, target: 2, repeat: false, via: [],
  });
  if (!refill.ok || !express.ok || !validateSnapshot(trial).valid) throw new Error('多仓试运初始化失败');
  return trial;
}

// Prime the bins using the real plant, never by editing its inventory. The
// sample starts on a live tick with four loaded couriers and two waiting.
function twinYard(preheat: number) {
  const s = createIrrigatedTrial();
  const h = s.homestead = newHomestead();
  deployTwinLines(s.factory!);
  advanceRecovery(s, preheat);
  useStation(h, 2, stations[2]);
  useStation(h, 2, stations[2]);
  const ports = distributionPorts(s);
  const rim = ports.find((p) => p.id === 'post:cloud')!;
  const outputs = ports.filter((p) => p.kind === 'output').map((p) => p.id);
  const mills = ports.filter((p) => p.kind === 'mill').map((p) => p.id);
  if (!h.stops[2].restored || !moveStock(s, rim.at, rim.id, 'ore', 8, true).ok)
    throw new Error('逐云矿料未就位');
  function pair(item: Supply, sources: string[], targets: string[], batch: number, target: number) {
    const result = saveWave(s, {
      from: sources[0], to: targets[0], item, batch, target, reserve: 0, via: [], repeat: true,
      auto: { strategy: 'flow', sources, urgent: false, low: 2 },
    }, targets);
    if (!result.ok) throw new Error(result.message);
  }
  return {s, rim, outputs, mills, pair};
}

export function createLineTrial() {
  const {s, rim, outputs, mills, pair} = twinYard(600);
  pair('ore', [rim.id], mills, 8, 8);
  pair('metal', outputs, ['depot', 'post:street'], 6, 18);
  pair('brick', outputs, ['post:shore', rim.id], 3, 6);
  advanceRecovery(s, 1);
  if (!validateSnapshot(s).valid) throw new Error('双线联运初始化失败');
  return s;
}

// Let both drills exhaust the real seam. Start four finished-goods flights
// first, then add the contested orders before the next world step.
export function createRescueTrial() {
  const {s, rim, outputs, mills, pair} = twinYard(1200);
  const yard = distributionPorts(s).find((p) => p.id === 'depot')!;
  if (!moveStock(s, yard.at, yard.id, 'wood', 6, true).ok) throw new Error('07 木料未就位');
  pair('metal', outputs, [yard.id, 'post:street'], 6, 6);
  pair('brick', outputs, ['post:shore', rim.id], 3, 3);
  advanceRecovery(s, 1);
  pair('wood', [yard.id], ['post:shore', 'post:street'], 3, 3);
  pair('ore', [rim.id], mills, 8, 8);
  if (!validateSnapshot(s).valid) throw new Error('断料试运初始化失败');
  return s;
}
