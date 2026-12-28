import artsPhasesData from '../../data/arts_phases.json';
import chemistryRulesData from '../../data/chemistry_rules.json';
import type { CastTier, PhaseConfig, PhaseId } from './types';

export const PHASE_ORDER: PhaseId[] = ['thermal', 'cryo', 'kinetic', 'bio'];

export const PHASE_CONFIGS: Record<PhaseId, PhaseConfig> = Object.fromEntries(
  (artsPhasesData.phases as PhaseConfig[]).map((p) => [p.id, p])
) as Record<PhaseId, PhaseConfig>;

export class EnergyCircuit {
  private sp: Record<PhaseId, number>;
  private readonly maxSp: number;
  private readonly floorSp: number;
  private readonly regenPerSec: number;
  private readonly regenDelaySec: number;
  private readonly resonanceMultiplier: number;

  public resonanceCoreUnlocked = false;
  private amplified = false;

  public resetCore(): void {
    this.resonanceCoreUnlocked = this.amplified = false;
  }

  public restoreCore(amplified: boolean): void {
    this.resonanceCoreUnlocked = true;
    this.amplified = amplified;
  }

  public collectCore(allBeacons: boolean): void {
    this.restoreCore(this.amplified || allBeacons);
    this.resetAll();
  }
  private timeSinceSpend: Record<PhaseId, number>;

  constructor() {
    const e = chemistryRulesData.energy;
    this.maxSp = e.maxSp;
    this.floorSp = e.outOfCombatFloorSp;
    this.regenPerSec = e.outOfCombatRegenPerSec;
    this.regenDelaySec = e.outOfCombatDelaySec;
    this.resonanceMultiplier = e.resonanceCoreMultiplier;

    this.sp = {
      thermal: this.maxSp,
      cryo: this.maxSp,
      kinetic: this.maxSp,
      bio: this.maxSp,
    };
    this.timeSinceSpend = {
      thermal: 99,
      cryo: 99,
      kinetic: 99,
      bio: 99,
    };
  }

  public getSp(phase: PhaseId): number {
    return this.sp[phase];
  }

  public getAllSp(): Record<PhaseId, number> {
    return { ...this.sp };
  }

  public getCost(phase: PhaseId, tier: CastTier): number {
    const base = PHASE_CONFIGS[phase][tier].spCost;
    if (tier === 't2' && this.resonanceCoreUnlocked) {
      return Math.ceil(base * this.resonanceMultiplier * (this.amplified ? .5 : 1));
    }
    return base;
  }

  public canAfford(phase: PhaseId, tier: CastTier): boolean {
    return this.sp[phase] >= this.getCost(phase, tier);
  }

  public trySpend(phase: PhaseId, tier: CastTier): boolean {
    const cost = this.getCost(phase, tier);
    if (this.sp[phase] < cost) {
      return false;
    }
    this.sp[phase] = Math.max(0, this.sp[phase] - cost);
    if (cost > 0) {
      this.timeSinceSpend[phase] = 0;
    }
    return true;
  }

  public refill(phase: PhaseId, amount: number): void {
    this.sp[phase] = Math.min(this.maxSp, this.sp[phase] + Math.max(0, amount));
  }

  public needsRefill() {
    return PHASE_ORDER.some(id => this.sp[id] < this.maxSp);
  }

  public refillAll(amount: number): void {
    for (const p of PHASE_ORDER) {
      this.refill(p, amount);
    }
  }

  public resetAll(): void {
    for (const p of PHASE_ORDER) {
      this.sp[p] = this.maxSp;
      this.timeSinceSpend[p] = 99;
    }
  }

  /**
   * Gentle out-of-combat floor regen up to 20% SP so players can never
   * soft-lock during physics sandbox experimentation.
   */
  public tick(dt: number): void {
    for (const p of PHASE_ORDER) {
      this.timeSinceSpend[p] += dt;
      if (this.timeSinceSpend[p] >= this.regenDelaySec && this.sp[p] < this.floorSp) {
        this.sp[p] = Math.min(this.floorSp, this.sp[p] + this.regenPerSec * dt);
      }
    }
  }
}
