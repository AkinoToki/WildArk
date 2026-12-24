import { expect, it } from 'vitest';
import { outlineArea, fitsOutline } from '../src/recovery/sim/floorPlan';
import { voidLoop as rectLoop } from '../src/recovery/sim/upperPlan';
import { exposedFaces } from '../src/recovery/world/LevelFaces';

const large = rectLoop({ x: 0, z: 0, w: 8, d: 6 });
const small = rectLoop({ x: 0, z: 0, w: 4, d: 4 });
const area = (faces: typeof large[]) => faces.reduce((n, f) => n + outlineArea(f), 0);

it('covers the lower setbacks without filling or doubling the room and deck', () => {
  const deck = rectLoop({ x: 0, z: 3, w: 3, d: 2 });
  expect(exposedFaces(large, large)).toEqual([]);
  expect(area(exposedFaces(large, small, deck))).toBeCloseTo(48 - 16 - 3);
  expect(area(exposedFaces(large, small, small))).toBeCloseTo(48 - 16);
});

it('splits crossing diagonals of independent floors into non-overlapping convex prisms', () => {
  const lower = [{ x: -3, z: -2 }, { x: 3, z: -2 }, { x: 3, z: 2 }];
  const upper = [{ x: -3, z: -2 }, { x: 3, z: -2 }, { x: -3, z: 2 }];
  for (const [a, b] of [[lower, upper], [upper, lower]]) {
    const pieces = exposedFaces(a, b);
    expect(area(pieces)).toBeCloseTo(6);
    expect(pieces.every((p) => p.length === 3)).toBe(true);
    for (let x = -2.94; x < 3; x += .25)
      for (let z = -1.89; z < 2; z += .25)
        expect(pieces.filter((f) => fitsOutline(f, x, z)).length).toBe(
          fitsOutline(a, x, z) && !fitsOutline(b, x, z) ? 1 : 0,
        );
  }
});
