import { expect, it } from 'vitest';
import {
  furnishedError,
  validDesign,
  preset,
  furnitureSize,
  validLayout,
  type Furnishing,
} from '../src/recovery/sim/studio';
import { independent, twinPlan } from '../src/recovery/view/StudioPlans';
import { blocksStairs } from '../src/recovery/sim/studioStairs';
import { upperContains } from '../src/recovery/sim/upperPlan';
import { routeError } from '../src/recovery/sim/roomRoutes';
import { parseDraft } from '../src/recovery/view/StudioDraft';

const base = independent({ ...preset(), width: 10, depth: 8 });
const cut = structuredClone(base);
cut.upperOutline.splice(2, 1, { x: -2, z: 4 }, { x: -5, z: 1 });
const twins = twinPlan(base);
it.each([
  { level: 0, x: -3.75, z: -1.5, turn: 1 },
  { level: 1, x: -2.75, z: -1.25, turn: 0 },
])('clears the empty diagonal at the landing on floor $level and still rejects the solid corner', (pose) => {
  for (const mirror of [false, true]) {
    const d = { ...base, stairMirror: mirror };
    const f: Furnishing = {
      ...pose,
      kind: 'sofa',
      angle: 45,
      x: mirror ? -pose.x : pose.x,
      turn: mirror ? 1 - pose.turn : pose.turn,
    };
    const { w, d: depth } = furnitureSize(f);
    expect(blocksStairs(d, f.level, f.x, f.z, w / 2, depth / 2)).toBe(true);
    expect(furnishedError(d, [], f)).toBe('');
    expect(validLayout(d, [f])).toBe(true);
    expect(routeError(d, [f], pose.level)).toBe('');
    expect(furnishedError(d, [], { ...f, turn: 1 - f.turn })).toContain('楼梯');
  }
});
it.each([
  { name: 'chamfer', d: cut, x: -3.75, z: 1, turn: 1 },
  { name: 'first void', d: twins, x: -3, z: -1.25, turn: 0 },
  { name: 'second void', d: twins, x: 0.5, z: -1.25, turn: 0 },
])('uses oriented furniture against $name, including saved blueprints', ({ d, x, z, turn }) => {
  expect(validDesign(d)).toBe(true);
  const f: Furnishing = { x, z, turn, level: 1, angle: 45, kind: 'sofa' };
  const size = furnitureSize(f);
  expect(upperContains(d, x, z, size.w / 2 + 0.1, size.d / 2 + 0.1, true)).toBe(false);
  expect(furnishedError(d, [], f)).toBe('');
  expect(furnishedError(d, [], { ...f, turn: 1 - turn })).toContain('二层');
  expect(parseDraft(JSON.stringify({ format: 'wildark.home.1', design: d, items: [f] }))?.items).toEqual([f]);
});
it('rejects an overhang and preserves a passage to the side deck', () => {
  const sofa: Furnishing = { x: -5, z: 0, kind: 'sofa', turn: 0, angle: 45, level: 1 };
  for (const x of [-4, -5, -5.75, -6.25]) expect(furnishedError(twins, [], { ...sofa, x })).toBeTruthy();
});
it('does not accept a clear void corner if the other end clips a stair rail', () => {
  expect(
    furnishedError(twins, [], { kind: 'sofa', x: 2.5, z: -1.25, turn: 1, level: 1, angle: 45 }),
  ).toContain('楼梯');
});

it('keeps the order of a valid tilted set when legacy stair fitting runs on import', () => {
  const items: Furnishing[] = [
    { kind: 'sofa', x: -3.75, z: -1.5, turn: 1, angle: 45, level: 0 },
    { kind: 'lamp', x: 1, z: 0, turn: 0, level: 0 },
  ];
  expect(parseDraft(JSON.stringify({ format: 'wildark.home.1', design: base, items }))?.items).toEqual(items);
});
