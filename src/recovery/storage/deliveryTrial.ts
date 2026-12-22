import { distributionPorts, moveStock, saveRoute } from '../sim/distribution';
import { newHomestead, type Supply } from '../sim/homestead';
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
