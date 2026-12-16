import { describe, expect, it } from 'vitest';
import { EnergyCircuit } from '../src/arts/EnergyCircuit';
import {
  calculateImpactDamage,
  canCombatUnitAct,
  resolveStimulus,
} from '../src/arts/ChemistryEngine';
import type { SandboxEntityState, WorldTrait } from '../src/arts/types';

function makeEntity(
  id: string,
  label: string,
  traits: WorldTrait[],
  overrides: Partial<SandboxEntityState> = {}
): SandboxEntityState {
  return {
    id,
    label,
    traits: new Set(traits),
    temperature: 0,
    hp: 100,
    maxHp: 100,
    mass: 2,
    weightTier: 2,
    isBurning: false,
    isFrozen: false,
    isScorched: false,
    isBound: false,
    boundTimer: 0,
    isJammed: false,
    jamTimer: 0,
    isStasis: false,
    stasisTimer: 0,
    volatileArmed: false,
    volatileTimer: 0,
    destroyed: false,
    ...overrides,
  };
}

describe('EnergyCircuit (Layer 1 SP Economy)', () => {
  it('tracks 4 independent phase SP pools and Resonance Core halving', () => {
    const circuit = new EnergyCircuit();
    expect(circuit.getSp('thermal')).toBe(100);
    expect(circuit.trySpend('thermal', 't2')).toBe(true);
    expect(circuit.getSp('thermal')).toBe(88);
    expect(circuit.getSp('cryo')).toBe(100);

    circuit.resonanceCoreUnlocked = true;
    expect(circuit.getCost('thermal', 't2')).toBe(6);
    expect(circuit.trySpend('thermal', 't2')).toBe(true);
    expect(circuit.getSp('thermal')).toBe(82);
  });

  it('regenerates out-of-combat SP gently up to the 20% safety floor', () => {
    const circuit = new EnergyCircuit();
    // Drain cryo below 20
    for (let i = 0; i < 8; i++) circuit.trySpend('cryo', 't2'); // 100 - 96 = 4
    expect(circuit.getSp('cryo')).toBe(4);
    circuit.tick(3.0); // delay passes
    circuit.tick(4.0); // regens up to floor 20
    expect(circuit.getSp('cryo')).toBe(20);
    circuit.tick(10.0); // never exceeds floor passively
    expect(circuit.getSp('cryo')).toBe(20);
  });
});

