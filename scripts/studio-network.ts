import { editRule, editCircuit } from '../src/recovery/sim/homeRules';
import { branchAction, outlets } from '../src/recovery/sim/branchService';
import { cycleLink, balanced } from '../src/recovery/sim/intertie';
import { deployTwinLines, stepFactory, verifyFactoryConservation } from '../src/recovery/sim/factory';
import { transfer } from '../src/recovery/sim/fieldTrade';
import { useStation, stations } from '../src/recovery/sim/homestead';
import { buildStudio, preset } from '../src/recovery/sim/studio';
import { strict as assert } from 'node:assert';
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { RecoveryStore, validateSnapshot } from '../src/recovery/storage/store';
import { verifyConservation, stepRecovery, collectFactoryToBag } from '../src/recovery/sim/engine';
import { toggleDraw } from '../src/recovery/sim/flow';
import { breaker } from '../src/recovery/sim/homePower';
const auditOnly = process.argv.includes('--audit');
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
  (f) => f.endsWith('-demo.json') && (auditOnly || !['Network-demo.json', 'Branch-demo.json'].includes(f)),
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

// Separate cold start to exercise the power deficit before production settles.
{
  const trial = read('Flow'),
    tf = trial.factory!,
    sender = trial.homestead!.studios![0];
  deployTwinLines(tf);
  tf.sourceW = 14000;
  for (const k of ['power', 'water'] as const) {
    cycleLink(sender, k);
    cycleLink(sender, k);
  }
  cycleLink(sender, 'industrial');
  for (let i = 0; i < 135; i++) {
    stepRecovery(trial);
    assert.ok(balanced(trial.homestead, tf));
    assert.ok(verifyFactoryConservation(tf).ok);
    assert.equal(sender.rain!.link!.outJ, tf.intertie!.inJ);
    assert.equal(sender.rain!.link!.outMl, tf.intertie!.inMl);
  }
  audit(trial);
  console.log('cold start', tf.intertie);
  assert.ok(tf.intertie!.inJ > 0 && tf.intertie!.inMl > 0);
}

const h = state.homestead!,
  s = h.studios![0],
  f = state.factory!;
deployTwinLines(f);
for (let i = 0; i < 340; i++) stepFactory(f);
console.log(collectFactoryToBag(state), transfer(state, 'roadBrick'));
for (let i = 0; i < 3; i++) {
  h.stops[i].cooldown = 0;
  useStation(h, i, stations[i]);
}
h.ledger.prunings++;
h.cargo.wood += 3;
h.cargo.seed++;
console.log(h.cargo);
let issue = '';
for (const z of [15, 20, 25, 30, -20, -25]) {
  issue = buildStudio(h, preset(), { x: 45, y: 0, z, turn: 1 }, { x: 49, y: 0, z }, []);
  if (!issue) break;
}
assert.equal(issue, '');
const peer = h.studios![1];
for (const k of ['power', 'water'] as const) cycleLink(peer, k);
f.sourceW = 14000;
console.log('Ready', peer.at, outlets(s));
audit(state);
if (!auditOnly) writeFileSync('.review/Network-demo.json', store.exportJson(state));

// Build the exact clocked contact diagram used by the browser scenario.
for (let i = 0; i < 5; i++) editRule(s, 0, 'sensor');
editCircuit(s, 0, 'gate');
editCircuit(s, 0, 'delay');
for (let i = 0; i < 3; i++) editRule(s, 0, 'output');
editRule(s, 0, 'enabled');
for (let i = 0; i < 3; i++) stepRecovery(state);
const clone = audit(state);
for (let i = 0; i < 2; i++) {
  stepRecovery(state);
  stepRecovery(clone);
  assert.deepEqual(state.homestead, clone.homestead);
  assert.deepEqual(state.factory, clone.factory);
}
assert.equal(s.rain!.rules!.slots[0].active, true);
const key = outlets(s)[0];
branchAction(s, key, 'leak');
for (let i = 0; i < 3; i++) stepRecovery(state);
assert.equal(s.rain!.guard!.lost, 15);
assert.equal(s.rain!.service!.sites[key].delay, 3);
assert.match(toggleDraw(s, s.items[1]), /开始/);
assert.match(toggleDraw(s, s.items[0]), /未接通/);
for (let i = 0; i < 60; i++) stepRecovery(state);
assert.equal(s.rain!.bath!.washed, 100);
const branchDemo = store.exportJson(audit(state));
if (!auditOnly) writeFileSync('.review/Branch-demo.json', branchDemo);
branchAction(s, key, 'repair');
branchAction(s, key, 'repair');
let run = audit(state);
branchAction(run.homestead!.studios![0], key, 'repair');
const home = run.homestead!.studios![0];
for (const channel of ['water', 'power'] as const) {
  cycleLink(home, channel);
  cycleLink(home, channel);
}
cycleLink(home, 'industrial');
for (const m of run.factory!.machines) if (m.kind === 'waterPump') m.enabled = false;
let support = 0,
  feed = 0;
