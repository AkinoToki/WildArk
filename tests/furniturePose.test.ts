import { expect, it } from 'vitest';
import {
  furnitureDegrees,
  setFurnitureDegrees,
  footprint,
  gapSquared,
  itemsOverlap,
  crossesFurniture,
  outerSize,
} from '../src/recovery/sim/furniturePose';
import { type Furnishing } from '../src/recovery/sim/studio';

const sofa = (x: number, z: number, degrees: number) => {
  const f: Furnishing = { kind: 'sofa', x, z, level: 0, turn: 0 };
  setFurnitureDegrees(f, degrees);
  return footprint(f);
};

it('keeps integer degrees and the original cardinal format', () => {
  const f = { turn: 0 };
  for (let i = -360; i < 720; i++) {
    setFurnitureDegrees(f, i);
    expect(furnitureDegrees(f)).toBe((i + 360) % 360);
    if (i % 90 === 0) expect(f).toEqual({ turn: ((i + 360) % 360) / 90 });
  }
  expect(outerSize(sofa(0, 0, 90))).toEqual({ w: 1, d: 2 });
  expect(outerSize(sofa(0, 0, 270))).toEqual({ w: 1, d: 2 });
});

it('allows clear corners between parallel sofas and rejects a crossed seat', () => {
  const a = sofa(0, 0, 45);
  expect(itemsOverlap(a, sofa(0.75, 0.75, 45))).toBe(false);
  expect(itemsOverlap(a, sofa(0.75, 0.75, 135))).toBe(true);
  expect(itemsOverlap(a, sofa(0.5, 0.75, 45))).toBe(true);
  expect(itemsOverlap(a, sofa(0, Math.SQRT2, 45))).toBe(false);
  expect(itemsOverlap(sofa(0.75, 0.75, 135), a)).toBe(true);
});

it('checks a circular visitor and interaction rays in local coordinates', () => {
  const f = sofa(0, 0, 45);
  expect(gapSquared(f, 0.75, 0.75)).toBeCloseTo((0.75 * Math.SQRT2 - 0.5) ** 2);
  expect(gapSquared(f, 0.75, -0.75)).toBeLessThan(0.4 ** 2);
  expect(crossesFurniture(f, { x: 0.75, z: 0.75 }, { x: 0, z: 1 })).toBe(false);
  expect(crossesFurniture(f, { x: 0.75, z: 0.75 }, { x: 0, z: 0 })).toBe(true);
});
