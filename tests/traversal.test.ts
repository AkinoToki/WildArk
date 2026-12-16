import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { EnergyCircuit } from '../src/arts/EnergyCircuit';
import type { InputSnapshot } from '../src/core/InputManager';
import { SoundSynth } from '../src/core/SoundSynth';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { PlayerController } from '../src/player/PlayerController';
import { buildClimbingRuins } from '../src/sandbox/ClimbingRuins';
import { buildMeadow, meadowHeight } from '../src/visuals/HighlandTerrain';
import type { ProceduralMaterialSet } from '../src/visuals/ProceduralMaterials';

const V = THREE.Vector3;
const materials = {
  concretePanel: new THREE.MeshStandardMaterial(),
  boulderRock: new THREE.MeshStandardMaterial(),
  meadowGround: new THREE.MeshLambertMaterial(),
} as ProceduralMaterialSet;
let physics: PhysicsWorld;
let player: PlayerController;

beforeEach(async () => {
  const scene = new THREE.Scene();
  physics = new PhysicsWorld(scene, {
    onFloatingNumber: vi.fn(), onReactionLog: vi.fn(), onSound: vi.fn(), onSpRefill: vi.fn(),
  });
  await physics.init();
  buildMeadow(physics, materials);
  buildClimbingRuins(physics, materials);
  physics.world.updateSceneQueries();
  const sound = new SoundSynth();
  sound.enabled = false;
  player = new PlayerController(scene, new THREE.PerspectiveCamera(), physics, new EnergyCircuit(), sound);
  player.position.set(10.8, meadowHeight(10.8, 14), 14);
});
afterEach(() => physics.world.free());

function tick(input: Partial<InputSnapshot> = {}, frames = 1, dt = 1 / 60): void {
  const sample = { moveX: 0, moveZ: 0, mouseDX: 0, mouseDY: 0, selectSlot: null, ...input } as InputSnapshot;
  for (let i = 0; i < frames; i++) player.update(dt, sample, false);
}

describe('Traversal against Rapier colliders', () => {
  it('stays crouched under a low lintel, then stands once clear', () => {
    physics.addStaticBox(new V(0, 1.8, 0), new V(2, .3, 2), new THREE.Group(), 'lintel');
    physics.world.updateSceneQueries();
    player.position.set(0, 0, 3);
    tick({ letGoPressed: true });
    tick({ moveZ: -1, sprint: true }, 60);
    expect(player.position.z).toBeCloseTo(0, 1);
    expect(player.velocity.z).toBeCloseTo(-3.1);
    tick({ letGoPressed: true });
    tick({ jumpPressed: true });
    expect(player.locomotion).toBe('crouching');
    tick({ moveZ: -1 }, 60);
    tick({ letGoPressed: true });
    expect(player.locomotion).toBe('grounded');
  });

  it.each([30, 60, 144])('rolls 4.2 m at %i Hz and resets its pose', hz => {
    tick({ rollPressed: true, moveX: 1 }, 1, 1 / hz);
    expect(player.locomotion).toBe('rolling');
    expect(player.rollProgress).toBeGreaterThan(0);
    tick({}, hz, 1 / hz);
    expect(player.position.x).toBeCloseTo(15);
    expect(player.locomotion).toBe('grounded');
    expect(player.rollProgress).toBe(0);
  });

  it('blocks rolling through a wall, then grabs, traverses sideways and mantles', () => {
    tick({ rollPressed: true });
    tick({}, 30);
    expect(player.position.z).toBeGreaterThan(12.37);
    tick({ moveZ: -1 });
    expect(player.locomotion).toBe('climbing');
    tick({ moveX: 1 }, 15);
    expect(player.position.x).toBeGreaterThan(11.5);
    expect(player.position.z).toBeCloseTo(12.44);
    tick({ moveZ: -1 }, 70);
    expect(player.mantleProgress).toBeGreaterThan(0);
    tick({}, 24);
    expect(player.locomotion).toBe('grounded');
    expect(player.position.y).toBeCloseTo(4.9);
    expect(player.position.z).toBeLessThan(12);
  });

  it('climbs the north pier from the uneven meadow without a vine', () => {
    player.position.set(-18, meadowHeight(-18, -22), -22);
    tick({ moveZ: -1 }, 166);
    expect(player.locomotion).toBe('grounded');
    expect(player.position.y).toBeCloseTo(8);
    expect(player.position.z).toBeLessThan(-25);
  });

  it('keeps walking up a shallow ramp and onto its raised deck', () => {
    const q = new THREE.Quaternion().setFromAxisAngle(new V(1, 0, 0), Math.asin(4.4 / 18));
    const center = new V(0, -.4, 9).applyQuaternion(q).add(new V(24, 4.4, -20.5));
    physics.addStaticBox(center, new V(5, .4, 9), new THREE.Group(), 'ramp', [], q);
    physics.addStaticBox(new V(24, 2.2, -23.5), new V(5, 2.2, 3), new THREE.Group(), 'deck', ['ClimbableWall']);
    physics.world.updateSceneQueries();
    player.position.set(24, 0, 0);
    for (let frame = 0; frame < 166; frame++) {
      tick({ moveZ: -1 });
      expect(player.locomotion).toBe('grounded');
    }
    expect(player.position.y).toBeCloseTo(4.4);
    expect(player.position.z).toBeLessThan(-21);
  });

  it.each(['jumpPressed', 'letGoPressed'] as const)('releases the wall on %s without immediately re-grabbing', action => {
    tick({ moveZ: -1 }, 40);
    expect(player.locomotion).toBe('climbing');
    const y = player.position.y;
    tick({ [action]: true });
    tick({ moveZ: -1 }, 8);
    expect(player.locomotion).toBe('airborne');
    expect(player.position.y > y).toBe(action === 'jumpPressed');
    expect(player.position.z).toBeGreaterThan(12.37);
  });

  it('keeps vine climbing faster and rising on an active meadow updraft', () => {
    physics.spawnVineLadder(new V(10.8, 1, 12), new V(0, 0, 1));
    tick({ moveZ: -1 }, 20);
    expect(player.locomotion).toBe('climbing');
    expect(player.velocity.y).toBeCloseTo(6.5);
    tick({ letGoPressed: true });
    tick({}, 30);
    expect(player.locomotion).toBe('grounded');
    physics.meadow.react('thermal', player.position, 2);
    tick({ jumpPressed: true });
    tick({}, 25);
    tick({ jumpPressed: true });
    tick({}, 15);
    expect(player.locomotion).toBe('gliding');
    expect(player.velocity.y).toBeGreaterThan(2);
  });

  it('follows a short vine onto the bare wall and mantles at the real lip', () => {
    physics.spawnVineLadder(new V(10.8, 1, 12), new V(0, 0, 1), 1.8);
    tick({ moveZ: -1 }, 32);
    expect(player.locomotion).toBe('climbing');
    expect(player.velocity.y).toBeCloseTo(3.5);
    expect(player.position.z).toBeCloseTo(12.44);
    tick({ moveZ: -1 }, 54);
    expect(player.locomotion).toBe('grounded');
    expect(player.position.y).toBeCloseTo(4.9);
  });

  it('launches away from a repulsion pad partway up the wall', () => {
    tick({ moveZ: -1 }, 45);
    expect(player.locomotion).toBe('climbing');
    physics.spawnSurfacePatch('repulsion_pad', new V(10.8, 2, 12), new V(0, 0, 1), 1);
    tick({ moveZ: -1 });
    expect(player.locomotion).toBe('airborne');
    expect(player.velocity.z).toBeGreaterThan(10);
    expect(player.velocity.y).toBeGreaterThan(10);
  });

  it('keeps the locked dodge active long enough for Tactical Reflex', () => {
    player.lockedTarget = physics.bodies[1];
    tick({ jumpPressed: true });
    tick({}, 6);
    expect(player.locomotion).toBe('dodging');
    physics.enemyProjectiles.push({
      id: 'test', position: player.position.clone(), reflected: false, mesh: new THREE.Mesh(),
      velocity: new V(), life: 1,
    });
    tick();
    expect(player.getTimeScale()).toBe(.25);
    tick({}, 12);
    expect(player.locomotion).toBe('grounded');
    tick({ ridePressed: true, jumpHeld: true });
    tick({ jumpHeld: true }, 30);
    const y = player.position.y;
    tick({ descendHeld: true }, 45);
    expect(player.locomotion).toBe('riding');
    expect(player.position.y).toBeLessThan(y);
  });
});


