/** Start with the R17 two-door fixture. Verify an R18 save through the actual store. */
import { strict as assert } from 'node:assert';
import { readFileSync, writeFileSync } from 'node:fs';
import { validDesign, validLayout } from '../src/recovery/sim/studio';
import { routeError } from '../src/recovery/sim/roomRoutes';
import { parseDraft } from '../src/recovery/view/StudioDraft';
import { RecoveryStore, validateSnapshot } from '../src/recovery/storage/store';
import { verifyConservation } from '../src/recovery/sim/engine';

const store = new RecoveryStore(null);
const state = store.importJson(readFileSync('.review/Multi-demo.json', 'utf8')).snapshot!;
const { design, items } = state.homestead!.studios![0];
assert.equal(items[1].kind, 'cabinet');
items[1].surface = [
  { kind: 'lantern', u: -6, v: 0, turn: 0, beam: { power: 3, tone: 0, range: 3 } },
  { kind: 'books', u: 6, v: 0, turn: 0 },
];
items.push({
  kind: 'table',
  level: 0,
  x: 1.75,
  z: 1.5,
  turn: 0,
  surface: [
    { kind: 'cup', u: -7, v: 2, turn: 0 },
    { kind: 'fern', u: 1, v: -3, turn: 0 },
    { kind: 'lantern', u: 9, v: 1, turn: 0, beam: { power: 3, tone: 0, range: 3 } },
  ],
});
design.lighting = 2;
design.hangings = [
  { kind: 'sconce', level: 0, edge: -1, at: 14, height: 18, beam: { power: 3, tone: 2, range: 3 } },
  { kind: 'view', level: 0, edge: -1, at: 54, height: 18 },
];
assert.ok(validDesign(design));
assert.ok(validLayout(design, items));
assert.equal(routeError(design, items, 0), '');
assert.ok(validateSnapshot(state).valid && verifyConservation(state).ok);
const report = store.exportJson(state);
assert.deepEqual(store.importJson(report).snapshot!.homestead, state.homestead);
const plan = JSON.stringify({ format: 'wildark.home.1', design, items }, null, 2);
assert.deepEqual(parseDraft(plan), { design, items });
writeFileSync('.review/Evening-blueprint.json', plan);
writeFileSync('.review/Evening-demo.json', report);
console.log('Evening save, route, conservation and furniture verified');
