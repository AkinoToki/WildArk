import { strict as assert } from 'node:assert';
import { readFileSync, writeFileSync } from 'node:fs';
import { WeatherCycle } from '../src/core/Weather';
import { transfer } from '../src/recovery/sim/fieldTrade';
import { transferLocker } from '../src/recovery/sim/homestead';
import { simmer, lockedBy } from '../src/recovery/sim/kitchen';
import { craft, projectKeys } from '../src/recovery/sim/crafts';
import { verifyConservation } from '../src/recovery/sim/engine';
import { RecoveryStore, validateSnapshot } from '../src/recovery/storage/store';
const store = new RecoveryStore(null);
const read = (tag: string) =>
  store.importJson(readFileSync('.review/' + tag + '-demo.json', 'utf8')).snapshot!;
for (const tag of ['Supper', 'Multi', 'Evening', 'Morning', 'Hearth']) {
  const s = read(tag);
  assert.ok(validateSnapshot(s).valid && verifyConservation(s).ok);
  const b = store.importJson(store.exportJson(s)).snapshot!;
  assert.deepEqual(b.homestead, s.homestead);
  assert.deepEqual(b.ecology, s.ecology);
  assert.deepEqual(b.climate, s.climate);
  console.log(tag, 'verified');
}
const s = read('Hearth'),
  h = s.homestead!;
const w = new WeatherCycle();
w.select('rain');
w.update(9);
s.climate!.front = w.snapshot();
s.climate!.pace = 0;
transfer(s, 'grain');
transfer(s, 'grain');
for (const k of ['grain', 'wood', 'metal'] as const) assert.ok(transferLocker(h, k, false, 24));
assert.equal(s.ecology!.stock.grain, 1);
assert.equal(h.locker!.grain, 2);
assert.ok(validateSnapshot(s).valid && verifyConservation(s).ok);
const json = store.exportJson(s);
const b = store.importJson(json).snapshot!;
for (const k of projectKeys) assert.ok(craft(b.homestead!, k));
assert.equal(lockedBy(b.ecology, 'rice'), 'porridge');
assert.ok(simmer(b, 'porridge').ok);
assert.ok(simmer(b, 'rice').ok);
assert.ok(!simmer(b, 'rice').ok);
assert.equal(b.homestead!.locker, undefined);
assert.ok(verifyConservation(b).ok && validateSnapshot(b).valid);
const c = store.importJson(store.exportJson(b)).snapshot!;
assert.deepEqual(c.homestead, b.homestead);
assert.deepEqual(c.ecology, b.ecology);
assert.deepEqual(c.climate, b.climate);
writeFileSync('.review/Rain-demo.json', json);
console.log('Rain ready', h.locker);