describe('Field interaction from player inputs', () => {
  it('takes the maintenance passage crouched or rolling and cannot stand inside', () => {
    player.position.set(6.4, 0, 11.7);
    tick({ moveZ: -1 }, 15);
    expect(player.position.z).toBeGreaterThan(10.95);
    tick({ letGoPressed: true });
    tick({ moveZ: -1 }, 35);
    expect(player.position.z).toBeCloseTo(9.3, 1);
    tick({ letGoPressed: true });
    expect(player.locomotion).toBe('crouching');
    tick({ moveZ: -1 }, 42);
    tick({ letGoPressed: true });
    expect(player.locomotion).toBe('grounded');
    tick({ moveZ: 1, rollPressed: true });
    tick({}, 32);
    expect(player.position.z).toBeGreaterThan(11);
    expect(player.locomotion).toBe('grounded');
  });

  it('ignites, extinguishes and restores the patch struck with a staff', () => {
    player.position.set(7, 0, 16);
    tick({ selectSlot: 1, lmbReleased: true });
    expect(physics.meadow.hasUpdraft(player.position)).toBe(true);
    physics.meadow.step(.4);
    tick({ selectSlot: 2, lmbReleased: true });
    expect(physics.meadow.burning.size).toBe(0);
    tick({ selectSlot: 4, lmbReleased: true });
    physics.meadow.step(1.3);
    expect(physics.meadow.pixels.some((v, i) => i % 4 === 1 && v > 0)).toBe(false);
  });

  it.each([1, 2])('puts T%i fire at the aimed ground contact without a duplicate heat disc', tier => {
    player.position.set(7, 0, 22);
    player.pitch = .52;
    tick({ aimHeld: true }, 36);
    tick({ aimHeld: true, lmbHeld: true }, tier === 1 ? 3 : 42);
    tick({ aimHeld: true, lmbReleased: true });
    expect(physics.meadow.burning.size).toBeGreaterThan(tier === 1 ? 2 : 16);
    expect(physics.patches.filter(p => p.kind === 'burning_zone')).toHaveLength(0);
  });
});
