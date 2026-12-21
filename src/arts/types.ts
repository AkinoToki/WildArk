export type PhaseId = 'thermal' | 'cryo' | 'kinetic' | 'bio';

export type CastTier = 't0' | 't1' | 't2';

export type DeliveryArchetype =
  | 'MeleeArc'
  | 'Projectile'
  | 'SurfaceField'
  | 'Construct'
  | 'ImpulseField'
  | 'SelfAlteration';

export type WorldTrait =
  | 'Flammable'
  | 'Regrowable'
  | 'Scorched'
  | 'Liquid'
  | 'Freezable'
  | 'MovableBody'
  | 'Buoyant'
  | 'Meltable'
  | 'LowFriction'
  | 'VolatileOriginium'
  | 'BrittleRock'
  | 'ClimbableWall'
  | 'Facade'
  | 'Mechanical'
  | 'Conductive'
  | 'CombatUnit'
  | 'Armored';

export interface PhaseTierConfig {
  name: string;
  spCost: number;
  delivery: DeliveryArchetype;
  secondaryDelivery?: DeliveryArchetype;
  surfaceDuration?: number;
  maxConstructs?: number;
  maxLadders?: number;
  maxTethers?: number;
  stasisDuration?: number;
  explosionRadius?: number;
  thermalDelta: number;
  kineticImpulse: number;
  baseDamage: number;
  desc?: string;
}

export interface PhaseConfig {
  id: PhaseId;
  slot: number;
  code: string;
  name: string;
  enName: string;
  colorHex: string;
  accentHex: string;
  shortDesc: string;
  t0: PhaseTierConfig;
  t1: PhaseTierConfig;
  t2: PhaseTierConfig;
}

export interface StimulusPayload {
  phase: PhaseId;
  tier: CastTier;
  thermalDelta: number;
  kineticImpulse: number;
  bioBindSec?: number;
  baseDamage: number;
  isPhysicalImpact?: boolean;
  isBodyCollision?: boolean;
  isExplosion?: boolean;
  /** Undefined keeps the fixed armour of stationary targets. */
  shieldContact?: 'front' | 'open';
}

export interface SandboxEntityState {
  id: string;
  label: string;
  traits: Set<WorldTrait>;
  temperature: number; // [-100, +100]
  hp: number;
  maxHp: number;
  mass: number;
  weightTier: number; // 0..5
  isBurning: boolean;
  isFrozen: boolean;
  isScorched: boolean;
  isBound: boolean;
  boundTimer: number;
  isJammed: boolean;
  jamTimer: number;
  isStasis: boolean;
  stasisTimer: number;
  volatileArmed: boolean;
  volatileTimer: number;
  destroyed: boolean;
  /** Immunity prevents new control effects. It never overrides a current one. */
  resistsControl?: boolean;
  /** A broken stance blocks actions and exposes the unit to increased damage. */
  isStaggered?: boolean;
}

export type ReactionTag =
  | 'IGNITED'
  | 'UPDRAFT_CREATED'
  | 'EXTINGUISHED'
  | 'MELTED'
  | 'CHILLED'
  | 'FROZEN'
  | 'SHATTERED'
  | 'SHIELD_BLOCKED'
  | 'VOLATILE_ARMED'
  | 'VOLATILE_STABILIZED'
  | 'SCORCHED_REGROWN'
  | 'BRITTLE_BROKEN'
  | 'BOUND'
  | 'MECHANICAL_JAMMED'
  | 'MECHANICAL_FREED'
  | 'STASIS_LOCKED'
  | 'ICE_PLATFORM_FORMED'
  | 'BURN_BURST';

export interface ReactionOutcome {
  tags: ReactionTag[];
  damageDealt: number;
  isTrueDamage: boolean;
  discoveredComboId?: string;
  logMessage?: string;
}
