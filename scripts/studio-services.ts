import { strict as assert } from 'node:assert';
import { readFileSync, writeFileSync } from 'node:fs';
import { RecoveryStore, validateSnapshot } from '../src/recovery/storage/store';
import { stepRecovery, verifyConservation } from '../src/recovery/sim/engine';
import { validLayout, furnishedError } from '../src/recovery/sim/studio';
import { controls } from '../src/recovery/sim/homeWater';
import { layPipe, switchPipes } from '../src/recovery/sim/pipePlan';
import { grates, flow } from '../src/recovery/sim/plumbing';
import { areas, zones } from '../src/recovery/sim/roomAir';
import { wellbeing } from '../src/recovery/sim/living';
import { breaker } from '../src/recovery/sim/homePower';
const store = new RecoveryStore(null);
const read = (name: string) =>
  store.importJson(readFileSync('.review/' + name + '-demo.json', 'utf8')).snapshot!;
const state = read('Rain'),
  h = state.homestead!,
  s = h.studios![0],
  r = controls(s),
  d = s.design;
d.dividers = [{ level: 0, a: { x: -1, z: -2.5 }, b: { x: -1, z: 2.5 }, door: true }];
d.roomStyles = [
  { level: 0, room: 0, purpose: 'kitchen', floorStyle: 1 },
  { level: 0, room: 1, purpose: 'sleep', floorStyle: 2 },
];
s.items = [
  { kind: 'bed', level: 0, x: 1.75, z: 0, turn: 0 },
  { kind: 'lamp', level: 0, x: 2.75, z: -1.5, turn: 0 },
  { kind: 'plant', level: 0, x: 2.75, z: 1.75, turn: 0 },
  { kind: 'rug', level: 0, x: 1.75, z: 1, turn: 0 },
  { kind: 'cabinet', level: 0, x: -2, z: 2, turn: 0 },
  { kind: 'stove', level: 0, x: -2, z: -2, turn: 0 },
];
console.log(
  'layout',
  validLayout(d, s.items),
  s.items.map((f, i) => furnishedError(d, s.items.slice(0, i), f)),
  validateSnapshot(state).valid,
);
console.log(
  'ports',
  grates(s).map((g) => [g.cells[0], g.pools]),
  zones(d, 0).rooms.map((z) => z.center),
);
r.modes.w3 = 'open';
for (let i = 0; i < 110; i++) stepRecovery(state);
console.log(r.pools, areas(s, 0), verifyConservation(state).ok);
const audit = (a: typeof state) => {
  const result = validateSnapshot(a);
  assert.ok(result.valid, JSON.stringify(result).slice(0, 140));
  assert.ok(verifyConservation(a).ok);
  const next = store.importJson(store.exportJson(a)).snapshot!;
  assert.deepEqual(next.homestead, a.homestead);
  assert.deepEqual(next.battery, a.battery);
  return next;
};
assert.ok(validLayout(d, s.items));
r.branches = ['tank'];
switchPipes(s, 0);
layPipe(s, '0:-5:0', 'pipe');
layPipe(s, '0:-4:0', 'valve');
layPipe(s, '0:-3:1', 'stack');
assert.equal(r.tankMl, 0);
const replay = audit(state);
writeFileSync('.review/Services-demo.json', store.exportJson(state));
for (const a of [state, replay]) {
  const t = a.homestead!.studios![0],
    w = t.rain!;
  assert.equal(w.tankMl, 0);
  stepRecovery(a);
  assert.equal(w.tankMl, 0);
  layPipe(t, '0:-3:0', 'pipe');
  stepRecovery(a);
  assert.equal(w.tankMl, 8);
  layPipe(t, '0:-4:0', 'valve');
  stepRecovery(a);
  assert.equal(w.tankMl, 8);
  layPipe(t, '0:-4:0', 'valve');
  breaker(t);
  areas(t, 0)[0].fan = 'on';
  const initial = a.battery.energyJ;
  for (let i = 0; i < 60; i++) stepRecovery(a);
  assert.equal(initial - a.battery.energyJ, 1380);
  assert.equal(w.board!.spentJ, 1380);
  audit(a);
  console.log('running', w.tankMl, flow(t), areas(t, 0), a.battery.energyJ);
  breaker(t, 1);
  w.modes.w3 = 'closed';
  for (let i = 0; i < 80; i++) stepRecovery(a);
  assert.equal(initial - a.battery.energyJ, 1780);
  // 110 + 3 + 60 rainy steps at 4 mL, then 23 drying steps at 1 mL.
  assert.equal(a.homestead!.ledger.rain!.input, 692);
  assert.equal(a.homestead!.ledger.rain!.dried, 23);
  assert.equal(w.tankMl, 669);
  console.log('stopped', areas(t, 0), a.homestead!.ledger.rain, a.battery.energyJ, w.tankMl);
  audit(a);
}
assert.deepEqual(state.homestead, replay.homestead);
assert.deepEqual(state.battery, replay.battery);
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
console.log('PASS service replay, water, electricity, old imports');

// Alternate blockages, closed valves, battery brownouts and drain pumping.
// Check the cumulative source as well as each tick's receipts across reloads.
let run = read('Services');
breaker(run.homestead!.studios![0]);
let maxJ = 0,
  maxMl = 0;
for (let tick = 0; tick < 1200; tick++) {
  const house = run.homestead!.studios![0],
    water = house.rain!,
    b = run.battery;
  const stage = Math.floor(tick / 60) % 5;
  if (tick % 60 === 0) {
    water.modes.w3 = stage === 3 ? 'closed' : 'open';
    water.drain = stage === 3;
    water.branches = [stage === 2 ? 'out' : 'tank'];
    layPipe(house, '0:-3:0', stage === 0 ? 'erase' : stage === 1 ? 'filter' : 'pipe');
    b.switchOn = stage !== 2;
    areas(house, 0)[0].fan = stage === 4 ? 'on' : 'auto';
  }
  const before = b.energyJ,
    spent = water.board!.spentJ;
  const result = stepRecovery(run);
  maxJ = Math.max(
    maxJ,
    Math.abs(before - b.energyJ - result.energySpentJ),
    Math.abs(b.lastDrawW - 10 * result.energySpentJ),
  );
  assert.equal(b.indoorJ, water.board!.spentJ);
  assert.equal(water.board!.spentJ - spent, result.energySpentJ);
  assert.ok(b.energyJ >= 0 && b.lastDrawW <= b.maxW);
  if (!b.switchOn) assert.equal(result.energySpentJ, 0);
  const bill = run.homestead!.ledger.rain!;
  const held =
    water.tankMl +
    Object.values(water.pools).reduce((a, b) => a + b, 0) +
    Object.values(water.film ?? {}).reduce((a, b) => a + b, 0);
  maxMl = Math.max(
    maxMl,
    Math.abs(bill.input - held - bill.dried - bill.overflow - bill.drained - bill.watered),
  );
  if (tick % 100 === 99) run = audit(run);
}
assert.equal(maxJ, 0);
assert.equal(maxMl, 0);
console.log(
  '1200 ticks, 12 reloads, worst discrepancy',
  maxMl,
  maxJ,
  run.battery,
  run.homestead!.ledger.rain,
);
