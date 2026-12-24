import { describe, it, expect } from 'vitest';
import { Raycaster, Vector3 } from 'three';
import { buildStairModel } from '../src/recovery/world/StudioStairModel';
import { preset } from '../src/recovery/sim/studio';
import {
  stairPath, stairLimits, studioStairs, inStairwell, blocksStairs, upperPanels, validStairPlacement,
} from '../src/recovery/sim/studioStairs';
import { walkableSolids } from '../src/recovery/world/StudioExterior';

const room = { ...preset(), floors: 2 as const, width: 8, depth: 6 };
describe('Relocating an interior staircase', () => {
  it('clamps run length and door clearance and rejects malformed or impossible offsets', () => {
    expect(stairLimits({ ...room, width: 4, depth: 4 })).toEqual({ inset: 0, forward: 0 });
    for (const stairInset of [null, '1', NaN, Infinity, -0.25, 0.07, 2]) {
      expect(validStairPlacement({ ...room, stairInset: stairInset as number })).toBe(false);
    }
    expect(validStairPlacement({ ...room, stairMirror: 1 as unknown as boolean })).toBe(false);
    expect(validStairPlacement({ ...room, stairForward: 0.25, floors: 1 })).toBe(false);
    expect(validStairPlacement({ ...room, stairForward: 5 })).toBe(false);
    for (let width = 4; width <= 10; width++) for (let depth = 4; depth <= 8; depth++) {
      const spec = { ...room, width, depth };
      const stairInset = stairLimits(spec).inset;
      const stairForward = stairLimits({ ...spec, stairInset }).forward;
      const d = { ...spec, stairInset, stairForward };
      expect(validStairPlacement(d)).toBe(true);
      const { innerX, innerZ, endX, startZ } = studioStairs(d);
      expect(innerX).toBeGreaterThan(0.54);
      expect(innerX - endX + startZ - innerZ).toBeGreaterThanOrEqual(2.999);
    }
  });

  it.each([true, false])('reflects ramps, openings and both landings for mirror = %s', (stairMirror) => {
    const d = { ...room, stairMirror, stairInset: 1, stairForward: 1.5 };
    const { side, innerX, innerZ, endX, startZ, outerX, outerZ } = studioStairs(d);
    const panels = upperPanels(d);
    const expected = (outerX - endX) * (innerZ - outerZ) + (outerX - innerX) * (startZ - innerZ);
    expect(panels.reduce((sum, p) => sum + p.w * p.d, 0)).toBeCloseTo(d.width * d.depth - expected);
    const [base, turn, top] = stairPath(d);
    expect(Math.sign(base.x)).toBe(stairMirror ? -1 : 1);
    expect(blocksStairs(d, 0, base.x, base.z, 0.2, 0.2)).toBe(true);
    expect(blocksStairs(d, 1, top.x, top.z, 0.2, 0.2)).toBe(true);
    for (const { x, z } of [turn, { x: base.x, z: 0 }, { x: 0, z: top.z }]) {
      expect(inStairwell(d, x, z)).toBe(true);
      expect(panels.some((p) => Math.abs(p.x - x) < p.w / 2 && Math.abs(p.z - z) < p.d / 2)).toBe(false);
    }
    const lower = buildStairModel(d, 0), upper = buildStairModel(d, 1);
    for (const root of [lower, upper]) root.updateMatrixWorld(true);
    const ray = (x: number, z: number) => new Raycaster(new Vector3(x, 5, z), new Vector3(0, -1, 0));
    expect(ray(turn.x, turn.z).intersectObject(lower, true)[0].point.y).toBeCloseTo(studioStairs(d).mid, 4);
    for (const [x,z] of [[side * outerX, 0], [0, outerZ]])
      expect(ray(x, z).intersectObject(upper, true)[0].point.y).toBeGreaterThan(.8);
    const solids = walkableSolids(d);
    expect(solids.some((s) => s.x === side * outerX && s.h > 3 && s.w < 0.1)).toBe(true);
    expect(solids.some((s) => s.z === outerZ && s.h > 3 && s.d < 0.1)).toBe(true);
    expect(solids.some((s) => s.roll && Math.sign(s.roll) === -side && s.yaw === 0)).toBe(true);
  });
});
