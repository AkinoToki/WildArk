import chemistryRulesData from '../../data/chemistry_rules.json';
import type { ReactionOutcome, ReactionTag, SandboxEntityState, StimulusPayload } from './types';

const RULES = chemistryRulesData;

/**
 * Pure deterministic physics-impact damage formula:
 * Damage = k * Mass * max(0, v_rel - v_min)^2, capped at baseAttack * impactMaxMultiplier
 */
export function calculateImpactDamage(
  mass: number,
  relativeSpeed: number,
  baseAttack = 25
): number {
  const excess = Math.max(0, relativeSpeed - RULES.damage.impactMinSpeed);
  if (excess <= 0 || mass <= 0) return 0;
  const raw = RULES.damage.impactDamageK * mass * excess * excess;
  const cap = baseAttack * RULES.damage.impactMaxMultiplier;
  return Math.min(cap, Math.round(raw));
}

/**
 * Unified combat action gate: a unit cannot attack if destroyed,
 * zero-HP, frozen, stasis-locked, bio-bound, or mechanically jammed.
 */
export function canCombatUnitAct(entity: SandboxEntityState | null | undefined): boolean {
  if (!entity) return false;
  if (entity.destroyed || entity.hp <= 0) return false;
  if (entity.isStaggered || entity.isFrozen || entity.isStasis || entity.isBound || entity.isJammed) return false;
  return true;
}

/**
 * Layer 3 & Layer 4 resolver: applies an Originium StimulusPayload against
 * an entity's WorldTrait tags and mutates its elemental/physical state.
 */
