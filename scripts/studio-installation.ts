import { strict as assert } from 'node:assert';
import { readFileSync, writeFileSync } from 'node:fs';
import { RecoveryStore, validateSnapshot } from '../src/recovery/storage/store';
import { stepRecovery, verifyConservation } from '../src/recovery/sim/engine';
import { validLayout, furnishedError } from '../src/recovery/sim/studio';
import { controls } from '../src/recovery/sim/homeWater';
import { meter, breaker } from '../src/recovery/sim/homePower';
import { wire, toggleWiring } from '../src/recovery/sim/houseWiring';
import { configure } from '../src/recovery/sim/indoorClimate';
import { toggleFilter, useFixture, dumpGrey, toggleHeat, cycleMix } from '../src/recovery/sim/domestic';
import { channels, switchSupply, laySupply } from '../src/recovery/sim/supplyPlan';
import { repairRoof, place, craftRoof } from '../src/recovery/sim/roofPlan';

const store = new RecoveryStore(null);
const read = (name: string) =>
  store.importJson(readFileSync('.review/' + name + '-demo.json', 'utf8')).snapshot!;

const state = read('Utilities'),
  h = state.homestead!,
  s = h.studios![0],
  r = controls(s);
s.items.push({ kind: 'heater', x: 2.75, z: 0.5, turn: 3, level: 0 });
console.log(
  'layout',
  validLayout(s.design, s.items),
  s.items.map((f, i) => furnishedError(s.design, s.items.slice(0, i), f)),
);
assert.ok(validLayout(s.design, s.items));
switchSupply(s, 0);
for (const c of channels) {
  laySupply(s, c, '0:4:1', 'stack');
  laySupply(s, c, '0:3:1', 'valve');
  laySupply(s, c, '0:2:1', 'tap');
  for (let j = 0; j >= -2; j--) laySupply(s, c, '0:2:' + j, 'pipe');
  laySupply(s, c, '0:2:-3', 'tap');
}
laySupply(s, 'cold', '0:5:1', 'tap');
for (let x = 1; x >= 0; x--) laySupply(s, 'grey', '0:' + x + ':-3', 'pipe');
laySupply(s, 'grey', '0:-1:-3', 'tap');
laySupply(s, 'hot', '0:3:1', 'valve');
cycleMix(s);
for (let i = 0; i < 1000; i++) stepRecovery(state);
toggleHeat(s);
for (let i = 0; i < 100; i++) stepRecovery(state);
toggleHeat(s);
console.log('starter', r.plant, r.bath, r.supply);
assert.equal(r.bath!.boiler!.hot, 1000);
assert.equal(r.bath!.boiler!.joules, 2400);
const audit = (a: typeof state) => {
  const result = validateSnapshot(a);
  assert.ok(result.valid, JSON.stringify(result).slice(0, 140));
  assert.ok(verifyConservation(a).ok);
  const next = store.importJson(store.exportJson(a)).snapshot!;
  assert.deepEqual(next.homestead, a.homestead);
  assert.deepEqual(next.battery, a.battery);
  return next;
};

audit(state);
writeFileSync('.review/Installation-demo.json', store.exportJson(state));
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
]) {
  const a = read(name);
  assert.deepEqual(
    a.homestead,
    JSON.parse(readFileSync('.review/' + name + '-demo.json', 'utf8')).snapshot.homestead,
  );
  audit(a);
  stepRecovery(a);
  audit(a);
  console.log('legacy OK', name);
}
let run = read('Installation');
const m = run.homestead!,
  t = m.studios![0];
assert.match(repairRoof(m, t, 0), /完成/);
assert.match(craftRoof(m, t, 'solar'), /制作完成/);
assert.match(place(t, 2, { x: -2, z: -1.25 }), /安装/);
assert.equal(m.locker?.metal, undefined);
audit(run);