describe('ChemistryEngine (Layer 3 & 4 World Trait Matrix)', () => {
  it('ignites flammable grass and spawns an updraft', () => {
    const grass = makeEntity('g1', '枯草簇', ['Flammable', 'Regrowable']);
    const out = resolveStimulus(grass, {
      phase: 'thermal',
      tier: 't2',
      thermalDelta: 100,
      kineticImpulse: 10,
      baseDamage: 0,
    });
    expect(out.tags).toContain('IGNITED');
    expect(out.tags).toContain('UPDRAFT_CREATED');
    expect(grass.isBurning).toBe(true);
  });

  it('freezes a combat unit then shatters for 2.5x true damage', () => {
    const dummy = makeEntity('d1', '重装盾卫靶机', ['CombatUnit', 'MovableBody', 'Armored']);
    const freezeRes = resolveStimulus(dummy, {
      phase: 'cryo',
      tier: 't2',
      thermalDelta: -100,
      kineticImpulse: 5,
      baseDamage: 20,
    });
    expect(freezeRes.tags).toContain('FROZEN');
    expect(dummy.isFrozen).toBe(true);

    const shatterRes = resolveStimulus(dummy, {
      phase: 'kinetic',
      tier: 't0',
      thermalDelta: 0,
      kineticImpulse: 15,
      baseDamage: 20,
      isPhysicalImpact: true,
    });
    expect(shatterRes.tags).toContain('SHATTERED');
    expect(shatterRes.isTrueDamage).toBe(true);
    expect(shatterRes.damageDealt).toBe(50);
    expect(dummy.isFrozen).toBe(false);
  });

  it('regrows scorched turf with Bio-Link phase', () => {
    const turf = makeEntity('s1', '焦土地表', ['Scorched'], { isScorched: true });
    const out = resolveStimulus(turf, {
      phase: 'bio',
      tier: 't1',
      thermalDelta: 0,
      kineticImpulse: 0,
      baseDamage: 0,
    });
    expect(out.tags).toContain('SCORCHED_REGROWN');
    expect(turf.traits.has('Flammable')).toBe(true);
    expect(turf.traits.has('Scorched')).toBe(false);
  });

  it('arms volatile originium with fire and stabilizes it with cryo', () => {
    const crystal = makeEntity('v1', '活性爆裂源石簇', [
      'MovableBody',
      'Flammable',
      'VolatileOriginium',
    ]);
    const arm = resolveStimulus(crystal, {
      phase: 'thermal',
      tier: 't1',
      thermalDelta: 65,
      kineticImpulse: 2,
      baseDamage: 0,
    });
    expect(arm.tags).toContain('VOLATILE_ARMED');
    expect(crystal.volatileArmed).toBe(true);

    const cool = resolveStimulus(crystal, {
      phase: 'cryo',
      tier: 't1',
      thermalDelta: -65,
      kineticImpulse: 2,
      baseDamage: 0,
    });
    expect(cool.tags).toContain('VOLATILE_STABILIZED');
    expect(crystal.volatileArmed).toBe(false);
  });

  it('jams mechanical windmills with bio and frees them with fire', () => {
    const mill = makeEntity('m1', '运转风车', ['Mechanical']);
    const jam = resolveStimulus(mill, {
      phase: 'bio',
      tier: 't2',
      thermalDelta: 0,
      kineticImpulse: 0,
      baseDamage: 0,
    });
    expect(jam.tags).toContain('MECHANICAL_JAMMED');
    expect(mill.isJammed).toBe(true);

    const free = resolveStimulus(mill, {
      phase: 'thermal',
      tier: 't1',
      thermalDelta: 65,
      kineticImpulse: 0,
      baseDamage: 0,
    });
    expect(free.tags).toContain('MECHANICAL_FREED');
    expect(mill.isJammed).toBe(false);
  });

  it('breaks brittle rock walls via explosions or high kinetic impulse', () => {
    const wall = makeEntity('w1', '脆性结晶岩墙', ['BrittleRock']);
    const weakHit = resolveStimulus(wall, {
      phase: 'kinetic',
      tier: 't0',
      thermalDelta: 0,
      kineticImpulse: 8,
      baseDamage: 10,
    });
    expect(weakHit.tags).not.toContain('BRITTLE_BROKEN');
    expect(wall.destroyed).toBe(false);

    const strongHit = resolveStimulus(wall, {
      phase: 'kinetic',
      tier: 't2',
      thermalDelta: 0,
      kineticImpulse: 26,
      baseDamage: 0,
      isPhysicalImpact: true,
    });
    expect(strongHit.tags).toContain('BRITTLE_BROKEN');
    expect(wall.destroyed).toBe(true);
  });

  it('calculates impact damage scaling with mass and excess speed squared', () => {
    expect(calculateImpactDamage(5, 3.0)).toBe(0);
    const dmg = calculateImpactDamage(5, 12.5, 25);
    expect(dmg).toBeGreaterThan(50);
    expect(dmg).toBeLessThanOrEqual(100);
  });

  it('prevents destroyed, zero-HP, frozen, bound, or stasis combat units from attacking', () => {
    const turret = makeEntity('t1', '失控法术炮台', ['CombatUnit', 'Conductive'], { hp: 100 });
    expect(canCombatUnitAct(turret)).toBe(true);

    turret.isFrozen = true;
    expect(canCombatUnitAct(turret)).toBe(false);
    turret.isFrozen = false;

    turret.isStasis = true;
    expect(canCombatUnitAct(turret)).toBe(false);
    turret.isStasis = false;

    turret.isBound = true;
    expect(canCombatUnitAct(turret)).toBe(false);
    turret.isBound = false;

    // Kill turret via damage
    resolveStimulus(turret, {
      phase: 'thermal',
      tier: 't2',
      thermalDelta: 0,
      kineticImpulse: 10,
      baseDamage: 120,
    });
    expect(turret.destroyed).toBe(true);
    expect(canCombatUnitAct(turret)).toBe(false);
    expect(canCombatUnitAct(null)).toBe(false);
  });
});
