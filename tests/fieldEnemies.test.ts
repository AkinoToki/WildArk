import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EnergyCircuit } from '../src/arts/EnergyCircuit';
import type { StimulusPayload } from '../src/arts/types';
import { ENEMY_LEASH } from '../src/combat/EnemyAI';
import { FieldEnemies } from '../src/combat/FieldEnemies';
import type { InputSnapshot } from '../src/core/InputManager';
import { SoundSynth } from '../src/core/SoundSynth';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { PlayerController } from '../src/player/PlayerController';

const V = THREE.Vector3;
const dt = 1 / 60;
let world: PhysicsWorld;
let enemies: FieldEnemies;
let player: PlayerController;

function resetField() {
  world.addStaticBox(new V(0,-1,0), new V(55,1,55), new THREE.Group(), 'ground');
  enemies.reset();
  world.world.updateSceneQueries();
  const first = enemies.riftGuards[0];
  player.position.set(first.ai.homeX,0,first.ai.homeZ + 3);
}

beforeEach(async () => {
  const scene = new THREE.Scene();
  world = new PhysicsWorld(scene, {
    onFloatingNumber: vi.fn(), onReactionLog: vi.fn(), onSound: vi.fn(), onSpRefill: vi.fn(),
    onImpact: vi.fn(),
  });
  await world.init();
  const sound = new SoundSynth();
  sound.enabled = false;
  player = new PlayerController(scene, new THREE.PerspectiveCamera(), world, new EnergyCircuit(), sound);
  enemies = new FieldEnemies(world);
  resetField();
});

afterEach(() => world.world.free());

function step(scaledDt: number, bossSpawned = false, bossPending = false) {
  enemies.beforeStep(scaledDt, player, bossSpawned, bossPending);
  world.step(scaledDt, player.damage);
  enemies.afterStep(scaledDt, player);
}

function tick(frames = 1, bossSpawned = false, bossPending = false) {
  for (let i = 0; i < frames; i++) {
    player.damage.beginFrame(dt);
    step(dt, bossSpawned, bossPending);
  }
}

function input(keys: Partial<InputSnapshot> = {}) {
  player.update(dt, { moveX: 0, moveZ: 0, mouseDX: 0, mouseDY: 0, selectSlot: null, ...keys } as InputSnapshot, false);
  step(dt * player.getTimeScale());
}

