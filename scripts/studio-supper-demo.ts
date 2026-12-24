import { strict as assert } from 'node:assert';
import { mkdirSync, writeFileSync } from 'node:fs';
import { applyEcologyAction } from '../src/recovery/sim/ecology';
import { advanceRecovery, verifyConservation } from '../src/recovery/sim/engine';
import { newHomestead } from '../src/recovery/sim/homestead';
import { buildStudio, furnishedError, preset, type Furnishing } from '../src/recovery/sim/studio';
import { routeError } from '../src/recovery/sim/roomRoutes';
import { RecoveryStore, validateSnapshot, createIrrigatedTrial } from '../src/recovery/storage/store';
import { parseDraft } from '../src/recovery/view/StudioDraft';
import { homeOptions } from '../src/recovery/world/HomeActions';

// Use only paid construction and harvested ingredients. No injected stock or credits.
const state = createIrrigatedTrial();
const h = (state.homestead = newHomestead());
for (const action of ['tapMaple', 'plant', 'water', 'compost'] as const) {
  if (!applyEcologyAction(state, action).ok) throw Error(action);
}
advanceRecovery(state, 130);
if (!applyEcologyAction(state, 'water').ok) throw Error('water');
advanceRecovery(state, 20);
for (const action of ['harvest', 'collectHoney', 'collectSap'] as const) {
  if (!applyEcologyAction(state, action).ok) throw Error(action);
}
const design = {
  ...preset(),
  width: 7,
  lighting: 1 as const,
  decor: { lower: { curtain: 1 as const, rug: 2 as const, art: 1 as const } },
};
const items: Furnishing[] = [
  { kind: 'bed', x: -2.5, z: 1.25, turn: 0, angle: 13, level: 0 },
  { kind: 'stove', x: -1, z: 0.25, turn: 1, angle: 21, level: 0, on: true },
  { kind: 'rug', x: 0, z: 1.5, turn: 0, level: 0 },
  { kind: 'table', x: 1.75, z: 1, turn: 0, angle: 32, level: 0 },
  { kind: 'shelf', x: 1.75, z: -2, turn: 0, level: 0 },
  { kind: 'plant', x: -2.5, z: -2, turn: 0, level: 0 },
  { kind: 'desk', x: -0.5, z: -2, turn: 0, level: 0 },
  { kind: 'lamp', x: 2.5, z: -1, turn: 0, level: 0, on: true },
];
for (const [index, item] of items.entries()) {
  const error = furnishedError(design, items.slice(0, index), item);
  if (error) throw Error(item.kind + ' ' + error);
}
const err = buildStudio(h, design, { x: 45, y: 0.18, z: 4, turn: 1 }, { x: 53.48, y: 0, z: 1.32 }, items);
if (err) throw Error(err);
const route = routeError(design, items, 0, undefined, true);
if (route) throw Error(route);
if (!validateSnapshot(state).valid || !verifyConservation(state).ok) throw Error('snapshot');
const store = new RecoveryStore(null);
const exported = store.exportJson(state);
const draft = JSON.stringify({ format: 'wildark.home.1', design, items }, null, 2);
const home = store.importJson(exported).snapshot?.homestead?.studios?.[0];
assert.ok(home);
assert.deepEqual(home.items, items);
assert.deepEqual(parseDraft(draft)?.items, items);
const actions = homeOptions(home, { x: -1.05, z: 1.6 }, 0, state);
assert.deepEqual(
  actions.map((a) => a.action),
  ['toggle', 'cook', 'eat', 'simmer', 'simmer', 'simmer', 'seat', 'sleep'],
);
mkdirSync('.review', { recursive: true });
writeFileSync('.review/Supper-demo.json', exported);
writeFileSync('.review/Supper-blueprint.json', draft);
console.log(state.ecology?.stock);
