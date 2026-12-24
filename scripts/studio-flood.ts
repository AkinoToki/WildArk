import { strict as assert } from 'node:assert';
import { readFileSync, writeFileSync } from 'node:fs';
import { verifyConservation } from '../src/recovery/sim/engine';
import { RecoveryStore, validateSnapshot } from '../src/recovery/storage/store';
const store = new RecoveryStore(null);
const read = (tag: string) =>
  store.importJson(readFileSync('.review/' + tag + '-demo.json', 'utf8')).snapshot!;
for (const tag of ['Supper', 'Multi', 'Evening', 'Morning', 'Hearth', 'Rain', 'Water', 'Garden']) {
  const s = read(tag);
  assert.ok(validateSnapshot(s).valid && verifyConservation(s).ok);
  const b = store.importJson(store.exportJson(s)).snapshot!;
  assert.deepEqual(b.homestead, s.homestead);
  assert.deepEqual(b.ecology, s.ecology);
  assert.deepEqual(b.climate, s.climate);
  console.log(tag, 'verified');
}
import { tickHomestead } from '../src/recovery/sim/homestead';
import { service } from '../src/recovery/sim/furnitureCare';
import { controls } from '../src/recovery/sim/homeWater';
import { floorTotal } from '../src/recovery/sim/floorWater';
const s = read('Rain'),
  h = s.homestead!,
  house = h.studios![0],
  r = controls(house);
for (let i = 0; i < 4; i++) r.modes['w' + i] = 'open';
for (let i = 0; i < 330; i++) tickHomestead(h, true, true);
const audit = () => {
  assert.ok(validateSnapshot(s).valid && verifyConservation(s).ok);
  const b = store.importJson(store.exportJson(s)).snapshot!;
  assert.deepEqual(b.homestead, h);
};
audit();
assert.ok(r.film && r.care);
console.log('Wet', floorTotal(r), Object.keys(r.film).length, r.care, h.ledger.rain);
writeFileSync('.review/Flood-demo.json', store.exportJson(s));
for (const k in r.modes) r.modes[k] = 'closed';
r.drain = r.gutter = true;
for (let i = 0; i < 200; i++) tickHomestead(h, true, true);
assert.equal(floorTotal(r), 0);
audit();
for (const i of [0, 4]) {
  assert.ok(r.care![i]?.wear);
  assert.match(service(h, house, i), /清洁/);
  assert.match(service(h, house, i), /储物柜/);
  audit();
}
assert.deepEqual(h.ledger.repairs, { wood: 1, metal: 1 });
h.ledger.repairs.wood++;
assert.ok(!validateSnapshot(s).valid);
console.log('Pass: recovery, both material bills, save reload and tamper rejection');