describe('field enemies in the Rapier sandbox', () => {
  it('defers arrivals for an active threat without blocking visits in another region', () => {
    expect(enemies.inCombat).toBe(false);
    tick(36);
    expect(enemies.riftGuards[0].ai.action).toBe('telegraph');
    expect(enemies.inCombat).toBe(true);
    for (const {body} of enemies.riftGuards) body.body.setEnabled(false);
    expect(enemies.inCombat).toBe(false);
  });

  it('warns before the lunge and shares the 0.85 s player immunity window with pulses', () => {
    const { ai, body } = enemies.riftGuards[0];
    const hit = vi.fn();
    player.damage.onHit = hit;
    const windup = vi.spyOn(player.sound,'playWindup');
    tick(36);
    expect(ai.action).toBe('telegraph');
    expect(windup).toHaveBeenCalledTimes(1);
    expect(windup).toHaveBeenCalledWith('slug');
    expect(body.mesh.getObjectByName('warning')!.visible).toBe(true);
    expect(player.hp).toBe(player.maxHp);
    for (let i = 0; i < 24 && player.hp === player.maxHp; i++) tick();
    expect(player.hp).toBe(player.maxHp - 1);
    expect(player.damage.immunity).toBeCloseTo(.85);
    expect(world.getBodyPos(body).z).toBeGreaterThan(ai.homeZ + 1);
    world.spawnEnemyProjectile(player.position.clone().add(new V(-.72,1,0)),new V(11.5,0,0));
    tick(15);
    expect(world.enemyProjectiles).toHaveLength(0);
    expect(hit).toHaveBeenCalledTimes(1);
    expect(player.hp).toBe(player.maxHp - 1);
    expect(ai.action).toBe('recover');
  });

  it.each([
    ['dodging', true], ['dodging', false], ['rolling', true], ['rolling', false],
  ] as const)('only triggers reflex for a swept contact while %s (crossing = %s)', (pose, crossing) => {
    const unit = enemies.riftGuards[0];
    tick(38);
    player.camera.position.copy(player.position).add(new V(0,1.5,5));
    player.camera.lookAt(world.getBodyPos(unit.body));
    const dodge = pose === 'dodging';
    input({ lockOnPressed: dodge, jumpPressed: dodge, rollPressed: !dodge, moveZ: crossing ? -1 : 0,
      moveX: crossing ? 0 : 1 });
    expect(player.lockedTarget).toBe(dodge ? unit.body : null);
    expect(player.locomotion).toBe(pose);
    expect(player.getTimeScale()).toBe(1);
    for (let i = 0; i < 20; i++) input();
    expect(player.getTimeScale()).toBe(crossing ? .25 : 1);
    expect(player.hp).toBe(player.maxHp);
    expect(player.damage.immunity).toBe(0);
  });

  it('interrupts a committed lunge and clears its warning as soon as a vine binds it', () => {
    const { ai, body } = enemies.riftGuards[0];
    tick(38);
    expect(ai.action).toBe('telegraph');
    world.applyStimulusToBody(body, {
      phase: 'bio', tier: 't1', thermalDelta: 0, kineticImpulse: 0, baseDamage: 0,
    }, new V(0,0,-1));
    tick();
    expect(body.state.isBound).toBe(true);
    expect(ai.action).toBe('stopped');
    expect(body.mesh.getObjectByName('warning')!.visible).toBe(false);
    tick(60);
    expect(player.hp).toBe(player.maxHp);
  });

  it('reduces frontal hits to 30% but leaves rear damage and frozen shatter intact', () => {
    const guard = world.bodies.find(b => b.state.traits.has('Armored'))!;
    const hit: StimulusPayload = {
      phase: 'thermal', tier: 't0', thermalDelta: 0, kineticImpulse: 0, baseDamage: 20, isPhysicalImpact: true,
    };
    const front = new V(0,0,-1);
    expect(guard.state.hp).toBe(180);
    world.applyStimulusToBody(guard,hit,front);
    expect(guard.state.hp).toBe(174);
    world.applyStimulusToBody(guard,hit,new V(0,0,1));
    expect(guard.state.hp).toBe(154);
    world.applyStimulusToBody(guard, {
      phase: 'cryo', tier: 't1', thermalDelta: -100, kineticImpulse: 0, baseDamage: 0,
    }, front);
    expect(guard.state.isFrozen).toBe(true);
    world.applyStimulusToBody(guard,hit,front);
    expect(guard.state.isFrozen).toBe(false);
    expect(guard.state.hp).toBe(104);
    expect(world.callbacks.onSound).toHaveBeenCalledWith('shatter');
  });

  it.each([false,true])('resolves the guard slam against the player height (jumping = %s)', jumping => {
    player.position.set(-24,0,36.5);
    tick(52);
    expect(player.hp).toBe(player.maxHp);
    if (jumping) {
      player.position.y = 1.5;
      player.locomotion = 'airborne';
    }
    tick(10);
    expect(player.hp).toBe(player.maxHp - (jumping ? 0 : 1));
  });

  it('blocks even a queued hammer impact if this physics step freezes the guard', () => {
    player.position.set(-24,0,36.5);
    const guard = world.bodies.find(b => b.state.traits.has('Armored'))!;
    tick(54);
    expect(guard.mesh.getObjectByName('warning')!.visible).toBe(true);
    player.damage.beginFrame(dt);
    enemies.beforeStep(dt, player, false, false);
    world.step(dt, player.damage);
    world.applyStimulusToBody(guard,{
      phase:'cryo', tier:'t1', thermalDelta:-100, kineticImpulse:0, baseDamage:0,
    },new V(0,0,-1));
    enemies.afterStep(dt, player);
    expect(guard.mesh.getObjectByName('warning')!.visible).toBe(false);
    expect(world.callbacks.onImpact).not.toHaveBeenCalled();
    expect(player.hp).toBe(player.maxHp);
  });

  it('cancels a live-fire windup silently as Astra takes the field', () => {
    player.position.set(-13,0,35.5);
    const south = world.bodies.filter(b => b.state.traits.has('CombatUnit') && b.mesh.position.z > 0);
    expect(south).toHaveLength(2);
    player.lockedTarget = south[0];
    const windup = vi.spyOn(player.sound,'playWindup');
    tick(20);
    expect(windup).toHaveBeenCalledWith('slug');
    windup.mockClear();
    tick(24,false,true);
    expect(south.every(b => !b.state.destroyed)).toBe(true);
    tick(90,true,false);
    expect(south.every(b => b.state.destroyed && !b.mesh.parent)).toBe(true);
    expect(world.callbacks.onSpRefill).not.toHaveBeenCalled();
    expect(world.callbacks.onReactionLog).not.toHaveBeenCalled();
    expect(player.lockedTarget).toBeNull();
    expect(windup).not.toHaveBeenCalled();
    expect(player.hp).toBe(player.maxHp);
    expect(player.getTimeScale()).toBe(1);
    expect(enemies.riftGuards.every(unit => !unit.ejected)).toBe(true);
  });

  it('registers a real knock-out across the patrol boundary and forgets it on field reset', () => {
    const unit = enemies.riftGuards[0];
    tick(3);
    world.applyStimulusToBody(unit.body, {
      phase: 'kinetic', tier: 't1', thermalDelta: 0, kineticImpulse: 54, baseDamage: 0,
    }, new V(Math.sign(unit.ai.homeX),0,0));
    tick();
    expect(unit.ejected).toBe(false);
    let distance = 0;
    for (let i = 0; i < 40 && !unit.ejected; i++) {
      tick();
      distance = Math.abs(unit.body.mesh.position.x - unit.ai.homeX);
    }
    expect(distance).toBeGreaterThanOrEqual(ENEMY_LEASH);
    expect(unit.ejected).toBe(true);
    expect(enemies.riftGuards[1].ejected).toBe(false);
    world.clearDynamicWorld();
    resetField();
    expect(enemies.riftGuards).toHaveLength(2);
    expect(enemies.riftGuards.every(member => !member.ejected)).toBe(true);
    expect(world.bodies.filter(b => b.state.traits.has('CombatUnit'))).toHaveLength(4);
  });
});