const start = performance.now();
for (let i = 0; i < 5000; i++) {
  const h = run.homestead!,
    [a, b] = h.studios!,
    f = run.factory!,
    r = a.rain!,
    l = r.link!,
    other = b.rain!.link!;
  if (i % 300 === 200) cycleLink(a, 'power');
  if (i % 161 === 84) cycleLink(b, 'power');
  if (i % 193 === 21) cycleLink(b, 'water');
  if (i % 237 === 149) cycleLink(a, 'water');
  if (i % 197 === 0) toggleDraw(a, a.items[1]);
  if (i % 371 === 201) branchAction(a, key, 'clog');
  if (i % 371 === 271) branchAction(a, key, 'auto');
  if (i % 77 === 76) breaker(b);
  if (i % 301 === 77) f.sourceW = f.sourceW === 14000 ? 24000 : 14000;
  const gridJ = run.battery.energyJ,
    old = f.intertie,
    oldIn = old?.inJ ?? 0,
    oldOut = old?.outJ ?? 0;
  const result = stepRecovery(run);
  assert.equal(gridJ - run.battery.energyJ, result.energySpentJ);
  assert.ok(balanced(h, f));
  assert.ok(verifyFactoryConservation(f).ok);
  const ind = f.intertie!;
  assert.equal(ind.boostW, (ind.inJ - oldIn) * 10);
  assert.equal(ind.feedW, (ind.outJ - oldOut) * 10);
  assert.ok(f.allocatedW + ind.feedW <= f.sourceW + ind.boostW);
  support += ind.boostW / 10;
  feed += ind.feedW / 10;
  assert.equal(l.outMl + other.outMl, l.inMl + other.inMl + ind.inMl);
  assert.equal(l.outJ + other.outJ + ind.outJ, l.inJ + other.inJ + ind.inJ);
  for (const s of [a, b]) {
    const p = s.rain!.plant!,
      link = s.rain!.link!;
    assert.equal(p.produced + link.inJ, p.charge + p.used + p.curtailed + link.outJ);
  }
  const rain = h.ledger.rain!;
  const held = h.studios!.reduce((n, s) => {
    const r = s.rain!,
      t = r.bath;
    return (
      n +
      r.tankMl +
      (t?.clean ?? 0) +
      (t?.grey ?? 0) +
      (t?.boiler?.hot ?? 0) +
      [...Object.values(r.pools), ...Object.values(r.film ?? {})].reduce((v, a) => v + a, 0)
    );
  }, 0);
  assert.equal(rain.input, held + rain.dried + rain.drained + rain.overflow + rain.watered + ind.inMl);
  if (i % 100 === 99) run = audit(run);
}
const result = run.factory!.intertie!;
console.log(
  'Totals',
  result,
  run.homestead!.studios!.map((z) => z.rain!.link),
  run.homestead!.ledger.rain,
  'ms',
  performance.now() - start,
);
assert.ok(feed > 0 && result.inMl > 0);
for (const field of ['branch', 'timer', 'link', 'factory']) {
  const bad = structuredClone(run),
    r = bad.homestead!.studios![0].rain!;
  if (field === 'timer') r.rules!.slots[0].circuit!.wait = 900;
  if (field === 'branch') r.service!.sites[key].work = 32;
  if (field === 'link') r.link!.inJ += 10;
  if (field === 'factory') bad.factory!.intertie!.inMl += 100;
  assert.equal(validateSnapshot(bad).valid, false, field);
}
console.log('5000 steps, 50 reloads passed', support, feed);
