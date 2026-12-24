import { selectPhase } from '../src/recovery/sim/climate';
import { strict as assert } from 'node:assert';
import { readFileSync, writeFileSync } from 'node:fs';
import { RecoveryStore, validateSnapshot } from '../src/recovery/storage/store';
import { stepRecovery, verifyConservation } from '../src/recovery/sim/engine';
import { validLayout, furnishedError } from '../src/recovery/sim/studio';
import { controls } from '../src/recovery/sim/homeWater';
import { areas } from '../src/recovery/sim/roomAir';
import { meter, breaker } from '../src/recovery/sim/homePower';
import { connect, wire, toggleWiring } from '../src/recovery/sim/houseWiring';
import { configure } from '../src/recovery/sim/indoorClimate';
import { toggleFilter, useFixture, dumpGrey } from '../src/recovery/sim/domestic';
const store = new RecoveryStore(null);
const read = (name: string) =>
  store.importJson(readFileSync('.review/' + name + '-demo.json', 'utf8')).snapshot!;
const state = read('Services'),
  h = state.homestead!,
  s = h.studios![0],
  r = controls(s);
r.modes.w3 = 'closed';
r.gutter = true;
s.items = s.items.filter((f) => ['lamp', 'stove', 'plant'].includes(f.kind));
s.items.push(
  { kind: 'sink', x: 1.25, z: 0.5, level: 0, turn: 3 },
  { kind: 'shower', x: 1, z: -1.75, level: 0, turn: 0 },
  { kind: 'wc', x: -0.25, z: -1.75, level: 0, turn: 0 },
);
s.design.roomStyles!.pop();
console.log(
  'layout',
  validLayout(s.design, s.items),
  s.items.map((f, i) => furnishedError(s.design, s.items.slice(0, i), f)),
);
assert.ok(validLayout(s.design, s.items));
const p = connect(s);
p.solar = p.wind = true;
p.hybrid = false;
configure(s, 0, 0, 'sealed');
toggleFilter(s);
s.items.find((f) => f.kind === 'stove')!.on = false;
for (let i = 0; i < 160; i++) stepRecovery(state);
toggleFilter(s);
wire(s, '0:2:-2', 'panel');
wire(s, '0:3:-2', 'switch');
wire(s, '0:4:-2', 'socket');
console.log(p, r.bath, r.tankMl, areas(s, 0));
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
writeFileSync('.review/Utilities-demo.json', store.exportJson(state));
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
let run = read('Utilities');
for (let i = 0; i < 1200; i++) {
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
    b.clean +
    b.grey +
    [...Object.values(r.pools), ...Object.values(r.film ?? {})].reduce((a, b) => a + b, 0);
  assert.equal(bill.input, held + bill.overflow + bill.watered + bill.dried + bill.drained);
  assert.equal(b.filtered, b.clean + b.washed);
  assert.equal(b.washed, b.grey + b.flushed + b.dumped);
  if (i % 100 === 99) run = audit(run);
}
const final = run.homestead!.studios![0].rain!;
assert.ok(final.board!.spentJ > 0);
console.log(
  '1200 ticks, 12 reloads, all balances exact',
  final.plant,
  final.board,
  final.bath,
  run.homestead!.ledger.rain,
);

// Paired night runs from the exact same save. Both use water before the
// measurement and keep the kitchen door closed. Only the second has HVAC.
function afterShower(conditioned: boolean) {
  const a = read('Utilities'),
    h = a.homestead!,
    s = h.studios![0],
    r = s.rain!;
  selectPhase(a.climate!, 'night');
  const use = (k: string) =>
    useFixture(
      h,
      s,
      s.items.find((f) => f.kind === k)!,
    );
  use('sink');
  use('shower');
  use('wc');
  assert.equal(r.bath!.grey, 300);
  assert.equal(r.bath!.clean, 1500);
  if (conditioned) configure(s, 0, 1, 'condition');
  const start = structuredClone(areas(s, 0));
  for (let i = 0; i < 60; i++) stepRecovery(a);
  audit(a);
  const end = areas(s, 0);
  console.log('night after washing', conditioned, start, end, r.plant);
  return end;
}
const passive = afterShower(false),
  active = afterShower(true);
assert.deepEqual(passive[0], active[0]);
assert.ok(active[1].temp > passive[1].temp);
assert.ok(active[1].rh < passive[1].rh);
