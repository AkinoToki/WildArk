import { strict as assert } from 'node:assert';
import { readFileSync, writeFileSync } from 'node:fs';
import { RecoveryStore, validateSnapshot } from '../src/recovery/storage/store';
import { verifyConservation, stepRecovery } from '../src/recovery/sim/engine';
import { study, validLayout, furnishedError } from '../src/recovery/sim/studio';
import { remapWater } from '../src/recovery/sim/homeWater';
import { channels, laySupply, switchSupply } from '../src/recovery/sim/supplyPlan';
import { setDelivery } from '../src/recovery/sim/hydraulics';
import {
  mixNeeds,
  useFixture,
  toggleCollector,
  toggleFilter,
  toggleHeat,
  cycleMix,
  dumpGrey,
} from '../src/recovery/sim/domestic';
import { craftRoof, place } from '../src/recovery/sim/roofPlan';
import { breaker, meter } from '../src/recovery/sim/homePower';
const store = new RecoveryStore(null);
const raw = (n: string) => readFileSync('.review/' + n + '-demo.json', 'utf8');
const read = (n: string) => store.importJson(raw(n)).snapshot!;
const state = read('Installation'),
  h = state.homestead!,
  s = h.studios![0];
function audit(a: typeof state) {
  const result = validateSnapshot(a);
  assert.ok(result.valid, JSON.stringify(result).slice(0, 240));
  assert.ok(verifyConservation(a).ok);
  const next = store.importJson(store.exportJson(a)).snapshot!;
  assert.deepEqual(next.homestead, a.homestead);
  assert.deepEqual(next.battery, a.battery);
  return next;
}
assert.ok(study(h, 'upper'));
h.locker!.wood! -= 2;
h.cargo.brick--;
const next = { ...s.design, floors: 2 as const };
delete next.dividers;
delete next.roomStyles;
remapWater(h, s, next);
s.design = next;
s.stairs = 1;
s.items = s.items.filter((f) => ['sink', 'heater'].includes(f.kind));
s.items[1].x = -1.75;
s.items[1].z = 0.5;
s.items.unshift({ kind: 'shower', x: -1.75, z: 1.25, turn: 0, level: 1 });
console.log(s.items.map((f, i) => [f.kind, furnishedError(next, s.items.slice(0, i), f)]));
assert.ok(validLayout(next, s.items));
for (const c of channels) {
  for (const k of Object.keys(s.rain!.supply![c])) laySupply(s, c, k, 'erase');
  laySupply(s, c, '0:-4:1', 'stack');
  laySupply(s, c, '0:-3:1', 'tap');
  laySupply(s, c, '0:-2:1', 'valve');
  for (let x = -1; x < 2; x++) laySupply(s, c, '0:' + x + ':1', 'pipe');
  laySupply(s, c, '0:2:1', 'tap');
}
switchSupply(s, 1);
for (const c of channels) {
  laySupply(s, c, '1:2:1', 'stack');
  for (let x = 1; x > -3; x--) laySupply(s, c, '1:' + x + ':1', 'pipe');
  laySupply(s, c, '1:-3:1', 'tap');
}
console.log('upstairs', mixNeeds(s, s.items[0]));
assert.match(useFixture(h, s, s.items[0]), /水压不足/);
assert.match(craftRoof(h, s, 'collector'), /制作完成/);
assert.match(place(s, 2, { x: -2, z: -1.25 }), /安装/);
audit(state);
writeFileSync('.review/Pressure-demo.json', store.exportJson(state));
for (const name of [
  'Supper',
  'Multi',
  'Evening',
  'Morning',
  'Hearth',
  'Rain',
  'Water',
  'Garden',
  'LegacyWet',
  'Flood',
  'Stack',
  'Services',
  'Utilities',
  'Installation',
]) {
  const a = read(name);
  assert.deepEqual(a.homestead, JSON.parse(raw(name)).snapshot.homestead);
  const restored = audit(a);
  stepRecovery(restored);
  stepRecovery(a);
  audit(a);
  assert.deepEqual(restored.homestead, a.homestead);
  console.log('legacy OK', name);
}
let run = audit(state);
const room = run.homestead!.studios![0];
const shower = room.items[0];
setDelivery(room, 'boost');
stepRecovery(run);
const bare = mixNeeds(room, shower);
assert.equal(bare.pressure, 52);
setDelivery(room, 'wrapped');
const insulated = mixNeeds(room, shower);
assert.ok(insulated.mixed > bare.mixed);
assert.match(useFixture(run.homestead!, room, shower), /淋浴完成/);
console.log('upstairs boosted', bare, insulated, 'next draw', mixNeeds(room, shower));
toggleCollector(room);
toggleFilter(room);
for (let i = 0; i < 3000; i++) {
  const home = run.homestead!,
    s = home.studios![0],
    r = s.rain!,
    b = r.bath!,
    p = r.plant!,
    t = b.boiler!,
    v = b.thermal!,
    d = r.delivery!;
  if (i % 177 === 0) toggleHeat(s);
  if (i % 250 === 0) cycleMix(s);
  if (i % 99 === 0) laySupply(s, 'hot', '0:-2:1', 'valve');
  if (i % 181 === 0) setDelivery(s, 'boost');
  if (i % 301 === 0) setDelivery(s, 'wrapped');
  if (i % 217 === 0) breaker(s);
  if (i % 354 === 0) place(s, 2, i % 708 ? { x: -2, z: -1.25 } : undefined);
  if (i % 85 === 0) useFixture(home, s, s.items[0]);
  if (i % 43 === 0) useFixture(home, s, s.items[1]);
  if (i % 205 === 0) dumpGrey(home, s);
  if (i % 218 === 0) p.solar = !p.solar;
  if (i % 131 === 0) p.wind = !p.wind;
  const used = p.used,
    grid = r.board!.spentJ,
    charge = run.battery.energyJ,
    j = t.joules,
    pump = d.pumpJ;
  const result = stepRecovery(run);
  assert.equal(result.energySpentJ, charge - run.battery.energyJ);
  assert.equal(result.energySpentJ, r.board!.spentJ - grid);
  assert.equal(p.produced, p.charge + p.used + p.curtailed);
  const draw = p.used - used + result.energySpentJ;
  assert.equal(draw * 10, meter(s)!.draw);
  assert.ok(draw >= t.joules - j + d.pumpJ - pump);
  assert.equal(v.captured, v.useful + v.spill + v.buffer);
  assert.equal(t.joules + v.useful, (t.heated / 5) * 12);
  assert.equal(t.heated, t.hot + t.drawn);
  assert.equal(b.filtered, b.clean + t.hot + b.washed);
  assert.equal(b.washed, b.grey + b.flushed + b.dumped);
  const bill = home.ledger.rain!,
    held =
      r.tankMl +
      t.hot +
      b.clean +
      b.grey +
      [...Object.values(r.pools), ...Object.values(r.film ?? {})].reduce((a, b) => a + b, 0);
  assert.equal(bill.input, held + bill.dried + bill.drained + bill.overflow + bill.watered);
  if (i % 100 === 99) run = audit(run);
}
const final = run.homestead!.studios![0].rain!;
assert.ok(final.bath!.thermal!.useful > 0);
console.log(
  '3000 ticks, 30 reloads, exact',
  final.plant,
  final.board,
  final.bath,
  final.delivery,
  run.homestead!.ledger.rain,
);

// Single-storey alternate installation with the heat exchanger facing the yard.
const sunny = read('Installation');
const yard = sunny.homestead!,
  cottage = yard.studios![0];
laySupply(cottage, 'hot', '0:3:1', 'valve');
assert.match(craftRoof(yard, cottage, 'collector'), /制作完成/);
assert.match(place(cottage, 0, { x: -2, z: -1.25 }), /安装/);
assert.match(place(cottage, 2, { x: 1.75, z: 1.25 }), /安装/);
toggleCollector(cottage);
audit(sunny);
writeFileSync('.review/Collector-demo.json', store.exportJson(sunny));
