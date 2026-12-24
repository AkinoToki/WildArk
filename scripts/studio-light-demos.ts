import { makeDraft, parseDraft } from '../src/recovery/view/StudioDraft';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { RecoveryStore, validateSnapshot } from '../src/recovery/storage/store';
import {
  preset,
  dismantle,
  buildStudio,
  fitPlanStairs,
  type StudioDesign,
  type Furnishing,
} from '../src/recovery/sim/studio';
import { duplexPlan, samplePlan } from '../src/recovery/view/StudioPlans';
import { routeError } from '../src/recovery/sim/roomRoutes';
import { inStairwell, stairPath, upperFloor, studioFloor } from '../src/recovery/sim/studioStairs';
import { roomContains } from '../src/recovery/sim/roomPlan';
import { hitsDivider } from '../src/recovery/sim/floorPlan';
import { nearbyAppliance, applianceAction } from '../src/recovery/world/HomeFurniture';
import { nearEntrance, stairAction } from '../src/recovery/world/HomePassage';
import { furnitureSize, type StudioHouse } from '../src/recovery/sim/studio';

// Validate the play examples with the actual F prompt priority. Reachable
// rooms alone do not guarantee that a record player can be operated.
function verifySwitches(house: StudioHouse, level: number) {
  const { design: d, items } = house;
  const targets = new Set(items.filter((f) => f.level === level && applianceAction(f)));
  if (!targets.size) return;
  const home = { ...house, at: { x: 0, y: 0, z: 0, turn: 0 as const } };
  const entry = level ? stairPath(d)[2] : { x: 0, z: d.depth / 2 - 0.85 };
  const seen = new Set<string>(),
    queue = [[Math.round(entry.x * 10), Math.round(entry.z * 10)]];
  for (let i = 0; i < queue.length && targets.size; i++) {
    const [a, b] = queue[i],
      key = a + ',' + b;
    if (seen.has(key)) continue;
    seen.add(key);
    const x = a * 0.1,
      z = b * 0.1,
      p = { x, z, y: level ? upperFloor : studioFloor };
    if (
      !roomContains(d, x, z, 0.49) ||
      hitsDivider(d, level, x, z, 0.41) ||
      (d.floors === 2 && inStairwell(d, x, z, 0.41))
    )
      continue;
    if (
      items.some((f) => {
        const size = furnitureSize(f);
        return (
          f.level === level &&
          f.kind !== 'rug' &&
          Math.hypot(
            Math.max(0, Math.abs(x - f.x) - size.w / 2),
            Math.max(0, Math.abs(z - f.z) - size.d / 2),
          ) < 0.405
        );
      })
    )
      continue;
    queue.push([a + 1, b], [a - 1, b], [a, b + 1], [a, b - 1]);
    if (nearEntrance(home, p) || stairAction(home, p)) continue;
    const target = nearbyAppliance(home, p, level);
    if (target) targets.delete(target);
  }
  if (targets.size)
    throw Error('No reachable switch on ' + (level + 1) + 'F: ' + [...targets].map((f) => f.kind));
}

mkdirSync('.review', { recursive: true });
const store = new RecoveryStore(null);
const samples: [string, StudioDesign][] = [
  [
    'Hearth',
    {
      ...duplexPlan(preset())!,
      lighting: 2,
      roomStyles: [
        { level: 0, room: 0, floorStyle: 1, wallStyle: 1 },
        { level: 1, room: 0, floorStyle: 2, wallStyle: 2 },
      ],
    },
  ],
  [
    'Suite13',
    {
      ...samplePlan(preset(), 'suite'),
      lighting: 1,
      roomStyles: [
        { level: 0, room: 0, wallStyle: 0, floorStyle: 1 },
        { level: 0, room: 1, wallStyle: 2, floorStyle: 2 },
        { level: 0, room: 2, wallStyle: 1, floorStyle: 3 },
      ],
    },
  ],
  ['Bay', { ...fitPlanStairs({ ...samplePlan(preset(), 'bay'), floors: 2 })!, lighting: 1, wallStyle: 2 }],
];
for (const [label, d] of samples) {
  const items: Furnishing[] = makeDraft(d).items;
  if (label === 'Hearth') {
    // Move the spare chair upstairs, leaving the listening corner accessible from the front.
    const chair = items.find((f) => f.kind === 'chair' && f.level === 0)!;
    Object.assign(chair, { x: -1, z: 1.5, turn: 1, level: 1 });
    items.push(
      { kind: 'lamp', x: -1.75, z: 1.5, turn: 0, level: 0, on: true },
      { kind: 'stove', x: -1.5, z: -0.5, turn: 0, level: 0, on: true },
      { kind: 'radio', x: -2.5, z: -0.25, turn: 0, level: 0, on: false },
    );
  }
  const state = store.importJson(readFileSync('tests/fixtures/Duplex-demo.json', 'utf8')).snapshot!;
  const h = state.homestead!,
    at = h.studios![0].at;
  const feet = { x: 48.5, y: 0, z: 3.5 };
  if (!dismantle(h, 1, feet)) throw Error('dismantle');
  const error = buildStudio(h, d, at, feet, items);
  if (error) throw Error(error);
  const house = h.studios![0];
  for (let i = 0; i < d.floors; i++) verifySwitches(house, i);
  console.log(
    label,
    JSON.stringify(house.items.map((i) => [i.kind, i.x, i.z, i.level])),
    validateSnapshot(state).valid,
  );
  state.header.revision += 2;
  if (!validateSnapshot(state).valid) throw Error('invalid snapshot');
  for (let i = 0; i < d.floors; i++) if (routeError(d, house.items, i)) throw Error('blocked');
  if (!parseDraft(JSON.stringify({ format: 'wildark.home.1', design: d, items }))) throw Error('blueprint');
  const data = store.exportJson(state);
  if (!store.importJson(data).snapshot) throw Error('cannot import');
  writeFileSync('.review/' + label + '-demo.json', data);
  writeFileSync(
    '.review/' + label + '-blueprint.json',
    JSON.stringify({ format: 'wildark.home.1', design: d, items: house.items }, null, 2),
  );
}
