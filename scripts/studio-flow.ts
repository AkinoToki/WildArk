import { strict as assert } from 'node:assert';
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { RecoveryStore, validateSnapshot } from '../src/recovery/storage/store';
import { verifyConservation, stepRecovery } from '../src/recovery/sim/engine';
import { pairReturn, laySupply } from '../src/recovery/sim/supplyPlan';
import { setDelivery } from '../src/recovery/sim/hydraulics';
import { cyclePump, toggleDraw } from '../src/recovery/sim/flow';
import { cycleReturn } from '../src/recovery/sim/recirculation';
import {
  mixNeeds,
  toggleCollector,
  toggleFilter,
  toggleHeat,
  cycleMix,
  dumpGrey,
} from '../src/recovery/sim/domestic';
import { breaker, meter, cycleDispatch } from '../src/recovery/sim/homePower';
const store = new RecoveryStore(null);
const raw = (n: string) => readFileSync('.review/' + n + '-demo.json', 'utf8');
const read = (n: string) => store.importJson(raw(n)).snapshot!;

const state = read('Pressure');
function audit(a: typeof state) {
  const result = validateSnapshot(a);
  assert.ok(result.valid, JSON.stringify(result).slice(0, 240));
  assert.ok(verifyConservation(a).ok);
  const next = store.importJson(store.exportJson(a)).snapshot!;
  assert.deepEqual(next.homestead, a.homestead);
  assert.deepEqual(next.battery, a.battery);
  return next;
}

for (const file of readdirSync('.review').filter((f) => f.endsWith('-demo.json') && f !== 'Flow-demo.json')) {
  const name = file.slice(0, -10);
  const a = read(name);
  assert.deepEqual(a.homestead, JSON.parse(raw(name)).snapshot.homestead);
  const restored = audit(a);
  stepRecovery(restored);
  stepRecovery(a);
  audit(a);
  assert.deepEqual(restored.homestead, a.homestead);
  console.log('legacy OK', name);
}

const room = state.homestead!.studios![0];
pairReturn(room);
cycleReturn(room);
cycleReturn(room);
cycleDispatch(room, 'mode');
cyclePump(room);
let run = audit(state);
writeFileSync('.review/Flow-demo.json', store.exportJson(state));
const s = run.homestead!.studios![0],
  r = s.rain!,
  b = r.bath!,
  v = r.delivery!.flow!;
