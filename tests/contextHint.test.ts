import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { meadowHeight } from '../src/physics/MeadowReactions';
import { buildClimbingRuins } from '../src/sandbox/ClimbingRuins';
import { contextAction } from '../src/ui/ContextHint';
import type { ProceduralMaterialSet } from '../src/visuals/ProceduralMaterials';

const V = THREE.Vector3;
const surfaces = { concretePanel: new THREE.MeshStandardMaterial() } as ProceduralMaterialSet;
let world: PhysicsWorld;
let player: Parameters<typeof contextAction>[1];

beforeEach(async () => {
  world = new PhysicsWorld(new THREE.Scene(), {
    onFloatingNumber: vi.fn(), onReactionLog: vi.fn(), onSound: vi.fn(), onSpRefill: vi.fn(),
  });
  await world.init();
  player = { position: new V(), yaw: 0, hp: 5, locomotion: 'grounded', activePhase: 'kinetic', lockedTarget: null };
});
afterEach(() => world.world.free());

function hint() {
  world.world.updateSceneQueries();
  return contextAction(world, player);
}

function lockRock(z: number) {
  const rock = world.addDynamicSphere(new V(0, 1, z), .5, new THREE.Group(), '石块', ['MovableBody'], 2, 1);
  world.applyStimulusToBody(rock, { phase: 'kinetic', tier: 't2', thermalDelta: 0, kineticImpulse: 0,
    baseDamage: 0 }, new V(0, 0, -1));
  return rock;
}

describe('Context-sensitive field controls', () => {
  it('distinguishes a chilled fracture face without changing the rock or looking through cover', () => {
    const stone = world.addStaticBox(new V(0,1,-2.95),new V(1,1,.74),new THREE.Group(),'shale',['BrittleRock']);
    expect(hint()).toBe('fissure');
    expect(stone.state.temperature).toBe(0);
    world.applyStimulusToBody(stone,{phase:'cryo',tier:'t0',thermalDelta:-35,kineticImpulse:5,baseDamage:16},
      new V(0,0,-1));
    expect(hint()).toBe('chilled');
    expect(stone.fractured).toBeFalsy();
    world.addDynamicBox(new V(0,1,-1.3),new V(.4,.5,.4),new THREE.Group(),'箱',[],2,1);
    expect(hint()).toBeNull();
  });
  it('uses the first wall in the actual W direction with a 1.6 m limit, without grabbing', () => {
    buildClimbingRuins(world, surfaces);
    player.position.set(10.8, 0, 13.61);
    expect(hint()).toBeNull();
    player.position.z = 13.59;
    expect(hint()).toBe('climb');
    expect(player.position.z).toBe(13.59);
    expect(player.locomotion).toBe('grounded');
    player.yaw = Math.PI;
    expect(hint()).toBeNull();
    player.yaw = 0;
    world.addDynamicBox(new V(10.8, 1, 12.8), new V(.3, .3, .3), new THREE.Group(), '箱', ['MovableBody'], 2, 1);
    expect(hint()).toBeNull();
  });

  it.each([[11.7, 0], [6.9, Math.PI]])('recognizes the actual 1.55 m passage from z=%s', (z, yaw) => {
    player.position.set(6.4, 0, z);
    player.yaw = yaw;
    expect(hint()).toBeNull();
    buildClimbingRuins(world, surfaces);
    expect(hint()).toBe('passage');
    player.locomotion = 'crouching';
    expect(hint()).toBeNull();
    player.locomotion = 'grounded';
    player.position.x = 4.5;
    expect(hint()).toBe('climb');
  });

  it('suggests a glide only inside a live thermal while airborne, ahead of other actions', () => {
    lockRock(-2);
    world.spawnSurfacePatch('burning_zone', new V(), new V(0, 1, 0), 3, true);
    expect(hint()).toBe('stasis');
    player.locomotion = 'airborne';
    expect(hint()).toBe('glide');
    player.locomotion = 'gliding';
    expect(hint()).toBeNull();
    player.locomotion = 'airborne';
    player.position.y = 14;
    expect(hint()).toBeNull();
    const grass = new V(29.5, meadowHeight(29.5, 28.5), 28.5);
    player.position.copy(grass).addScalar(1);
    world.meadow.react('thermal', grass, 2);
    expect(hint()).toBe('glide');
    world.meadow.react('cryo', grass, 3);
    expect(hint()).toBeNull();
    world.climate.steam(grass, 2);
    expect(hint()).toBe('glide');
  });

  it('requires a reachable stasis target, and stops prompting at full impulse', () => {
    const rock = lockRock(-3.3);
    expect(hint()).toBe('stasis');
    player.position.z = .2;
    expect(hint()).toBeNull();
    player.position.z = 0;
    player.yaw = Math.PI;
    expect(hint()).toBeNull();
    player.yaw = 0;
    for (let i = 0; i < 6; i++) world.applyStimulusToBody(rock, {
      phase: 'kinetic', tier: 't0', thermalDelta: 0, kineticImpulse: 0, baseDamage: 0,
    }, new V(0, 0, -1));
    expect(rock.state.isStasis).toBe(true);
    expect(hint()).toBeNull();
  });

  it('does not offer an obstructed target or fixed turret for kinetic storage', () => {
    lockRock(-2);
    const turret = world.addStaticBox(new V(0, 1, -1), new V(.3, .3, .3), new THREE.Group(), '炮台', ['CombatUnit']);
    turret.state.isStasis = true;
    expect(hint()).toBeNull();
  });

  it('yields to target lock, pending tether, and defeat prompts', () => {
    const rock = lockRock(-2);
    player.lockedTarget = rock;
    expect(hint()).toBeNull();
    player.lockedTarget = null;
    world.pendingTetherTarget = rock;
    expect(hint()).toBeNull();
    world.pendingTetherTarget = null;
    player.hp = 0;
    expect(hint()).toBeNull();
  });
});
