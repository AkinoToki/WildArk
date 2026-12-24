import { monitor, isolated, fault } from '../src/recovery/sim/pipeGuard';
import { editRule } from '../src/recovery/sim/homeRules';
import { summary } from '../src/recovery/sim/energyHistory';
import { strict as assert } from 'node:assert';
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { RecoveryStore, validateSnapshot } from '../src/recovery/storage/store';
import { verifyConservation, stepRecovery } from '../src/recovery/sim/engine';
import { laySupply } from '../src/recovery/sim/supplyPlan';
import { setDelivery } from '../src/recovery/sim/hydraulics';
import { cyclePump, toggleDraw } from '../src/recovery/sim/flow';
import { cycleReturn } from '../src/recovery/sim/recirculation';
import { toggleCollector, toggleHeat, cycleMix, dumpGrey } from '../src/recovery/sim/domestic';
import { breaker, meter, cycleDispatch } from '../src/recovery/sim/homePower';
const store = new RecoveryStore(null);
const raw = (n: string) => readFileSync('.review/' + n + '-demo.json', 'utf8');
const read = (n: string) => store.importJson(raw(n)).snapshot!;

const state = read('Flow');
function audit(a: typeof state) {
  const result = validateSnapshot(a);
  assert.ok(result.valid, JSON.stringify(result).slice(0, 240));
  assert.ok(verifyConservation(a).ok);
  const next = store.importJson(store.exportJson(a)).snapshot!;
  assert.deepEqual(next.homestead, a.homestead);
  assert.deepEqual(next.battery, a.battery);
  return next;
}

for (const file of readdirSync('.review').filter(
  (f) => f.endsWith('-demo.json') && !['Control-demo.json', 'Trip-demo.json'].includes(f),
)) {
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
const g = monitor(room);
g.auto = true;
for (let i = 0; i < 5; i++) editRule(room, i, 'enabled');
let run = audit(state);
writeFileSync('.review/Control-demo.json', store.exportJson(state));
const s = run.homestead!.studios![0],
  r = s.rain!;
r.guard!.auto = false;
fault(s, 1);
stepRecovery(run);
stepRecovery(run);
const saved = audit(run);
for (let i = 0; i < 3; i++) {
  stepRecovery(run);
  stepRecovery(saved);
  assert.deepEqual(saved.homestead, run.homestead);
}
assert.ok(isolated(s));
assert.equal(r.guard!.lost, 30);
assert.equal(r.bath!.clean, 970);
assert.equal(r.rules!.slots[0].starts, 1);
assert.equal(
  r.history!.reduce((sum, a) => sum + a.lines[3], 0),
  24,
);
writeFileSync('.review/Trip-demo.json', store.exportJson(audit(run)));
r.guard!.auto = true;
for (let i = 0; i < 22; i++) stepRecovery(run);
const mid = audit(run);
for (let i = 0; i < 38; i++) {
  stepRecovery(run);
  stepRecovery(mid);
  assert.deepEqual(run.homestead, mid.homestead);
  assert.deepEqual(run.battery, mid.battery);
}
assert.equal(r.guard!.energy, 360);
assert.equal(isolated(s), false);
console.log('Recovered', r.guard, summary(r.history!));
toggleCollector(s);
let deferred = 0;
for (let i = 0; i < 6000; i++) {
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
  if (i % 367 === 42) fault(s, i % 734 === 42 ? 1 : 2);
  if (i % 443 === 222) p.hybrid = !p.hybrid;
  if (i % 196 === 43) editRule(s, 3, 'enabled');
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
    repair = r.guard!.energy,
    pump = d.pumpJ + flow.driveJ + loop.pumpJ + loop.heatJ;
  const result = stepRecovery(run);
  assert.equal(result.energySpentJ, charge - run.battery.energyJ);
  assert.equal(result.energySpentJ, r.board!.spentJ - grid);
  assert.equal(p.produced, p.charge + p.used + p.curtailed);
  const draw = p.used - used + result.energySpentJ;
  assert.equal(draw * 10, meter(s)!.draw);
  assert.ok(
    draw >= t.joules - j + d.pumpJ + flow.driveJ + loop.pumpJ + loop.heatJ - pump + r.guard!.energy - repair,
  );
  assert.equal(loop.pumpJ, loop.ml / 5);
  assert.equal(
    draw * 10,
    meter(s)!.paid.reduce((n, v) => n + v, 0),
  );
  const history = summary(r.history!);
  assert.equal(
    history.used,
    history.lines.reduce((n, v) => n + v, 0),
  );
  assert.ok(r.history!.length <= 12);
  if (meter(s)!.deferred) deferred++;
  assert.equal(v.captured, v.useful + v.spill + v.buffer);
  assert.equal(t.joules + v.useful, (t.heated / 5) * 12);
  assert.equal(t.heated, t.hot + t.drawn);
  assert.equal(b.filtered, b.clean + t.hot + b.washed + r.guard!.lost);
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

audit(run);
assert.ok(final.guard!.fixes > 3 && final.guard!.lost > 30);
console.log(
  '6000 steps 60 reloads passed',
  final.guard,
  final.rules,
  run.homestead!.ledger.rain,
  final.plant,
  final.bath,
  final.board,
);

// Run down the battery through the actual fixed-speed pump. Let the
// mechanical valve trip without power, then restore only the grid.
const island = read('Flow');
const cabin = island.homestead!.studios![0],
  water = cabin.rain!,
  plant = water.plant!;
plant.wind = plant.solar = false;
cycleReturn(cabin);
cyclePump(cabin);
for (let i = 0; i < 1700; i++) stepRecovery(island);
assert.ok(plant.charge < 8);
cyclePump(cabin);
const g2 = monitor(cabin);
g2.auto = true;
fault(cabin, 1);
for (let i = 0; i < 20; i++) stepRecovery(island);
assert.ok(isolated(cabin));
assert.equal(g2.work, 0);
const before = island.battery.energyJ,
  local = plant.charge;
plant.hybrid = true;
for (let i = 0; i < 60; i++) stepRecovery(island);
assert.equal(g2.energy, 360);
assert.equal(g2.fixes, 1);
assert.ok(!isolated(cabin));
assert.equal(water.board!.spentJ, before - island.battery.energyJ);
assert.equal(local - plant.charge + water.board!.spentJ, 360);
audit(island);
console.log('Backup repair J local', local - plant.charge, 'external', water.board!.spentJ);
for (const field of ['loss', 'history', 'slot', 'latch']) {
  const bad = read('Trip'),
    q = bad.homestead!.studios![0].rain!;
  if (field === 'loss') q.guard!.lost++;
  if (field === 'history') q.history![0].lines[3]++;
  if (field === 'slot') q.rules!.slots[0].sensor = 99;
  if (field === 'latch') q.guard!.delay = 4;
  assert.ok(!validateSnapshot(bad).valid, field);
}
console.log('Rejected four inconsistent snapshots');
