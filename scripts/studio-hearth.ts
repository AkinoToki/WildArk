import { strict as assert } from 'node:assert';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { simmer } from '../src/recovery/sim/kitchen';
import { verifyConservation } from '../src/recovery/sim/engine';
import { craft, projectKeys } from '../src/recovery/sim/crafts';
import { newClimate } from '../src/recovery/sim/climate';
import { validLayout, validDesign, furnishedError } from '../src/recovery/sim/studio';
import { routeError } from '../src/recovery/sim/roomRoutes';
import { RecoveryStore, validateSnapshot } from '../src/recovery/storage/store';
import { homeOptions } from '../src/recovery/world/HomeActions';
import { parseDraft } from '../src/recovery/view/StudioDraft';
const store = new RecoveryStore(null);
const read = (tag: string) =>
  store.importJson(readFileSync('.review/' + tag + '-demo.json', 'utf8')).snapshot!;
for (const tag of ['Supper', 'Multi', 'Evening', 'Morning']) {
  if (!existsSync('.review/' + tag + '-demo.json')) continue;
  const state = read(tag);
  assert.ok(validateSnapshot(state).valid && verifyConservation(state).ok);
  const loaded = store.importJson(store.exportJson(state)).snapshot!;
  assert.deepEqual(loaded.homestead, state.homestead);
  assert.deepEqual(loaded.ecology, state.ecology);
  console.log(tag, 'verified');
}

const state = read('Supper'),
  home = read('Morning').homestead!.studios![0];
state.homestead!.studios![0] = home;
const { design, items } = home;
items.find((f) => f.kind === 'cabinet')!.x = 2.5;
items.find((f) => f.kind === 'stove')!.x = 0;
state.climate = { ...newClimate(), pace: 6 };
for (const [i, f] of items.entries()) assert.equal(furnishedError(design, items.slice(0, i), f), '', f.kind);
assert.ok(validDesign(design) && validLayout(design, items));
assert.equal(routeError(design, items, 0), '');
const actions = homeOptions(home, { x: 0, z: -0.625 }, 0, state);
console.log(actions.map((o) => o.title));
assert.ok(actions.some((o) => o.dish === 'cake'));
assert.ok(validateSnapshot(state).valid && verifyConservation(state).ok);
const json = store.exportJson(state),
  draft = JSON.stringify({ format: 'wildark.home.1', design, items }, null, 2);
assert.deepEqual(parseDraft(draft), { design, items });
const next = store.importJson(json).snapshot!;
for (const key of projectKeys) assert.ok(craft(next.homestead!, key));
assert.ok(simmer(next, 'cake').ok);
assert.ok(!simmer(next, 'cake').ok);
assert.ok(verifyConservation(next).ok && validateSnapshot(next).valid);
const reload = store.importJson(store.exportJson(next)).snapshot!;
assert.deepEqual(reload.homestead, next.homestead);
assert.deepEqual(reload.ecology, next.ecology);
assert.deepEqual(reload.climate, next.climate);
writeFileSync('.review/Hearth-demo.json', json);
writeFileSync('.review/Hearth-blueprint.json', draft);
console.log('Hearth ready');
