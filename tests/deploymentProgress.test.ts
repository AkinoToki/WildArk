import { expect, it } from 'vitest';
import { DeploymentProgress } from '../src/core/DeploymentProgress';

it('keeps the real GLB byte count while terrain is being built', () => {
  const load = new DeploymentProgress();
  load.transfer(7,12);
  expect(load.status.label).toContain('地形');
  load.readyTerrain();
  expect(load.status.percent).toBe(58);
  load.transfer(3,12);
  expect(load.status.percent).toBe(58);
  load.transfer(12,12);
  expect(load.status.label).toContain('校准');
  expect(load.status.percent).toBeUndefined();
});

it('never presents a guessed completion time for blobs or an unavailable model', () => {
  const load = new DeploymentProgress();
  load.readyTerrain();
  for (const total of [0,NaN,-5,Infinity]) load.transfer(1,total);
  expect(load.status.percent).toBeUndefined();
  load.transfer(1,2);
  load.useFallback();
  expect(load.status.label).toContain('备用');
  expect(load.status.percent).toBeUndefined();
});