const sample = () => mixNeeds(s, s.items[0]);
const readings = () => {
  const { pressure, inlet, outlet, mixed } = sample();
  return { pressure, inlet, outlet, mixed, speed: v.speed, rates: v.runs.map((j) => j.rate) };
};
const before = readings();
const snapshot = structuredClone([b.clean, b.boiler!.hot, b.grey]);
const control = audit(run);
const house = control.homestead!.studios![0];
cycleReturn(house);
for (let i = 0; i < 50; i++) {
  stepRecovery(run);
  stepRecovery(control);
}
const untreated = mixNeeds(house, house.items[0]);
console.log('no loop', untreated);
assert.deepEqual(snapshot, [b.clean, b.boiler!.hot, b.grey]);
const warm = readings();
assert.ok(warm.outlet > before.outlet && warm.mixed > before.mixed);
assert.equal(warm.inlet, untreated.inlet);
assert.ok(warm.outlet > untreated.outlet && warm.mixed > untreated.mixed);
assert.ok(r.loop!.ml > 0);
toggleDraw(s, s.items[0]);
for (let i = 0; i < 13; i++) stepRecovery(run);
const solo = readings();
assert.deepEqual(solo.rates, [40]);
toggleDraw(s, s.items[1]);
stepRecovery(run);
const dip = readings();
assert.ok(dip.pressure < solo.pressure);
for (let i = 0; i < 9; i++) stepRecovery(run);
const shared = readings();
assert.deepEqual(shared.rates, [32, 16]);
assert.ok(shared.speed > solo.speed);
const clone = audit(run);
for (let i = 0; i < 150; i++) {
  stepRecovery(run);
  stepRecovery(clone);
  assert.deepEqual(run.homestead, clone.homestead);
  assert.deepEqual(run.battery, clone.battery);
}
assert.deepEqual([b.clean, b.boiler!.hot, b.grey], [750, 750, 500]);
assert.equal(v.speed, 0);
console.log('twin-floor', { before, warm, solo, dip, shared, end: readings(), loop: r.loop, flow: v });
toggleCollector(s);
toggleFilter(s);
let deferred = 0;
for (let i = 0; i < 4200; i++) {
  const home = run.homestead!,
    s = home.studios![0],
    r = s.rain!,
    b = r.bath!,
    p = r.plant!,
    t = b.boiler!,
    v = b.thermal!,
    d = r.delivery!,
    flow = d.flow!,
    loop = r.loop!;
  if (i % 97 === 0) toggleDraw(s, s.items[0]);
  if (i % 51 === 0) toggleDraw(s, s.items[1]);
  if (i % 177 === 0) toggleHeat(s);
  if (i % 250 === 0) cycleMix(s);
  if (i % 185 === 0) dumpGrey(home, s);
  if (i % 181 === 0) cyclePump(s);
  if (i % 181 === 90) cyclePump(s);
  if (i % 301 === 0) setDelivery(s, 'wrapped');
  if (i % 217 === 216) breaker(s);
  if (i % 111 === 110) laySupply(s, 'loop', '0:-2:1', 'valve');
  if (i % 129 === 128) laySupply(s, 'hot', '0:-2:1', 'valve');
  if (i % 157 === 156) cycleDispatch(s, 'mode');
  if (i % 229 === 228) cycleDispatch(s, 'reserve');
  if (i % 317 === 316) cycleReturn(s);
  if (i % 218 === 217) p.solar = !p.solar;
  if (i % 131 === 130) p.wind = !p.wind;
  const used = p.used,
    grid = r.board!.spentJ,
    charge = run.battery.energyJ,
    j = t.joules,
    pump = d.pumpJ + flow.driveJ + loop.pumpJ + loop.heatJ;
  const result = stepRecovery(run);
  assert.equal(result.energySpentJ, charge - run.battery.energyJ);
  assert.equal(result.energySpentJ, r.board!.spentJ - grid);
  assert.equal(p.produced, p.charge + p.used + p.curtailed);
  const draw = p.used - used + result.energySpentJ;
  assert.equal(draw * 10, meter(s)!.draw);
  assert.ok(draw >= t.joules - j + d.pumpJ + flow.driveJ + loop.pumpJ + loop.heatJ - pump);
  assert.equal(loop.pumpJ, loop.ml / 5);
  if (meter(s)!.deferred) deferred++;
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
assert.ok(deferred > 0);
console.log(
  '4200 ticks, 42 reloads, exact; deferred',
  deferred,
  final.plant,
  final.board,
  final.bath,
  final.delivery,
  final.loop,
  run.homestead!.ledger.rain,
);

// Use the fixed-speed pump to exhaust local power without touching inventory.
// In balanced mode grid backup may rescue a wash but cannot subsidise recirculation.
const island = read('Flow');
const cottage = island.homestead!.studios![0],
  service = cottage.rain!,
  plant = service.plant!;
plant.solar = plant.wind = false;
cyclePump(cottage);
for (let i = 0; i < 1700; i++) stepRecovery(island);
assert.ok(plant.charge < 8);
cyclePump(cottage);
cyclePump(cottage);
const battery = island.battery.energyJ,
  circulated = service.loop!.ml;
toggleDraw(cottage, cottage.items[0]);
for (let i = 0; i < 22; i++) stepRecovery(island);
assert.equal(service.bath!.washed, 0);
assert.equal(island.battery.energyJ, battery);
assert.equal(service.delivery!.flow!.runs.length, 1);
const local = plant.charge,
  drive = service.delivery!.flow!.driveJ;
plant.hybrid = true;
for (let i = 0; i < 140; i++) stepRecovery(island);
assert.equal(service.bath!.grey, 400);
assert.equal(service.loop!.ml, circulated);
assert.ok(service.board!.spentJ > 0);
assert.equal(service.board!.spentJ, battery - island.battery.energyJ);
assert.equal(service.delivery!.flow!.driveJ - drive, local - plant.charge + service.board!.spentJ);
audit(island);
console.log('Booster resumed after outage. Local J', local - plant.charge, 'grid J', service.board!.spentJ);
