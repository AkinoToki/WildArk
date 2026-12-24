import { it, expect } from 'vitest';
import { Vector3 } from 'three';
import {
  surfaceIssue,
  localSurface,
  snapObject,
  surfacePoint,
  topOf,
  type Ornament,
} from '../src/recovery/sim/surface';
import { preset, validLayout, type Furnishing } from '../src/recovery/sim/studio';
import { roomSet, moveSet } from '../src/recovery/sim/furnitureSets';
import { buildFurniture } from '../src/recovery/world/StudioInterior';
import { furnitureYaw } from '../src/recovery/sim/furniturePose';
import { parseDraft } from '../src/recovery/view/StudioDraft';
const cup: Ornament = { kind: 'cup', u: 0, v: 0, turn: 0 };
const table: Furnishing = { kind: 'table', turn: 1, angle: 27, x: -1, z: 0, level: 0 };
it.each(['desk', 'table', 'cabinet'] as const)(
  'anchors to the rendered %s even after oblique rotation',
  (kind) => {
    const f = { ...table, kind };
    const obj = snapObject(f, cup, { x: 0.43, z: -0.028 });
    expect([obj.u, obj.v]).toEqual([9, 0]);
    const point = surfacePoint(f, obj);
    expect(snapObject(f, cup, localSurface(f, point))).toEqual(obj);
    const model = buildFurniture(kind, undefined, 0, { ...f, surface: [obj] });
    model.position.set(f.x, 0, f.z);
    model.rotation.y = furnitureYaw(f);
    const pos = model.getObjectByName('top-cup')!.getWorldPosition(new Vector3());
    expect(pos.x).toBeCloseTo(point.x);
    expect(pos.z).toBeCloseTo(point.z);
    expect(pos.y).toBeCloseTo(topOf(f)!.y);
    expect(surfaceIssue({ ...f, surface: [snapObject(f, cup, { x: 1, z: 1 })] })).toBe('');
  },
);
it('refuses overlap, unsupported hosts, forged lamps and out-of-bounds props', () => {
  const test = (surface: Ornament[]) => validLayout(preset(), [{ ...table, surface }]);
  expect(test([])).toBe(true);
  for (const list of [
    [cup, cup],
    [{ ...cup, u: 14 }],
    [{ ...cup, u: 1.5 }],
    [{ ...cup, beam: { tone: 0, power: 1, range: 1 } }],
    [{ ...cup, kind: 'lantern', beam: { tone: 9, power: 2, range: 1 } }],
    [null],
  ])
    expect(test(list as Ornament[])).toBe(false);
  expect(surfaceIssue({ ...table, kind: 'sofa', surface: [cup] })).toBeTruthy();
});
it('moves a lamp on a cabinet with the whole kitchen and keeps exact cells across blueprint import', () => {
  const set = roomSet('kitchen', 0, []);
  set[1].surface = [{ ...cup, kind: 'lantern', u: 6 }];
  const moved = moveSet(set, { ...set[0], x: 1.75, z: 1, turn: 1 });
  expect(surfacePoint(moved[1], moved[1].surface![0]).z).toBeCloseTo(-0.8);
  const parsed = parseDraft(JSON.stringify({ format: 'wildark.home.1', design: preset(), items: moved }));
  expect(parsed?.items).toEqual(moved);
});
