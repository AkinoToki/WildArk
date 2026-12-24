// Run with vite-node after studio-garden-demos.ts. These samples must offer
// actual F positions, including on the terrace, without blocking stairs or
// relying on furniture that is operable only from the design panel.
import { readFileSync } from 'node:fs';
import { applianceAction, reachableFurniture } from '../src/recovery/sim/appliances';
import { hitsDivider } from '../src/recovery/sim/floorPlan';
import { roomContains, roomDoor } from '../src/recovery/sim/roomPlan';
import { furnitureSize, type StudioHouse } from '../src/recovery/sim/studio';
import { inStairwell, stairPath, studioFloor, upperFloor } from '../src/recovery/sim/studioStairs';
import { upperContains } from '../src/recovery/sim/upperPlan';
import { parseDraft } from '../src/recovery/view/StudioDraft';
import { nearEntrance, stairAction } from '../src/recovery/world/HomePassage';

function verifyFloor(name: string, home: StudioHouse, level: number) {
  const { design, items } = home;
  const solids = items.filter((f) => f.level === level && f.kind !== 'rug');
  const targets = new Set(
    solids.filter((f) => applianceAction(f) || ['bed', 'chair', 'sofa', 'cabinet'].includes(f.kind)),
  );
  const entry = roomDoor(design);
  const start = level ? stairPath(design)[2] : { x: entry.x, z: entry.z - 0.85 };
  const contains = level ? upperContains : roomContains;
  const queue = [[Math.round(start.x * 10), Math.round(start.z * 10)]];
  const seen = new Set<string>();
  const sites: string[] = [];
  for (let i = 0; i < queue.length && targets.size; i++) {
    const [a, b] = queue[i],
      key = a + ',' + b;
    if (seen.has(key)) continue;
    seen.add(key);
    const x = a / 10,
      z = b / 10,
      p = { x, z, y: level ? upperFloor : studioFloor };
    if (
      !contains(design, x, z, 0.49) ||
      hitsDivider(design, level, x, z, 0.41) ||
      inStairwell(design, x, z, 0.41)
    )
      continue;
    if (
      solids.some((f) => {
        const size = furnitureSize(f);
        return (
          Math.hypot(
            Math.max(0, Math.abs(f.x - x) - size.w / 2),
            Math.max(0, Math.abs(f.z - z) - size.d / 2),
          ) < 0.405
        );
      })
    )
      continue;
    queue.push([a + 1, b], [a - 1, b], [a, b + 1], [a, b - 1]);
    if (nearEntrance(home, p) || stairAction(home, p)) continue;
    for (const f of reachableFurniture(home, p, level)) {
      if (targets.delete(f)) sites.push(f.kind + '@' + x + ',' + z);
    }
  }
  const label = name + ' · ' + (level + 1) + 'F';
  if (targets.size) throw Error(label + ' unreachable: ' + JSON.stringify([...targets]));
  console.log(label, sites.join(' '));
}

for (const name of ['sky', 'terrace', 'balcony', 'atrium']) {
  const draft = parseDraft(readFileSync('.review/' + name + '-blueprint.json', 'utf8'));
  if (!draft || draft.design.floors !== 2) throw Error('Expected a two-storey sample: ' + name);
  const home = { ...draft, id: 1, at: { x: 0, y: 0, z: 0, turn: 0 } };
  for (const level of [0, 1]) verifyFloor(name, home, level);
}
