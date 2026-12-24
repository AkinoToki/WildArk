/** Offline review house. The shipped blueprint passes the same checks as the editor. */
import { strict as assert } from 'node:assert';
import { mkdirSync, readFileSync, existsSync, writeFileSync } from 'node:fs';
import { entryEdge, rectangle } from '../src/recovery/sim/floorPlan';
import {
  assignPurpose,
  paintRoom,
  zoneAt,
  roomsOn,
  missingPieces,
  type Purpose,
} from '../src/recovery/sim/roomStyles';
import { moveSet, roomSet, setIssue } from '../src/recovery/sim/furnitureSets';
import {
  preset,
  validDesign,
  planIssue,
  type Furnishing,
  type StudioDesign,
} from '../src/recovery/sim/studio';
import { routeError } from '../src/recovery/sim/roomRoutes';
import { parseDraft } from '../src/recovery/view/StudioDraft';
import { RecoveryStore, validateSnapshot } from '../src/recovery/storage/store';
import { verifyConservation } from '../src/recovery/sim/engine';
let d: StudioDesign = { ...preset('lodge'), width: 10, depth: 8, lighting: 1, roof: 'flat', palette: 0 };
const corners = rectangle(d);
d.outline = [...entryEdge(d), ...corners.slice(1), corners[0]];
d.exits = [
  { edge: 2, at: 2 },
  { edge: 3, at: 5 },
  { edge: 4, at: 6.75 },
];
d.dividers = [
  { level: 0, door: true, a: { x: -5, z: 0 }, b: { x: 5, z: 0 } },
  { level: 0, door: true, a: { x: 1.5, z: 0 }, b: { x: 1.5, z: -4 } },
];
const zones = roomsOn(d, 0);
const items: Furnishing[] = [];
function group(key: Purpose, x: number, z: number, floor?: number) {
  const set = roomSet(key, 0, items);
  const next = moveSet(set, { ...set[0], x, z, turn: key === 'dining' ? 1 : 0 });
  const room = zoneAt(zones, x, z);
  if (floor !== undefined) d = paintRoom(assignPurpose(d, 0, room, key), 0, room, 'floorStyle', floor);
  assert.equal(setIssue(d, items, next), '', key);
  items.push(...next);
}
group('lounge', -2, 0.75, 0);
group('kitchen', 2.5, -3.5, 2);
group('sleep', -3.5, -2.75, 1);
group('dining', 2.75, 1.25);
items.push(
  { kind: 'plant', x: -4.25, z: 3.25, angle: 18, level: 0, turn: 0 },
  { kind: 'shelf', x: -4.5, z: -1, turn: 1, level: 0 },
  { kind: 'lamp', x: 3.25, z: 3.5, turn: 1, level: 0, on: true },
);
assert.equal(planIssue(d), '');
assert.ok(validDesign(d));
assert.equal(setIssue(d, [], items), '');
assert.equal(routeError(d, items, 0), '');
for (const s of d.roomStyles!) assert.deepEqual(missingPieces(items, zones, s), []);
const json = JSON.stringify({ format: 'wildark.home.1', design: d, items }, null, 2);
assert.deepEqual(parseDraft(json), { design: d, items });
mkdirSync('.review', { recursive: true });
writeFileSync('.review/Haven-blueprint.json', json);
console.log('Haven verified', items.length);
const store = new RecoveryStore(null);
for (const tag of ['Supper', 'Retrofit', 'Multi']) {
  const file = '.review/' + tag + '-demo.json';
  if (!existsSync(file)) continue;
  const state = store.importJson(readFileSync(file, 'utf8')).snapshot!;
  assert.ok(state && validateSnapshot(state).valid && verifyConservation(state).ok);
  const reloaded = store.importJson(store.exportJson(state)).snapshot!;
  assert.deepEqual(reloaded.homestead, state.homestead);
  const home = reloaded.homestead!.studios![0];
  assert.deepEqual(parseDraft(readFileSync('.review/' + tag + '-blueprint.json', 'utf8')), {
    design: home.design,
    items: home.items,
  });
  console.log(tag, 'save and blueprint verified');
}