export function resolveStimulus(
  entity: SandboxEntityState,
  stimulus: StimulusPayload
): ReactionOutcome {
  const tags: ReactionTag[] = [];
  let damageDealt = 0;
  let isTrueDamage = false;
  let discoveredComboId: string | undefined;
  let logMessage: string | undefined;

  if (entity.destroyed) {
    return { tags, damageDealt: 0, isTrueDamage: false };
  }

  const has = (t: SandboxEntityState['traits'] extends Set<infer U> ? U : never) =>
    entity.traits.has(t);

  // 1. Shatter check: Frozen CombatUnit struck by physical/melee/kinetic/explosion hit
  if (
    entity.isFrozen &&
    has('CombatUnit') &&
    (stimulus.isPhysicalImpact ||
      stimulus.isExplosion ||
      stimulus.tier === 't0' ||
      stimulus.phase === 'kinetic')
  ) {
    entity.isFrozen = false;
    entity.temperature = 0;
    const base = Math.max(18, stimulus.baseDamage);
    damageDealt += Math.round(base * RULES.damage.shatterTrueDamageMultiplier);
    isTrueDamage = true;
    tags.push('SHATTERED');
    discoveredComboId = 'cryo_shatter';
    logMessage = `碎冰爆发！对 ${entity.label} 造成 ${damageDealt} 点真实伤害`;
  }

  // 2. Thermal channel integration
  if (stimulus.thermalDelta !== 0) {
    entity.temperature = Math.max(
      -100,
      Math.min(100, entity.temperature + stimulus.thermalDelta)
    );

    // Positive thermal (熔燃)
    if (stimulus.thermalDelta > 0) {
      if (entity.isFrozen) {
        entity.isFrozen = false;
        tags.push('MELTED');
      }
      if (has('Meltable') && entity.temperature >= RULES.thermal.meltThreshold) {
        entity.destroyed = true;
        tags.push('MELTED');
        discoveredComboId ??= 'thermal_melt_ice';
        logMessage ??= `熔燃融化了 ${entity.label}`;
      }
      if (has('VolatileOriginium') && !entity.volatileArmed) {
        entity.volatileArmed = true;
        entity.volatileTimer = RULES.thermal.volatileDetonateDelaySec;
        tags.push('VOLATILE_ARMED');
        discoveredComboId ??= 'volatile_chain_blast';
        logMessage ??= `引燃活性源石簇！即将触发链式爆破`;
      }
      if (has('Flammable') && entity.temperature >= RULES.thermal.igniteThreshold) {
        entity.isBurning = true;
        tags.push('IGNITED');
        if (has('Regrowable')) {
          tags.push('UPDRAFT_CREATED');
          discoveredComboId ??= 'thermal_updraft';
          logMessage ??= `草木剧烈燃烧：生成上升热气流（可跳起滑翔）`;
        }
      }
      if (has('Mechanical') && entity.isJammed) {
        entity.isJammed = false;
        entity.jamTimer = 0;
        tags.push('MECHANICAL_FREED');
        discoveredComboId ??= 'burn_free_windmill';
        logMessage ??= `火焰烧断缠绕藤蔓，${entity.label} 恢复运转`;
      }
      if (has('CombatUnit') && entity.temperature >= 85) {
        entity.temperature = 20;
        entity.isBurning = true;
        damageDealt += RULES.damage.burnBurstDamage;
        tags.push('BURN_BURST');
        discoveredComboId ??= 'thermal_burn_burst';
        logMessage ??= `灼燃损伤爆发！${entity.label} 受到 ${RULES.damage.burnBurstDamage} 法术伤害`;
      }
    }

    // Negative thermal (凝霜)
    if (stimulus.thermalDelta < 0) {
      if (entity.isBurning) {
        entity.isBurning = false;
        tags.push('EXTINGUISHED');
      }
      if (entity.volatileArmed) {
        entity.volatileArmed = false;
        entity.volatileTimer = 0;
        tags.push('VOLATILE_STABILIZED');
        logMessage ??= `凝霜稳定了活性源石簇，阻止了爆炸`;
      }
      if (has('Liquid') && has('Freezable')) {
        tags.push('ICE_PLATFORM_FORMED');
        discoveredComboId ??= 'cryo_water_bridge';
        logMessage ??= `凝霜冻结液面：生成浮冰平台`;
      }
      if (has('CombatUnit')) {
        if (entity.temperature <= RULES.thermal.freezeThreshold && !entity.isFrozen && !entity.resistsControl) {
          entity.isFrozen = true;
          tags.push('FROZEN');
          logMessage ??= `${entity.label} 被冻结！下次物理/重击将触发 2.5x 碎冰真伤`;
        } else if (entity.temperature <= RULES.thermal.chillThreshold) {
          tags.push('CHILLED');
        }
      }
    }
  }

  // 3. Brittle rock destruction check (explosion or strong kinetic impact)
  if (has('BrittleRock')) {
    const threshold =
      entity.temperature <= RULES.thermal.chillThreshold
        ? RULES.damage.brittleBreakImpulse * 0.65
        : RULES.damage.brittleBreakImpulse;
    if (stimulus.isExplosion || stimulus.kineticImpulse >= threshold) {
      entity.destroyed = true;
      tags.push('BRITTLE_BROKEN');
      discoveredComboId ??= 'brittle_rock_shatter';
      logMessage ??= `强冲击击碎了 ${entity.label}！`;
    }
  }

  // 4. Bio-Link channel (焦土复绿 / 束缚 / 卡停机械)
  if (stimulus.phase === 'bio') {
    if (has('Scorched') || entity.isScorched) {
      entity.isScorched = false;
      entity.traits.delete('Scorched');
      entity.traits.add('Flammable');
      entity.traits.add('Regrowable');
      tags.push('SCORCHED_REGROWN');
      discoveredComboId ??= 'bio_regrow_scorched';
      logMessage ??= `生息催化焦土复绿，大地重现生机`;
    }
    if (has('CombatUnit') && !entity.resistsControl) {
      entity.isBound = true;
      entity.boundTimer = stimulus.bioBindSec ?? (stimulus.tier === 't2' ? 4.0 : 2.0);
      tags.push('BOUND');
      discoveredComboId ??= 'bio_bind_unit';
      logMessage ??= `蔓生缚索定身了 ${entity.label}`;
    }
    if (has('Mechanical')) {
      entity.isJammed = true;
      entity.jamTimer = 8.0;
      tags.push('MECHANICAL_JAMMED');
      discoveredComboId ??= 'bio_jam_windmill';
      logMessage ??= `结晶藤蔓卡停了 ${entity.label}（可用熔燃烧断恢复）`;
    }
  }

  // 5. Kinetic Stasis lock (定影)
  if (
    stimulus.phase === 'kinetic' &&
    stimulus.tier === 't2' &&
    !entity.resistsControl &&
    (has('MovableBody') || has('CombatUnit'))
  ) {
    entity.isStasis = true;
    entity.stasisTimer = RULES.sandbox.stasisDurationSec;
    tags.push('STASIS_LOCKED');
    if (has('MovableBody')) {
      discoveredComboId ??= 'kinetic_stasis_golf';
      logMessage ??= `重力滞留锁定 ${entity.label}！快挥杖敲击蓄满动能箭头`;
    } else logMessage ??= `定影打断了 ${entity.label} 的行动`;
  }

  // 6. Standard combat damage (if not already replaced by shatter)
  if (has('CombatUnit') && stimulus.baseDamage > 0 && !tags.includes('SHATTERED')) {
    let armorFactor = 1;
    if (has('Armored') && !entity.isBurning && !isTrueDamage) {
      if (stimulus.shieldContact === undefined) armorFactor = .55;
      else if (stimulus.shieldContact === 'front' && stimulus.tier !== 't2' && !stimulus.isExplosion) {
        tags.push('SHIELD_BLOCKED');
        armorFactor = .30;
      }
    }
    const hitDmg = Math.round(stimulus.baseDamage * armorFactor);
    damageDealt += hitDmg;
  }

  if (has('CombatUnit') && damageDealt > 0) {
    if (entity.isStaggered) damageDealt = Math.round(damageDealt * 1.6);
    entity.hp = Math.max(0, entity.hp - damageDealt);
    if (entity.hp <= 0) {
      entity.destroyed = true;
    }
  }

  return { tags, damageDealt, isTrueDamage, discoveredComboId, logMessage };
}
