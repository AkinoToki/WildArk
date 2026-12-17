import { describe, expect, it } from 'vitest';
import type { SandboxEntityState } from '../src/arts/types';
import { AstraBrain, astraScale } from '../src/combat/AstraBrain';

const player = { x: -20, y: 0, z: 30 };
const boss: SandboxEntityState = {
  id: 'astra', label: 'Astra', traits: new Set(['CombatUnit']), hp: 900, maxHp: 900,
  mass: 1, weightTier: 1, temperature: 0, isBurning: false, isScorched: false,
  isFrozen: false, isBound: false, boundTimer: 0, isStasis: false, stasisTimer: 0,
  isJammed: false, jamTimer: 0, volatileArmed: false, volatileTimer: 0, destroyed: false,
};

describe('Astra encounter', () => {
  it('shows all six clips from the direct entrance and fires once per flare at different frame rates', () => {
    for (const fps of [30, 60, 137]) {
      const brain = new AstraBrain(-20, 24);
      const clips = new Set<string>();
      const shots: number[] = [];
      let castFrames = 0;
      for (let i = 1; i <= 12 * fps; i++) {
        brain.update(1 / fps, boss, player, true);
        clips.add(brain.clip);
        if (brain.clip === 'Boss_Flare') castFrames++;
        if (brain.fired) {
          shots.push(i / fps);
          expect(brain.clip).toBe('Boss_Flare');
          expect(brain.flareTime).toBeGreaterThanOrEqual(1.65);
          expect(brain.flareTime).toBeLessThanOrEqual(1.65 + 1 / fps + 1e-8);
        }
      }
      expect(clips).toEqual(new Set(['Idle', 'Walk', 'Run', 'Strafe_L', 'Strafe_R', 'Boss_Flare']));
      expect(shots).toHaveLength(2);
      expect(Math.abs(shots[0] - 2.4)).toBeLessThanOrEqual(1 / fps + 1e-8);
      expect(Math.abs(castFrames / fps - 2 * 2.8)).toBeLessThanOrEqual(2 / fps + 1e-8);
    }
  });

  it('faces the player in place before the opening cast and after an interruption', () => {
    const brain = new AstraBrain(-20, 24);
    brain.update(.74, boss, player, true);
    expect(brain).toMatchObject({ x: -20, z: 24, yaw: 0, clip: 'Idle' });
    brain.update(.02, boss, player, true);
    expect(brain.clip).toBe('Boss_Flare');
    brain.update(.1, { ...boss, isBound: true }, player, true);
    brain.update(.74, boss, { x: -3, y: 8, z: 24 }, true);
    expect(brain.yaw).toBeCloseTo(Math.PI / 2);
    expect(brain).toMatchObject({ x: -20, z: 24, clip: 'Idle' });
  });

  it('matches local left, local right and the calibrated rig stride speeds', () => {
    const brain = new AstraBrain(-20, 24);
    const firstSteps = new Set<string>();
    for (let i = 0; i < 720; i++) {
      const { x, z } = brain;
      brain.update(1 / 60, boss, player, true);
      const clip = brain.clip;
      if (clip === 'Idle' || clip === 'Boss_Flare' || firstSteps.has(clip)) continue;
      firstSteps.add(clip);
      const dx = (brain.x - x) * 60, dz = (brain.z - z) * 60;
      const fx = Math.sin(brain.yaw), fz = Math.cos(brain.yaw);
      const forward = clip === 'Run' ? 1.256 : clip === 'Walk' ? .558 : 0;
      const left = clip === 'Strafe_L' ? 1.205 : clip === 'Strafe_R' ? -1.205 : 0;
      expect(dx * fx + dz * fz).toBeCloseTo(forward * astraScale);
      expect(dx * fz - dz * fx).toBeCloseTo(left * astraScale);
    }
    expect(firstSteps.size).toBe(4);
  });

  it('stays inside Z-05 on a long chase and resets position, orientation and action', () => {
    const brain = new AstraBrain(-20, 24);
    let farthest = 0;
    let changes = 0;
    for (let i = 0; i < 1800; i++) {
      const previous = brain.clip;
      brain.update(1 / 30, boss, { ...player, x: -4, z: 34 }, true);
      if (previous !== brain.clip) changes++;
      farthest = Math.max(farthest, Math.hypot(brain.x + 20, brain.z - 24));
    }
    expect(farthest).toBeGreaterThan(3);
    expect(farthest).toBeLessThanOrEqual(4.5 + 1e-8);
    expect(changes).toBeLessThan(70);
    brain.reset();
    expect(brain).toEqual(new AstraBrain(-20, 24));
  });

  it.each([
    { isFrozen: true }, { isStasis: true }, { isBound: true }, { isJammed: true },
    { hp: 0 }, { destroyed: true }, { active: false },
  ])('interrupts before release for %o and never resumes a partially charged cast', flags => {
    const brain = new AstraBrain(-20, 24);
    for (let i = 0; i < 47; i++) brain.update(.05, boss, player, true);
    expect(brain.flareTime).toBeCloseTo(1.6);
    const { x, z, yaw } = brain;
    for (let i = 0; i < 100; i++) {
      brain.update(.05, { ...boss, ...flags }, { ...player, x: 0 }, !('active' in flags));
      expect(brain.fired).toBe(false);
    }
    expect(brain).toMatchObject({ x, z, yaw, clip: 'Idle', flareTime: 0 });
    for (let i = 0; i < 47; i++) {
      brain.update(.05, boss, player, true);
      expect(brain.fired).toBe(false);
    }
    brain.update(.08, boss, player, true);
    expect(brain.fired).toBe(true);
    brain.update(.01, boss, player, true);
    expect(brain.fired).toBe(false);
  });
});
