import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { RecoveryStore, validateSnapshot } from '../src/recovery/storage/store';
import { preset, dismantle, buildStudio } from '../src/recovery/sim/studio';
import { samplePlan } from '../src/recovery/view/StudioPlans';
import { routeError } from '../src/recovery/sim/roomRoutes';
mkdirSync('.review', { recursive: true });
const store = new RecoveryStore(null);
for (const [label, d] of [
  ['Suite', { ...samplePlan(preset(), 'suite'), floorStyle: 1, wallStyle: 2 }],
  ['Mirror', { ...preset(), floors: 2, stairMirror: true, stairInset: 0.5, stairForward: 0.5, wallStyle: 0 }],
] as const) {
  const state = store.importJson(readFileSync('tests/fixtures/Duplex-demo.json', 'utf8')).snapshot!;
  const h = state.homestead!,
    at = h.studios![0].at;
  const feet = { x: 48.5, y: 0, z: 3.5 };
  if (!dismantle(h, 1, feet)) throw Error('dismantle');
  const error = buildStudio(h, d, at, feet);
  if (error) throw Error(error);
  const house = h.studios![0];
  console.log(
    label,
    JSON.stringify(house.items.map((i) => [i.kind, i.x, i.z, i.level])),
    validateSnapshot(state).valid,
  );
  state.header.revision += 2;
  if (!validateSnapshot(state).valid) throw Error('invalid snapshot');
  for (let i = 0; i < d.floors; i++) if (routeError(d, house.items, i)) throw Error('blocked');
  const data = store.exportJson(state);
  if (!store.importJson(data).snapshot) throw Error('cannot import');
  writeFileSync('.review/' + label + '-demo.json', data);
  writeFileSync(
    '.review/' + label + '-blueprint.json',
    JSON.stringify({ format: 'wildark.home.1', design: d, items: house.items }, null, 2),
  );
}
