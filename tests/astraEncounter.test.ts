import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EnergyCircuit } from '../src/arts/EnergyCircuit';
import { AstraEncounter, astraLanding } from '../src/combat/AstraEncounter';
import { SoundSynth } from '../src/core/SoundSynth';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { PlayerController } from '../src/player/PlayerController';

const V = THREE.Vector3;
const sun = new THREE.Color(1, 1, 1);
const dt = 1 / 60;
let world: PhysicsWorld;
let player: PlayerController;
let astra: AstraEncounter;
const pose = () => ({ root: new THREE.Group(), update: vi.fn(), reset: vi.fn() });

beforeEach(async () => {
  const scene = new THREE.Scene();
  world = new PhysicsWorld(scene, {
    onFloatingNumber: vi.fn(), onReactionLog: vi.fn(), onSound: vi.fn(), onSpRefill: vi.fn(),
  });
  await world.init();
  const sound = new SoundSynth();
  sound.enabled = false;
  player = new PlayerController(scene, new THREE.PerspectiveCamera(), world, new EnergyCircuit(), sound);
  player.group.visible = true;
  player.position.copy(astraLanding);
  astra = new AstraEncounter(world, async () => pose());
});

afterEach(() => world.world.free());

function tick(frames = 1) {
  for (let i = 0; i < frames; i++) {
    player.damage.beginFrame(dt);
    astra.beforeStep(dt, player);
    world.step(dt, player.damage);
    astra.afterStep(dt, player, sun, false);
  }
}

describe('Astra in the Rapier sandbox', () => {
  it('allows retry after a failed GLB request without leaving a hidden combatant', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const load = vi.fn(async () => pose()).mockRejectedValueOnce(new Error('missing GLB'));
    try {
      astra = new AstraEncounter(world, load);
      await astra.summon();
      tick();
      expect(astra.failed).toBe(true);
      expect(astra.engaged).toBe(false);
      expect(world.bodies).toHaveLength(0);
      await astra.summon();
      tick();
      expect(astra.failed).toBe(false);
      expect(world.bodies).toHaveLength(1);
      expect(load).toHaveBeenCalledTimes(2);
    } finally {
      warn.mockRestore();
    }
  });

  it('defers loading, discards a stale summon and reuses the same rig after a reset', async () => {
    const load = vi.fn(async () => pose());
    astra = new AstraEncounter(world, load);
    tick();
    expect(load).not.toHaveBeenCalled();
    const loading = astra.summon();
    void astra.summon();
    astra.reset();
    await loading;
    tick();
    expect(world.bodies).toHaveLength(0);
    for (let i = 0; i < 2; i++) {
      await astra.summon();
      tick(149);
      expect(world.bodies).toHaveLength(1);
      expect(world.enemyProjectiles).toHaveLength(1);
      expect(player.lockedTarget).toBe(astra.unit);
      expect(world.scene.getObjectByName('Astra encounter')).toBe(astra.unit!.mesh);
      world.clearDynamicWorld();
      astra.reset();
      player.resetPosition();
      player.position.copy(astraLanding);
      expect(world.enemyProjectiles).toHaveLength(0);
      expect(world.scene.getObjectByName('Astra encounter')).toBeUndefined();
    }
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('uses the actual hit shape, damages the operator once and follows the moving rig', async () => {
    await astra.summon();
    tick();
    const unit = astra.unit!;
    expect(world.raycast(new V(-20, 1, 30), new V(0, 0, -1), 8)?.body).toBe(unit);
    expect(unit.collider.halfExtents().y).toBeCloseTo(.88, 4);
    const flare = unit.mesh.getObjectByName('Astra · Flare')!;
    expect(flare.scale.x).toBeCloseTo(1.1);
    tick(144);
    const muzzle = flare.localToWorld(new V(0, 1.12, .78));
    expect(world.enemyProjectiles[0].position.distanceTo(muzzle)).toBeLessThan(.01);
    tick(35);
    expect(player.hp).toBe(4);
    expect(player.damage.immunity).toBeGreaterThan(0);
    tick(132);
    expect(world.getBodyPos(unit).x).not.toBe(-20);
    expect(world.getBodyPos(unit).distanceTo(unit.mesh.position)).toBeLessThan(.001);
  });

  it('cancels even a release-frame freeze, thaws, resists a second lock and rearms', async () => {
    await astra.summon();
    tick(143);
    const unit = astra.unit!;
    const freeze = () => world.applyStimulusToBody(unit, {
      phase: 'cryo', tier: 't2', thermalDelta: -100, kineticImpulse: 0, baseDamage: 10,
    }, new V(0,0,-1));
    astra.beforeStep(dt, player);
    world.step(dt, player.damage);
    freeze();
    astra.afterStep(dt, player, sun, true);
    expect(unit.state.isFrozen).toBe(true);
    expect(unit.mesh.getObjectByName('Astra · Flare')!.visible).toBe(false);
    tick(134);
    expect(world.enemyProjectiles).toHaveLength(0);
    expect(unit.state.isFrozen).toBe(false);
    freeze();
    expect(unit.state.isFrozen).toBe(false);
    expect(unit.state.hp).toBe(880);
    tick(480);
    freeze();
    expect(unit.state.isFrozen).toBe(true);
  });

  it('returns a real pulse through a pad and preserves the kinematic body after stasis', async () => {
    await astra.summon();
    tick(145);
    const shot = world.enemyProjectiles[0];
    const normal = shot.velocity.clone().normalize().negate();
    world.spawnSurfacePatch('repulsion_pad', shot.position.clone(), normal, 1);
    tick(3);
    expect(world.enemyProjectiles).toHaveLength(0);
    expect(astra.unit!.state.hp).toBe(835);
    expect(astra.unit!.state.isStasis).toBe(true);
    world.applyStimulusToBody(astra.unit!, {
      phase: 'thermal', tier: 't0', thermalDelta: 0, kineticImpulse: 0, baseDamage: 10,
    },new V(0,0,-1));
    expect(astra.unit!.state.hp).toBe(825);
    expect(astra.unit!.stasisStoredPower).toBe(0);
    expect(player.hp).toBe(5);
    tick(140);
    expect(astra.unit!.state.isStasis).toBe(false);
    expect(astra.unit!.body.isKinematic()).toBe(true);
  });

  it('drops the lock and cancels live shots on defeat without removing unrelated shots', async () => {
    await astra.summon();
    tick(146);
    world.spawnEnemyProjectile(new V(0,1,0), new V(1,0,0));
    world.applyStimulusToBody(astra.unit!, {
      phase: 'thermal', tier: 't1', thermalDelta: 0, kineticImpulse: 0, baseDamage: 900,
    },new V(0,0,-1));
    tick(160);
    expect(astra.unit!.state.destroyed).toBe(true);
    expect(astra.engaged).toBe(false);
    expect(player.lockedTarget).toBeNull();
    expect(world.enemyProjectiles).toHaveLength(1);
    expect(world.enemyProjectiles[0].owner).toBeUndefined();
    expect(player.hp).toBe(5);
  });
});
