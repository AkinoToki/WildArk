import { it, expect } from 'vitest';
import { RecoveryStore, validateSnapshot } from '../src/recovery/storage/store';
import { stepRecovery, verifyConservation } from '../src/recovery/sim/engine';
import legacy from './fixtures/legacy-wet.json?raw';
import network from '../data/recovery/network-sample.json?raw';
function memory() {
  const m = new Map<string, string>();
  return {
    m,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => {
      m.set(k, v);
    },
    removeItem: (k: string) => {
      m.delete(k);
    },
  };
}
it('previews without writing and preserves the original backup through a stale tab import', () => {
  const b = memory(),
    a = new RecoveryStore(b, 'first'),
    other = new RecoveryStore(b, 'second');
  const original = a.load().snapshot!;
  a.save(original);
  other.load();
  const saved = new Map(b.m);
  expect(a.previewJson(network).summary).toContain('住宅 2 栋');
  expect(a.previewJson(network.slice(10)).error).toBeTruthy();
  expect(b.m).toEqual(saved);
  expect(a.importJson(network, original).ok).toBe(true);
  const committed = new Map(b.m);
  expect(other.importJson(legacy, original).ok).toBe(false);
  expect(b.m).toEqual(committed);
  expect(new RecoveryStore(b).load().snapshot!.homestead?.studios?.length).toBe(2);
  expect(a.importJson(a.importBackup()!).snapshot!.battery).toEqual(original.battery);
});
for (const [name, file] of [
  ['wet', legacy],
  ['network', network],
])
  it('round trips and advances the committed fixture ' + name, () => {
    const store = new RecoveryStore(null),
      a = store.importJson(file).snapshot!;
    const b = store.importJson(store.exportJson(a)).snapshot!;
    for (let i = 0; i < 60; i++) {
      stepRecovery(a);
      stepRecovery(b);
    }
    expect(a.homestead).toEqual(b.homestead);
    expect(a.factory).toEqual(b.factory);
    expect(validateSnapshot(b).valid).toBe(true);
    expect(verifyConservation(b).ok).toBe(true);
  });
