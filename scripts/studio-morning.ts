import { strict as assert } from 'node:assert';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { applyEcologyAction } from '../src/recovery/sim/ecology';
import { verifyConservation } from '../src/recovery/sim/engine';
import { transferLocker } from '../src/recovery/sim/homestead';
import { validLayout, validDesign, furnishedError } from '../src/recovery/sim/studio';
import { routeError } from '../src/recovery/sim/roomRoutes';
import { RecoveryStore, validateSnapshot } from '../src/recovery/storage/store';
import { homeOptions } from '../src/recovery/world/HomeActions';
import { parseDraft } from '../src/recovery/view/StudioDraft';
const store = new RecoveryStore(null);
const read = (tag: string) =>
  store.importJson(readFileSync('.review/' + tag + '-demo.json', 'utf8')).snapshot!;
for (const tag of ['Supper', 'Multi', 'Evening']) {
  if (!existsSync('.review/' + tag + '-demo.json')) continue;
  const state = read(tag);
  assert.ok(validateSnapshot(state).valid && verifyConservation(state).ok);
  const loaded = store.importJson(store.exportJson(state)).snapshot!;
  assert.deepEqual(loaded.homestead, state.homestead);
  console.log(tag, 'verified');
}
const state = read('Supper'),
  home = state.homestead!.studios![0];
const { design: d, items } = home;
assert.ok(applyEcologyAction(state, 'cook').ok);
d.lighting = 0;
d.decor = { lower: { curtain: 1, rug: 2 } };
items.length = 0;
items.push(
  { kind: 'bed', x: -1.75, z: 0.5, turn: 0, level: 0 },
  {
    kind: 'cabinet',
    x: 0,
    z: -2,
    turn: 0,
    level: 0,
    surface: [
      { kind: 'fern', u: -7, v: 0, turn: 0 },
      { kind: 'books', u: 5, v: 0, turn: 0 },
    ],
  },
  { kind: 'chair', x: 1.25, z: 0.25, turn: 1, level: 0, bundle: 1 },
  {
    kind: 'table',
    x: 2.5,
    z: 0.25,
    turn: 1,
    level: 0,
    bundle: 1,
    surface: [
      { kind: 'cup', u: 4, v: 0, turn: 0 },
      { kind: 'lantern', u: -7, v: 2, turn: 0, beam: { tone: 0, power: 2, range: 2 } },
    ],
  },
  { kind: 'stove', x: 2.5, z: -2, turn: 0, level: 0 },
  { kind: 'lamp', x: -2.75, z: -1.5, turn: 0, level: 0, on: true },
  { kind: 'plant', x: 2.75, z: 1.75, turn: 0, level: 0 },
  { kind: 'rug', x: 0, z: 0.75, turn: 0, level: 0 },
);
for (const [i, f] of items.entries())
  assert.equal(
    furnishedError(d, items.slice(0, i), f),
    '',
    f.kind + ' ' + furnishedError(d, items.slice(0, i), f),
  );
console.log(validDesign(d), validLayout(d, items), routeError(d, items, 0));
assert.ok(validDesign(d) && validLayout(d, items));
assert.equal(routeError(d, items, 0), '');
const actions = homeOptions(home, { x: 0, z: -0.625 }, 0, state).map((o) => o.action);
console.log(actions);
for (const action of ['sleep', 'locker', 'meal']) assert.ok(actions.includes(action));
assert.ok(validateSnapshot(state).valid && verifyConservation(state).ok);
const json = store.exportJson(state),
  draft = JSON.stringify({ format: 'wildark.home.1', design: d, items }, null, 2);
assert.deepEqual(parseDraft(draft), { design: d, items });
const next = store.importJson(json).snapshot!;
assert.equal(transferLocker(next.homestead!, 'wood', false, 5), 4);
assert.ok(applyEcologyAction(next, 'eat').ok);
const after = store.importJson(store.exportJson(next)).snapshot!;
assert.ok(verifyConservation(after).ok && validateSnapshot(after).valid);
assert.equal(after.homestead!.locker!.wood, 4);
assert.equal(after.ecology!.ledger.rationsUsed, 1);
assert.deepEqual(after.homestead!.studios![0], home);
writeFileSync('.review/Morning-blueprint.json', draft);
writeFileSync('.review/Morning-demo.json', json);
console.log('Morning ready');
