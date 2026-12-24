import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { RecoveryStore, validateSnapshot } from '../src/recovery/storage/store';
import { preset, dismantle, buildStudio, furnishedError, type Furnishing } from '../src/recovery/sim/studio';
import { roofGarden } from '../src/recovery/view/StudioPlans';
import { makeDraft, parseDraft } from '../src/recovery/view/StudioDraft';
import { routeError } from '../src/recovery/sim/roomRoutes';

mkdirSync('.review', { recursive: true });
const store = new RecoveryStore(null);
for (const kind of ['sky', 'terrace', 'balcony', 'atrium'] as const) {
  const d = roofGarden(preset(), kind);
  d.lighting = kind === 'atrium' ? 2 : 1;
  d.roomStyles = [
    { level: 0, room: 0, floorStyle: 1, wallStyle: 0 },
    { level: 1, room: 0, floorStyle: 2, wallStyle: 2 },
  ];
  d.decor = {
    lower: { frame: 1, art: 1, curtain: 1, rug: 1 },
    upper: { frame: 2, curtain: 2, art: 2, rug: 2 },
  };
  const items: Furnishing[] = [];
  const put = (kind: Furnishing['kind'], x: number, z: number, turn = 0, level = 0) => {
    const f = { kind, x, z, turn, level };
    const error = furnishedError(d, items, f);
    if (error) throw Error(JSON.stringify(f) + ' ' + error);
    items.push(f);
  };
  if (kind === 'sky') {
    put('rug', -1.75, 0.75);
    put('sofa', -1.75, 0.25);
    put('plant', -3.5, 2.5);
    put('cabinet', -2, 2.5, 2);
    put('stove', -3.25, -1.5, 1);
    put('shelf', -1.75, -1);
    put('desk', 0.5, -1);
    put('chair', 0.5, 0, 2);
    put('bed', 1.5, -0.25, 1, 1);
    put('lamp', 2, 1, 0, 1);
    put('chair', -2.75, 3.25, 1, 1);
    put('table', -1.5, 3.25, 0, 1);
    put('plant', -3.5, 4, 0, 1);
    put('plant', 3.5, 4, 0, 1);
    put('sofa', 2, 3.75, 2, 1);
    put('rug', 2, 3.25, 0, 1);
  } else items.push(...makeDraft(d).items);
  const state = store.importJson(readFileSync('tests/fixtures/Duplex-demo.json', 'utf8')).snapshot!;
  const h = state.homestead!,
    at = h.studios![0].at,
    feet = { x: 48.5, y: 0, z: 3.5 };
  if (!dismantle(h, 1, feet)) throw Error('dismantle');
  const error = buildStudio(h, d, { ...at, x: 44.5, z: 5.5 }, { ...feet, x: 51 }, items);
  if (error) throw Error(error);
  state.header.revision += 2;
  if (!validateSnapshot(state).valid) throw Error('resource audit');
  for (const level of [0, 1]) {
    const issue = routeError(d, items, level, undefined, true);
    if (issue) throw Error(kind + ' ' + level + issue);
  }
  const save = store.exportJson(state);
  const draft = JSON.stringify({ format: 'wildark.home.1', design: d, items }, null, 2);
  if (!store.importJson(save).snapshot || !parseDraft(draft)) throw Error('round trip');
  writeFileSync('.review/' + kind + '-demo.json', save);
  writeFileSync('.review/' + kind + '-blueprint.json', draft);
  console.log(kind, items.length);
}

// A small, starter-budget house where the chair and sideboard share one
// usable standing area. The browser test switches targets without walking.
const living = JSON.stringify(
  {
    format: 'wildark.home.1',
    design: { ...preset(), lighting: 1 },
    items: [
      { kind: 'chair', x: -1.75, z: 1.5, turn: 1, level: 0 },
      { kind: 'cabinet', x: -1.25, z: 0.5, turn: 0, level: 0 },
      { kind: 'stove', x: 2.25, z: -0.5, turn: 3, level: 0 },
      { kind: 'lamp', x: -2.5, z: 1.5, turn: 0, level: 0 },
      { kind: 'rug', x: 0, z: 0.25, turn: 0, level: 0 },
    ],
  },
  null,
  2,
);
if (!parseDraft(living)) throw Error('invalid living room');
writeFileSync('.review/Life-blueprint.json', living);
