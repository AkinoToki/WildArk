/** Generate a diagonal demonstration and audit actual offline saves if present. */
import { strict as assert } from 'node:assert';
import { mkdirSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { independent } from '../src/recovery/view/StudioPlans';
import { entryFrame } from '../src/recovery/sim/floorPlan';
import { moveDoor } from '../src/recovery/sim/openings';
import { preset, furnishedError, planIssue, type Furnishing, studioCost } from '../src/recovery/sim/studio';
import { RecoveryStore, validateSnapshot } from '../src/recovery/storage/store';
import { verifyConservation } from '../src/recovery/sim/engine';
import { parseDraft } from '../src/recovery/view/StudioDraft';
import { routeError } from '../src/recovery/sim/roomRoutes';

const d = independent({ ...preset(), width: 10, depth: 8, lighting: 1 });
for (const outline of [d.outline, d.upperOutline]) outline.splice(2, 1, { x: -2, z: 4 }, { x: -5, z: 1 });
const design = moveDoor(d, 0, { x: -3.5, z: 2.5 })!;
design.atrium = { x: 0.25, z: 0.25, w: 2, d: 1.5 };
design.balcony = 1.5;
assert.equal(planIssue(design), '');
const items: Furnishing[] = [
  { kind: 'sofa', x: -3.75, z: -1.5, turn: 1, angle: 45, level: 0 },
  { kind: 'sofa', x: -3.75, z: 1, turn: 1, angle: 45, level: 1 },
  { kind: 'rug', x: 0, z: 0, turn: 0, angle: 18, level: 0 },
  { kind: 'table', x: 0, z: 0, turn: 0, angle: 18, level: 0 },
  { kind: 'bed', x: 2, z: 1, turn: 0, angle: 8, level: 0 },
  { kind: 'lamp', x: 2.75, z: -1, turn: 1, level: 0 },
  { kind: 'shelf', x: -1, z: -2, turn: 0, level: 0 },
  { kind: 'plant', x: -1.25, z: 3.25, turn: 0, level: 0 },
  { kind: 'desk', x: 2.5, z: 1.75, turn: 2, angle: 25, level: 1 },
  { kind: 'chair', x: 2.25, z: 2.75, turn: 2, angle: 25, level: 1 },
  { kind: 'lamp', x: 3.5, z: 3.5, turn: 0, level: 1 },
  { kind: 'plant', x: 1.5, z: 4.75, turn: 0, level: 1 },
];
for (const [i, f] of items.entries())
  assert.equal(furnishedError(design, items.slice(0, i), f), '', JSON.stringify(f));
for (const level of [0, 1]) assert.equal(routeError(design, items, level), '');
const json = JSON.stringify({ format: 'wildark.home.1', design, items }, null, 2);
assert.deepEqual(parseDraft(json)?.items, items);
mkdirSync('.review', { recursive: true });
writeFileSync('.review/Diagonal-blueprint.json', json);
console.log('Diagonal door', (entryFrame(design).yaw * 180) / Math.PI);
if (existsSync('.review/Retrofit-demo.json')) {
  const store = new RecoveryStore(null);
  const [old, changed] = ['Supper', 'Retrofit'].map((name) => {
    const state = store.importJson(readFileSync('.review/' + name + '-demo.json', 'utf8')).snapshot!;
    assert.ok(state && validateSnapshot(state).valid && verifyConservation(state).ok);
    const reread = store.importJson(store.exportJson(state)).snapshot!;
    assert.ok(reread.header.revision > state.header.revision);
    assert.deepEqual(reread.homestead, state.homestead);
    assert.deepEqual(reread.ecology, state.ecology);
    return state.homestead!;
  });
  assert.deepEqual(changed.cargo, old.cargo);
  const home = changed.studios![0];
  assert.deepEqual(studioCost(old.studios![0].design), studioCost(home.design));
  assert.deepEqual(parseDraft(readFileSync('.review/Retrofit-blueprint.json', 'utf8')), {
    design: home.design,
    items: home.items,
  });
  console.log('Verified old and remodeled homes, including the ledger and furniture.');
}
