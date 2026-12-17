import { describe, expect, it } from 'vitest';
import type { SandboxEntityState } from '../src/arts/types';
import { CombatDecisionGraph, combatStance, type MoveRule } from '../src/combat/CombatDecisionGraph';
import { AstraDuel, astraHp, breakDuration } from '../src/combat/AstraDuel';

const target = { distance: 6, targetAngle: -.3, selfHealth: .4, tags: ['flying', 'close'] };

describe('combat decision graph', () => {
  it('requires every mask including the facing cone, health, tags, count and phase opener', () => {
    const graph = new CombatDecisionGraph();
    const rules: MoveRule<string>[] = [{ id: 'a', weight: 1, when: {
      distance: [5, 6], targetAngle: [0, .3], selfHealth: [.4, 1], tags: ['flying', 'close'],
      firstDecision: true, skillExecutionCount: [0, 0],
    } }];
    expect(graph.choose(rules, target)).toBe(rules[0]);
    for (const patch of [{ distance: 7 }, { targetAngle: -.31 }, { selfHealth: .39 }, { tags: ['close'] }]) {
      expect(graph.choose(rules, { ...target, ...patch })).toBeNull();
    }
    graph.commit({ id: 'b', weight: 1 });
    expect(graph.choose(rules, target)).toBeNull();
    graph.resetPhase();
    expect(graph.choose(rules, target)).toBe(rules[0]);
  });

  it('applies multiply then add, gives force priority and treats zero as an absolute veto', () => {
    const graph = new CombatDecisionGraph(0x80000000); // half-way through the weighted pool
    const a: MoveRule<string> = { id: 'a', weight: 2 };
    const b = { id: 'b', weight: 5 };
    const force = { when: {}, force: true };
    expect(graph.choose([a, b], target)).toBe(b);
    a.modifiers = [{ when: {}, multiply: 2, add: 2 }];
    expect(graph.choose([a, b], target)).toBe(a);
    const forced = { ...b, modifiers: [force] };
    expect(graph.choose([a, forced], target)).toBe(forced);
    a.modifiers = [force];
    expect(graph.choose([a, forced], target)).toBe(a);
    a.modifiers = [force, { when: {}, zero: true }, { when: {}, add: 99 }];
    expect(graph.choose([a, b], target)).toBe(b);
  });

  it('cannot force a repeat or bypass cooldown, including dependencies on another skill', () => {
    const graph = new CombatDecisionGraph();
    const a = { id: 'a', weight: 1, cooldown: 2, modifiers: [{ when: {}, force: true }] };
    const b = { id: 'b', weight: 1 };
    const c = { id: 'c', weight: 1, when: { cooldownReady: 'a' } };
    graph.commit(a);
    expect(graph.choose([a, b, c], target)).toBe(b);
    graph.commit(b);
    graph.tick(1.99);
    expect(graph.choose([a, b, c], target)).toBeNull();
    graph.tick(.01);
    expect(graph.choose([a, b, c], target)).toBe(a);
    expect(graph.choose([c], target)).toBe(c);
  });

  it('waits safely for a valid target or a positive weight and separates movement from attack', () => {
    const graph = new CombatDecisionGraph();
    for (const patch of [{ active: false }, { distance: NaN }, { selfHealth: 0 }]) {
      const ctx = { ...target, ...patch };
      expect(graph.choose([{ id: 'a', weight: 1 }], ctx)).toBeNull();
      expect(combatStance(ctx, true)).toBe('wait');
    }
    expect(graph.choose([{ id: 'a', weight: 0 }], target)).toBeNull();
    expect([1, 5, 12].map(distance => combatStance({ distance }, false))).toEqual(['retreat', 'strafe', 'approach']);
    expect(combatStance(target, true)).toBe('attack');
  });
});

const boss = (): SandboxEntityState => ({
  id: 'astra', label: 'Astra', traits: new Set(['CombatUnit']), hp: astraHp, maxHp: astraHp,
  mass: 1, weightTier: 1, temperature: 0, isBurning: false, isScorched: false,
  isFrozen: false, isBound: false, boundTimer: 0, isStasis: false, stasisTimer: 0,
  isJammed: false, jamTimer: 0, volatileArmed: false, volatileTimer: 0, destroyed: false,
});

describe('Astra decisions', () => {
  it('replays seeded releases independent of previews and never repeats', () => {
    const run = (seed: number, previews: number) => {
      const duel = new AstraDuel(seed), state = boss();
      return Array.from({ length: 20 }, () => {
        duel.sync(state, 7);
        for (let i = 0; i < previews; i++) void duel.next;
        const planned = duel.plan(target);
        expect(duel.plan({ distance: 18, airborne: true })).toBe(planned);
        expect(duel.next).toBe(planned);
        return duel.release();
      });
    };
    const first = run(12, 0);
    expect(first.slice(0, 2)).toEqual(['pulse', 'well']);
    expect(first.every((move, index) => move !== first[index - 1])).toBe(true);
    expect(run(12, 20)).toEqual(first);
    expect(run(13, 0)).not.toEqual(first);
  });

  it('holds a pending turn through cancellation, blocks during stagger and replaces it on phase change', () => {
    const duel = new AstraDuel(), state = boss();
    expect(duel.release()).toBe('pulse');
    expect(duel.plan({ distance: 16, airborne: true })).toBe('well');
    state.isFrozen = true;
    duel.sync(state, 0);
    expect(duel.plan(target)).toBeNull();
    duel.sync(state, 2.2);
    expect(duel.plan(target)).toBe('well');
    expect(duel.plan({ ...target, active: false })).toBeNull();
    state.hp = astraHp * .65;
    expect(duel.sync(state, 0)).toBe(true);
    expect(duel.plan(target)).toBe('horizon');
    duel.drain(state, 100);
    expect(duel.stance(target, true)).toBe('wait');
    expect(duel.plan(target)).toBeNull();
    duel.sync(state, breakDuration);
    expect(duel.release()).toBe('horizon');
    state.hp = astraHp * .3;
    expect(duel.sync(state, 0)).toBe(true);
    expect(duel.plan(target)).toBe('rain');
    expect(duel.release()).toBe('rain');
    expect(duel.plan(target)).toBe('helix');
    expect(duel.release()).toBe('helix');
    state.hp = 0;
    duel.sync(state, 0);
    expect(duel.plan(target)).toBeNull();
  });
});