for (let i = 0; i < 2400; i++) {
  const home = run.homestead!,
    s = home.studios![0],
    r = s.rain!,
    p = r.plant!,
    b = r.bath!,
    t = r.board!,
    bat = run.battery;
  const use = (k: string) =>
    useFixture(
      home,
      s,
      s.items.find((f) => f.kind === k)!,
    );
  if (i % 83 === 0) laySupply(s, 'hot', '0:3:1', 'valve');
  if (i % 105 === 0) cycleMix(s);
  if (i % 167 === 0) toggleHeat(s);
  if (i % 217 === 0) place(s, 2, i % 434 ? { x: -2, z: -1.25 } : undefined);
  if (i % 60 === 0) use('shower');
  if (i % 40 === 0) use('sink');
  if (i % 30 === 0) use('wc');
  if (i % 161 === 0) dumpGrey(home, s);
  if (i % 89 === 0) toggleFilter(s);
  if (i % 175 === 0) toggleWiring(s, 0);
  if (i % 63 === 0) wire(s, '0:3:-2', 'switch');
  if (i % 124 === 0) configure(s, 0, 1, 'condition');
  if (i === 130) s.items.find((f) => f.kind === 'stove')!.on = true;
  if (i % 91 === 0) p.hybrid = !p.hybrid;
  if (i % 113 === 0) p.wind = !p.wind;
  if (i % 153 === 0) p.solar = !p.solar;
  if (i % 121 === 0) breaker(s);
  const start = bat.energyJ,
    spent = t.spentJ,
    used = p.used;
  const result = stepRecovery(run);
  assert.equal(start - bat.energyJ, result.energySpentJ);
  assert.equal(t.spentJ - spent, result.energySpentJ);
  assert.equal(p.produced, p.charge + p.used + p.curtailed);
  assert.equal((p.used - used + t.spentJ - spent) * 10, meter(s)!.draw);
  const bill = home.ledger.rain!;
  const held =
    r.tankMl +
    b.boiler!.hot +
    b.clean +
    b.grey +
    [...Object.values(r.pools), ...Object.values(r.film ?? {})].reduce((a, b) => a + b, 0);
  assert.equal(bill.input, held + bill.overflow + bill.watered + bill.dried + bill.drained);
  assert.ok(b.boiler!.hot <= 1000);
  assert.equal(b.boiler!.joules, (b.boiler!.heated / 5) * 12);
  assert.equal(b.boiler!.heated, b.boiler!.drawn + b.boiler!.hot);
  assert.equal(b.filtered, b.clean + b.boiler!.hot + b.washed);
  assert.equal(b.washed, b.grey + b.flushed + b.dumped);
  if (i % 100 === 99) run = audit(run);
}
const final = run.homestead!.studios![0].rain!;
assert.ok(final.bath!.boiler!.heated > 1000);
console.log(
  '2400 ticks, 24 reloads, all balances exact',
  final.plant,
  final.board,
  final.bath,
  run.homestead!.ledger.rain,
);

// Upgrade a legacy home while its last local joules are being spent.
// The same 1000 mL batch must survive an outage and resume on grid power.
const island = read('Utilities');
const cottage = island.homestead!.studios![0];
cottage.items.push({ kind: 'heater', x: 2.75, z: 0.5, turn: 3, level: 0 });
const service = cottage.rain!;
const plant = service.plant!;
plant.wind = plant.solar = false;
toggleHeat(cottage);
const battery = island.battery.energyJ;
const heat = service.bath!.boiler!;
for (let i = 0; i < 100; i++) stepRecovery(island);
assert.ok(heat.hot > 0 && heat.hot < 1000);
assert.equal(island.battery.energyJ, battery);
const stalled = heat.hot;
stepRecovery(island);
assert.equal(heat.hot, stalled);
audit(island);
plant.hybrid = true;
for (let i = 0; i < 100 && heat.hot < 1000; i++) stepRecovery(island);
assert.equal(heat.hot, 1000);
assert.equal(heat.joules, 2400);
assert.equal(service.bath!.clean, 1000);
assert.ok(service.board!.spentJ > 0);
assert.equal(battery - island.battery.energyJ, service.board!.spentJ);
assert.equal(plant.produced, plant.used + plant.charge + plant.curtailed);
audit(island);
console.log('Off-grid stopped at', stalled, 'mL; resumed to', heat.hot, 'mL. Grid J', service.board!.spentJ);
