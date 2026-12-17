import { canCombatUnitAct } from '../arts/ChemistryEngine';
import { CombatDecisionGraph, combatStance, type MoveRule } from './CombatDecisionGraph';
import type { SandboxEntityState } from '../arts/types';

export type AstraMove = 'pulse' | 'well' | 'horizon' | 'rain' | 'volley' | 'helix';
export const astraHp = 900;
export const breakDuration = 4.5;
export interface AstraContext {
  distance: number;
  targetAngle?: number;
  airborne?: boolean;
  active?: boolean;
}
type Skill = MoveRule<AstraMove>;
const opener = { when: { firstDecision: true }, force: true };
const followUp = {
  when: { firstDecision: false, skillExecutionCount: [0, 0] }, force: true,
} as const;
const volley: Skill = {
  id: 'volley', weight: 2, modifiers: [
    { when: { tags: ['airborne'] }, multiply: 3 },
    { when: { distance: [10, 50], targetAngle: [0, .8] }, add: 2 },
  ],
};
const pulse = {
  id: 'pulse', weight: 2, modifiers: [
    { when: { distance: [0, 4] }, multiply: 2 },
    { when: { selfHealth: [0, .3] }, multiply: .5 },
  ],
} satisfies Skill;
const skills: Record<1 | 2 | 3, readonly Skill[]> = {
  1: [
    { ...pulse, modifiers: [opener, ...pulse.modifiers] },
    { id: 'well', weight: 3, cooldown: 10, modifiers: [
      followUp,
      { when: { tags: ['airborne'], skillExecutionCount: [1, Infinity] }, zero: true },
    ] },
    volley,
  ],
  2: [{ id: 'horizon', weight: 5, cooldown: 12, modifiers: [opener] }, volley, pulse],
  3: [
    { id: 'rain', weight: 6, cooldown: 9, modifiers: [opener] },
    { id: 'helix', weight: 5, cooldown: 8, modifiers: [followUp] },
    volley, pulse,
  ],
};

/** A telegraphed choice is held through interruption. Only a successful
 * release commits its draw, execution count and cooldown. */
export class AstraDuel {
  phase: 1 | 2 | 3 = 1;
  poise = 100;
  broken = 0;
  private readonly graph: CombatDecisionGraph<AstraMove>;
  private pending: Skill | null = null;
  private state?: SandboxEntityState;
  private lastHp = astraHp;
  private controlTime: number | null = null;
  private immunity = 0;

  constructor(seed?: number) {
    this.graph = new CombatDecisionGraph(seed);
  }

  stance(ctx: AstraContext, attackReady: boolean) {
    if (this.broken > 0 || (this.state && !canCombatUnitAct(this.state))) return 'wait';
    return combatStance(ctx, attackReady);
  }

  plan(ctx: AstraContext): AstraMove | null {
    if (this.stance(ctx, true) !== 'attack') return null;
    this.pending ??= this.graph.choose(skills[this.phase], {
      ...ctx, tags: ctx.airborne ? ['airborne'] : [],
      selfHealth: this.state ? this.state.hp / this.state.maxHp : 1,
    });
    return this.pending?.id ?? null;
  }

  // Older callers preview the neutral choice without locking it into a telegraph.
  private preview(): Skill {
    const move = this.pending ?? this.graph.choose(skills[this.phase], { distance: 6 });
    if (!move) throw new Error('Each Astra phase needs two unrestricted fallback moves');
    return move;
  }

  get next(): AstraMove { return this.preview().id; }

  // Keep the opening lesson and phase introductions at the original tempo.
  get tempo() {
    const move = this.pending?.id;
    if (move === 'volley') return 1.35;
    if (move === 'horizon' && this.graph.executions(move)) return .85;
    return 1;
  }

  release(): AstraMove {
    const move = this.preview();
    this.graph.commit(move);
    this.pending = null;
    return move.id;
  }

  drain(state: SandboxEntityState, value: number) {
    if (this.broken > 0 || state.destroyed || !Number.isFinite(value) || value <= 0) return;
    this.poise = Math.max(0, this.poise - value);
    if (this.poise <= 1e-6) {
      this.poise = 0;
      this.broken = breakDuration;
      state.isStaggered = true;
    }
  }

  /** Called on a real swept core contact only. Bypass armour, crit and elemental
   * reactions. Do not count the same 140 damage a second time toward poise. */
  overload(state: SandboxEntityState) {
    if (state.destroyed || state.hp <= 0) return 0;
    const damage = Math.min(140, state.hp);
    state.hp -= damage;
    this.lastHp = state.hp;
    this.drain(state, 55);
    return damage;
  }

  /** Observe both controller casts and later Rapier contacts. Only one of the
   * two calls per tick advances timers. Return true to reset the attack clock. */
  sync(state: SandboxEntityState, dt: number): boolean {
    this.state = state;
    if (state.hp <= 0 || state.destroyed) return false;
    this.graph.tick(dt);
    if (this.broken > 0) {
      this.broken -= dt;
      if (this.broken <= 1e-6) {
        this.broken = 0;
        this.poise = 100;
        state.isStaggered = false;
      }
    }
    const controlled = state.isBound || state.isFrozen || state.isStasis;
    if (controlled && this.controlTime === null) {
      this.drain(state, 30);
      this.controlTime = 0;
    } else {
      this.drain(state, Math.max(0, this.lastHp - state.hp) * .2);
    }
    this.lastHp = state.hp;
    this.immunity = Math.max(0, this.immunity - dt);
    if (this.controlTime !== null) this.controlTime += dt;
    if (this.controlTime !== null && (!controlled || this.controlTime >= 2.2 - 1e-6)) {
      if (state.isFrozen) state.temperature = 0;
      state.isBound = state.isFrozen = state.isStasis = false;
      state.stasisTimer = state.boundTimer = 0;
      this.controlTime = null;
      this.immunity = 8;
    }
    state.resistsControl = this.immunity > 0;

    const next = state.hp <= state.maxHp * .30 ? 3 : state.hp <= state.maxHp * .65 ? 2 : 1;
    if (next <= this.phase) return false;
    this.phase = next;
    this.pending = null;
    this.graph.resetPhase();
    return true;
  }
}
