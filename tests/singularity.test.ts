import { describe, expect, it } from 'vitest';
import { resolveStimulus } from '../src/arts/ChemistryEngine';
import type { SandboxEntityState, WorldTrait } from '../src/arts/types';
import { canOverload, crossesCore, pullDelta } from '../src/combat/Singularity';

const center = { x: -20, y: 1, z: 24 };
const offset = (x: number, y = 0, z = 0) => ({ x: center.x + x, y: center.y + y, z: center.z + z });

function body(...traits: WorldTrait[]): SandboxEntityState {
  return {
    id: 'crate', label: 'crate', traits: new Set(traits), hp: 100, maxHp: 100,
    mass: 2, weightTier: 1, temperature: 0, isBurning: false, isScorched: false,
    isFrozen: false, isBound: false, boundTimer: 0, isStasis: false, stasisTimer: 0,
    isJammed: false, jamTimer: 0, volatileArmed: false, volatileTimer: 0, destroyed: false,
  };
}

describe('Singularity field', () => {
  it('pulls radially in 3D with a bounded, time-scaled acceleration', () => {
    const point = offset(2, -3, 6); // 7 m from centre, halfway to the boundary
    const out = { x: 0, y: 0, z: 0 };
    const dv = pullDelta(center, point, 14, 32, 1 / 60, out);
    expect(dv).toBe(out);
    expect(dv.x).toBeCloseTo(-2 / 7 * .3);
    expect(dv.y).toBeCloseTo(3 / 7 * .3);
    expect(dv.z).toBeCloseTo(-6 / 7 * .3);
    const slower = pullDelta(center, point, 14, 32, 1 / 120, { x: 0, y: 0, z: 0 });
    expect(slower.x * 2).toBeCloseTo(dv.x);
    expect(slower.y * 2).toBeCloseTo(dv.y);
    expect(slower.z * 2).toBeCloseTo(dv.z);
  });

  it('softens the centre, fades at the edge and clears stale velocity outside the field', () => {
    const out = { x: 0, y: 0, z: 0 };
    const speed = (d: number) => -pullDelta(center, offset(d), 9, 32, 1 / 60, out).x;
    expect(speed(.00001)).toBeLessThan(.001);
    expect(speed(.2)).toBeGreaterThan(speed(3));
    expect(speed(3)).toBeGreaterThan(speed(8));
    expect(speed(8.999)).toBeLessThan(.000001);
    for (const point of [center, offset(9), offset(-13)]) {
      Object.assign(out, { x: 2, y: 1, z: 3 });
      expect(pullDelta(center, point, 9, 32, .05, out)).toEqual({ x: 0, y: 0, z: 0 });
    }
    expect(pullDelta(center, offset(1), 9, 32, 0, out)).toEqual({ x: 0, y: 0, z: 0 });
  });

  it('detects a fast pass, a tangent, a vertical miss and a segment moving away', () => {
    expect(crossesCore(center, .58, offset(-2, 1, -5), offset(2, -1, 5))).toBe(true);
    expect(crossesCore(center, .5, offset(-2, .5), offset(2, .5))).toBe(true);
    expect(crossesCore(center, .5, offset(-2, .51), offset(2, .51))).toBe(false);
    expect(crossesCore(center, .5, offset(-2), offset(-1))).toBe(false);
    expect(crossesCore(center, .5, offset(1), offset(2))).toBe(false);
    expect(crossesCore(center, .5, offset(.3), offset(.3))).toBe(true);
    expect(crossesCore(center, .5, offset(.6), offset(.6))).toBe(false);
  });

  it('accepts movable volatile clusters, current fire and charged releases only', () => {
    expect(canOverload(body('MovableBody', 'VolatileOriginium'), false)).toBe(true);
    const crate = body('MovableBody', 'Flammable');
    expect(canOverload(crate, false)).toBe(false);
    resolveStimulus(crate, { phase: 'thermal', tier: 't1', thermalDelta: 85, kineticImpulse: 0, baseDamage: 0 });
    expect(canOverload(crate, false)).toBe(true);
    resolveStimulus(crate, { phase: 'cryo', tier: 't1', thermalDelta: -100, kineticImpulse: 0, baseDamage: 0 });
    expect(canOverload(crate, false)).toBe(false);
    expect(canOverload(crate, true)).toBe(true);
  });

  it('rejects dead, immobilized, static and combat bodies even if they carry energy', () => {
    const crystal = body('MovableBody', 'VolatileOriginium');
    for (const state of [
      { ...crystal, hp: 0 }, { ...crystal, destroyed: true }, { ...crystal, isStasis: true },
      { ...body('Flammable'), isBurning: true }, { ...body('MovableBody', 'CombatUnit'), isBurning: true },
    ]) expect(canOverload(state, true)).toBe(false);
  });
});
