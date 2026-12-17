/** Angles are absolute radians, health a fraction, and ranges include both ends. */
export interface CombatContext {
  distance: number;
  targetAngle?: number;
  selfHealth?: number;
  tags?: readonly string[];
  active?: boolean;
}
type Range = readonly [number, number];
export interface Condition<M extends string> {
  distance?: Range;
  targetAngle?: Range;
  selfHealth?: Range;
  tags?: readonly string[];
  firstDecision?: boolean;
  skillExecutionCount?: Range;
  cooldownReady?: M;
}
export interface MoveRule<M extends string> {
  id: M;
  weight: number;
  cooldown?: number;
  when?: Condition<M>;
  modifiers?: readonly {
    when: Condition<M>;
    multiply?: number;
    add?: number;
    zero?: boolean;
    force?: boolean;
  }[];
}
export type CombatStance = 'approach' | 'strafe' | 'retreat' | 'attack' | 'wait';

export function combatStance(ctx: CombatContext, attackReady: boolean): CombatStance {
  if (ctx.active === false || !Number.isFinite(ctx.distance) || ctx.distance < 0
      || !Number.isFinite(ctx.targetAngle ?? 0) || !((ctx.selfHealth ?? 1) > 0)) return 'wait';
  if (attackReady) return 'attack';
  return ctx.distance < 3 ? 'retreat' : ctx.distance > 7.5 ? 'approach' : 'strafe';
}

const within = (value: number, range?: Range) => !range || (value >= range[0] && value <= range[1]);

/** History is phase-local. Previews never advance the seeded draw, counters or cooldowns. */
export class CombatDecisionGraph<M extends string> {
  private elapsed = 0;
  private last: M | null = null;
  private counts = new Map<M, number>();
  private readyAt = new Map<M, number>();

  private seed: number;

  constructor(seed = 0x41535452) {
    // Spread adjacent encounter seeds across the first draw.
    this.seed = Math.imul(seed, 0x9e3779b1);
  }

  tick(dt: number) {
    if (Number.isFinite(dt) && dt > 0) this.elapsed += dt;
  }

  resetPhase() {
    this.last = null;
    this.counts.clear();
    this.readyAt.clear();
  }

  executions(id: M) { return this.counts.get(id) ?? 0; }

  private ready(id: M) { return this.elapsed + 1e-6 >= (this.readyAt.get(id) ?? 0); }

  private matches(ctx: CombatContext, id: M, mask?: Condition<M>): boolean {
    return !mask || (within(ctx.distance, mask.distance)
      && within(Math.abs(ctx.targetAngle ?? 0), mask.targetAngle)
      && within(ctx.selfHealth ?? 1, mask.selfHealth)
      && within(this.executions(id), mask.skillExecutionCount)
      && (mask.firstDecision === undefined || mask.firstDecision === (this.last === null))
      && (mask.cooldownReady === undefined || this.ready(mask.cooldownReady))
      && (!mask.tags || mask.tags.every(tag => ctx.tags?.includes(tag))));
  }

  /** Hard gates and zero veto force. The first eligible forced move wins.
   * Otherwise apply each matching (weight * multiply + add) in declaration order. */
  choose(rules: readonly MoveRule<M>[], ctx: CombatContext): MoveRule<M> | null {
    if (combatStance(ctx, true) === 'wait') return null;
    const pool: { rule: MoveRule<M>; end: number }[] = [];
    let total = 0;
    for (const rule of rules) {
      if (rule.id === this.last || !this.ready(rule.id) || !this.matches(ctx, rule.id, rule.when)) continue;
      let weight = rule.weight, forced = false;
      for (const mod of rule.modifiers ?? []) {
        if (!this.matches(ctx, rule.id, mod.when)) continue;
        if (mod.zero) { weight = 0; break; }
        weight = weight * (mod.multiply ?? 1) + (mod.add ?? 0);
        if (mod.force) forced = true;
      }
      if (!Number.isFinite(weight) || weight <= 0) continue;
      if (forced) return rule;
      total += weight;
      pool.push({ rule, end: total });
    }
    const draw = (this.seed >>> 0) / 0x100000000 * total;
    return pool.find(item => draw < item.end)?.rule ?? null;
  }

  commit(rule: MoveRule<M>) {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
    this.last = rule.id;
    this.counts.set(rule.id, (this.counts.get(rule.id) ?? 0) + 1);
    this.readyAt.set(rule.id, this.elapsed + (rule.cooldown ?? 0));
  }
}
