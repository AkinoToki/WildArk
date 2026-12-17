import { describe, expect, it } from 'vitest';
import type { SandboxEntityState } from '../src/arts/types';
import { EnemyAI, ENEMY_LEASH, hitsShield, SLUG_LUNGE } from '../src/combat/EnemyAI';

const state: SandboxEntityState = {
  id: 'patrol', label: 'patrol', traits: new Set(['CombatUnit', 'MovableBody']),
  mass: 1.8, weightTier: 1, hp: 80, maxHp: 80, temperature: 0,
  isBurning: false, isScorched: false, isFrozen: false, isBound: false, boundTimer: 0,
  isJammed: false, jamTimer: 0, isStasis: false, stasisTimer: 0,
  volatileArmed: false, volatileTimer: 0, destroyed: false,
};
const home = { x: -6, z: 24 };
const close = { x: -6, z: 27 };
const side = { x: -2, z: 24 };

describe('Combat patrols', () => {
  it.each([20, 60, 137])('tracks then commits to a straight lunge at %i Hz', fps => {
    const ai = new EnemyAI('slug', home.x, home.z);
    const at = { ...home };
    const dt = 1 / fps;
    ai.update(dt, state, at, { x: -6, z: 36.1 }, true);
    expect(ai.action).toBe('patrol');
    expect(ai.vx).toBeGreaterThan(0);
    ai.update(dt, state, at, { x: -6, z: 36 }, true);
    expect(ai.action).toBe('chase');
    expect(ai.vz).toBeGreaterThan(3);
    ai.update(dt, state, at, close, true);
    expect(ai.action).toBe('telegraph');
    for (let i = 1; i < Math.ceil(.65 * fps); i++) {
      ai.update(dt, state, at, side, true);
      expect(ai.action).toBe('telegraph');
      expect(ai.progress).toBeCloseTo(i * dt / .65);
      expect(ai.vx).toBe(0);
      expect(ai.vz).toBe(0);
    }
    for (let i = 0; i < Math.ceil(.30 * fps); i++) {
      ai.update(dt, state, at, side, true);
      expect(ai.action).toBe('strike');
      expect(ai.impact).toBe(false);
      expect(ai.vx).toBe(0);
      expect(ai.vz).toBeGreaterThan(0);
      at.z += dt * ai.vz;
    }
    expect(at.z - home.z).toBeCloseTo(SLUG_LUNGE, 6);
    for (let i = 0; i < Math.ceil(.90 * fps); i++) {
      ai.update(dt, state, at, close, true);
      expect(ai.action).toBe('recover');
      expect(ai.vz).toBe(0);
    }
    ai.update(dt, state, at, close, true);
    expect(ai.action).toBe('telegraph');
    expect(ai.yaw).toBeCloseTo(Math.PI);
    ai.reset();
    expect(ai).toEqual(new EnemyAI('slug', home.x, home.z));
  });

  it('opens the shield on a single impact, recovers for 1.4 s and loses protection while burning', () => {
    const ai = new EnemyAI('guard', home.x, home.z);
    const step = () => ai.update(.05, state, home, close, true);
    ai.update(.05, state, home, side, true);
    expect(ai.action).toBe('chase');
    expect(ai.shieldUp).toBe(true);
    for (let i = 0; i < 18; i++) step();
    expect(ai.action).toBe('telegraph');
    expect(ai.shieldUp).toBe(true);
    step();
    expect(ai.action).toBe('strike');
    expect(ai.impact).toBe(true);
    expect(ai.shieldUp).toBe(false);
    for (let i = 0; i < 3; i++) {
      step();
      expect(ai.impact).toBe(false);
    }
    for (let i = 0; i < 28; i++) {
      step();
      expect(ai.action).toBe('recover');
      expect(ai.shieldUp).toBe(false);
    }
    step();
    expect(ai.shieldUp).toBe(true);
    ai.update(.05, { ...state, isBurning: true }, home, close, true);
    expect(ai.shieldUp).toBe(false);
  });

  it('tests the incoming travel direction against a 120 degree shield arc at arbitrary yaw', () => {
    for (const yaw of [0, Math.PI / 2, -1.7]) {
      const hit = (angle: number) => hitsShield(yaw, {
        x: -4 * Math.sin(yaw + angle), z: -4 * Math.cos(yaw + angle),
      });
      expect(hit(0)).toBe(true);
      expect(hit(Math.PI / 3)).toBe(true);
      expect(hit(-Math.PI / 3)).toBe(true);
      expect(hit(Math.PI / 3 + .01)).toBe(false);
      expect(hit(-Math.PI / 3 - .01)).toBe(false);
      expect(hit(Math.PI)).toBe(false);
      expect(hitsShield(yaw, { x: 0, z: 0 })).toBe(false);
    }
  });

  it.each([
    { isFrozen: true }, { isBound: true }, { isStasis: true }, { isJammed: true },
    { isStaggered: true }, { hp: 0 }, { destroyed: true }, { active: false },
  ])('drops windup and any ongoing hit instantly for %o, then requires a fresh windup', flags => {
    for (const kind of ['slug', 'guard'] as const) {
      const ai = new EnemyAI(kind, home.x, home.z);
      const steps = kind === 'slug' ? 13 : 18;
      const step = () => ai.update(.05, state, home, close, true);
      const interrupt = () => {
        ai.update(.05, { ...state, ...flags }, home, close, !('active' in flags));
        expect(ai).toMatchObject({action:'stopped', progress:0, vx:0, vz:0, impact:false, shieldUp:false});
      };
      for (let i = 0; i < steps; i++) step();
      interrupt();
      for (let i = 0; i < steps; i++) step();
      expect(ai.action).toBe('telegraph');
      step();
      expect(ai.action).toBe('strike');
      interrupt();
    }
  });

  it('keeps voluntary motion within the leash and disengages until a thrown body returns home', () => {
    const ai = new EnemyAI('slug', home.x, home.z);
    const at = { ...home };
    const target = { x: home.x + 12, z: home.z };
    for (let i = 0; i < 400; i++) {
      ai.update(.05, state, at, target, true);
      at.x += ai.vx * .05;
      at.z += ai.vz * .05;
      expect(Math.hypot(at.x - home.x, at.z - home.z)).toBeLessThan(ENEMY_LEASH);
    }
    for (const distance of [12, 8, 5, 2.1]) {
      at.x = home.x + distance;
      ai.update(.05, state, at, at, true);
      expect(ai.action).toBe('patrol');
      expect(ai.vx).toBeLessThan(0);
    }
    ai.update(.05, state, home, close, true);
    expect(ai.action).toBe('telegraph');
  });
});
