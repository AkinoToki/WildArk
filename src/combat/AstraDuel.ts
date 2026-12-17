import type { SandboxEntityState } from '../arts/types';

export type AstraMove = 'pulse' | 'well' | 'horizon' | 'rain' | 'volley';
export const astraHp = 900;
export const breakDuration = 4.5;
const sequences: Record<1 | 2 | 3, AstraMove[]> = {
  1: ['pulse', 'well'],
  2: ['horizon', 'volley'],
  3: ['rain', 'volley'],
};

/** The cast clock is independent from the break clock. A cancelled cast does
 * not spend its turn. Only a successful release advances the sequence. */
export class AstraDuel {
  phase: 1 | 2 | 3 = 1;
  poise = 100;
  broken = 0;
  private turn = 0;
  private lastHp = astraHp;
  private controlTime: number | null = null;
  private immunity = 0;

  get next() { return sequences[this.phase][this.turn]; }

  release(): AstraMove {
    const move = this.next;
    this.turn = (this.turn + 1) % sequences[this.phase].length;
    return move;
  }

  private drain(state: SandboxEntityState, value: number) {
    if (this.broken > 0 || state.destroyed) return;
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
    if (state.hp <= 0 || state.destroyed) return false;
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
    this.turn = 0;
    return true;
  }
}
