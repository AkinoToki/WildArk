import { WeatherCycle } from '../src/core/Weather';
import { strict as assert } from 'node:assert';
import { readFileSync, writeFileSync } from 'node:fs';
import { transferLocker } from '../src/recovery/sim/homestead';
import { verifyConservation } from '../src/recovery/sim/engine';
import { RecoveryStore, validateSnapshot } from '../src/recovery/storage/store';
const store = new RecoveryStore(null);
const read = (tag: string) =>
  store.importJson(readFileSync('.review/' + tag + '-demo.json', 'utf8')).snapshot!;
for (const tag of ['Supper', 'Multi', 'Evening', 'Morning', 'Hearth', 'Rain']) {
  const s = read(tag);
  assert.ok(validateSnapshot(s).valid && verifyConservation(s).ok);
  const b = store.importJson(store.exportJson(s)).snapshot!;
  assert.deepEqual(b.homestead, s.homestead);
  assert.deepEqual(b.ecology, s.ecology);
  assert.deepEqual(b.climate, s.climate);
  console.log(tag, 'verified');
}
import { place, tickHomestead, fedByLake } from '../src/recovery/sim/homestead';
import { controls } from '../src/recovery/sim/homeWater';
const s = read('Rain'),
  h = s.homestead!,
  house = h.studios![0];
transferLocker(h, 'wood', true, 5);
const at = { x: 39, z: 4, y: 0.18, turn: 0 };
assert.equal(place(h, 'plot', at, { ...at, x: 36 }), '');
assert.ok(!fedByLake(h, h.pieces[0]));
assert.ok(validateSnapshot(s).valid && verifyConservation(s).ok);
writeFileSync('.review/Water-demo.json', store.exportJson(s));
// Provide a second save with a stocked tank and an unwatered, immature field.
const dry = read('Rain'),
  garden = dry.homestead!,
  tank = controls(garden.studios![0]);
tank.gutter = true;
for (let i = 0; i < 100; i++) tickHomestead(garden, true, true);
transferLocker(garden, 'wood', true, 5);
assert.equal(place(garden, 'plot', at, { ...at, x: 36 }), '');
const weather = new WeatherCycle();
weather.select('clear');
weather.update(9);
dry.climate!.front = weather.snapshot();
assert.ok(validateSnapshot(dry).valid && verifyConservation(dry).ok);
writeFileSync('.review/Garden-demo.json', store.exportJson(dry));
const r = controls(house);
r.modes.w0 = 'open';
r.gutter = true;
r.auto = true;
for (let i = 0; i < 24; i++) tickHomestead(h, true, true);
assert.ok(r.pools.w0 > 0 && r.tankMl > 0);
const before = r.tankMl;
for (let i = 0; i < 10; i++) tickHomestead(h, false, true);
assert.equal(r.tankMl, before - 50);
assert.equal(h.ledger.rain!.watered, 50);
assert.ok(validateSnapshot(s).valid && verifyConservation(s).ok);
const back = store.importJson(store.exportJson(s)).snapshot!;
assert.deepEqual(back.homestead, h);
r.tankMl++;
assert.ok(!validateSnapshot(s).valid && !verifyConservation(s).ok);
console.log('R22 rain + irrigation + roundtrip OK', h.ledger.rain);
