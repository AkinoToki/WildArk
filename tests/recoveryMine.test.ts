import RAPIER from '@dimforge/rapier3d-compat';
import { Group, PerspectiveCamera, Scene, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { EnergyCircuit } from '../src/arts/EnergyCircuit';
import type { InputSnapshot } from '../src/core/InputManager';
import { SoundSynth } from '../src/core/SoundSynth';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { PlayerController } from '../src/player/PlayerController';
import {
  collectDrop,
  createRecoveryWorld,
  verifyConservation,
} from '../src/recovery/sim/engine';
import { countInInventory } from '../src/recovery/sim/inventory';
import { WORLD_CONFIG } from '../src/recovery/sim/types';
import { FractureBridge } from '../src/recovery/world/FractureBridge';

async function createCaveHarness(seed = 202607) {
  const noop = () => {};
  let bridge!: FractureBridge;
  const physics = new PhysicsWorld(new Scene(), {
    onReactionLog: noop,
    onFloatingNumber: noop,
    onSound: noop,
    onSpRefill: noop,
    onBrittleFracture: (sb, stim, pos) => bridge?.onBrittleFracture(sb, stim, pos),
  });
  await physics.init();
  // Flat ground plane matching the East apron (y = 0)
  physics.addStaticBox(
    new Vector3(52.8, -0.5, -5),
    new Vector3(25, 0.5, 30),
    new Group(),
    '检修区地基'
  );
  const state = createRecoveryWorld({ seed });
  bridge = new FractureBridge(physics);
  bridge.mount(state, false);
  return { physics, state, bridge };
}

describe('R02 / A03: real Rapier cave clearance, multi-route ore fracture, and negative guards', () => {
  it('supports cryo+kinetic, heavy boulder impact, and explosion while rejecting weak hits, silent removal, and Z-01 rift wall', async () => {
    const { physics, state, bridge } = await createCaveHarness(202607);
    try {
      const [veinA, veinB, veinC] = state.veins;
      const bodyA = bridge.getOreBody(veinA.veinId)!;
      const bodyB = bridge.getOreBody(veinB.veinId)!;
      const bodyC = bridge.getOreBody(veinC.veinId)!;
      expect(bodyA).toBeDefined();
      expect(bodyB).toBeDefined();
      expect(bodyC).toBeDefined();

      // Add an unregistered brittle wall mimicking Z-01 riftWall
      const oldWall = physics.addStaticBox(
        new Vector3(0, 1.9, -27),
        new Vector3(3.5, 1.9, 0.6),
        new Group(),
        '脆性结晶岩墙',
        ['BrittleRock']
      );

      // 1. Weak kinetic hit (15 < 18 unchilled) must NOT break ore A
      physics.applyStimulusToBody(
        bodyA,
        { phase: 'kinetic', tier: 't0', thermalDelta: 0, kineticImpulse: 15, baseDamage: 18 },
        new Vector3(0, 0, -1)
      );
      expect(bodyA.state.destroyed).toBe(false);
      expect(bridge.flushFractures(state)).toHaveLength(0);

      // 2. Method 1: Cryo chill (-35 -> temp -35 <= -30 -> threshold 11.7) + Kinetic T0 (15 >= 11.7)
      physics.applyStimulusToBody(
        bodyA,
        { phase: 'cryo', tier: 't0', thermalDelta: -35, kineticImpulse: 5, baseDamage: 16 },
        new Vector3(0, 0, -1)
      );
      expect(bodyA.state.destroyed).toBe(false);
      bridge.updateVisuals(0.1);
      physics.applyStimulusToBody(
        bodyA,
        { phase: 'kinetic', tier: 't0', thermalDelta: 0, kineticImpulse: 15, baseDamage: 18 },
        new Vector3(0, 0, -1)
      );
      expect(bodyA.state.destroyed).toBe(true);
      const dropsA = bridge.flushFractures(state);
      expect(dropsA).toHaveLength(1);
      expect(dropsA[0].qty).toBe(4);
      expect(veinA.remainingUnits).toBe(0);

      // Duplicate flush produces nothing
      expect(bridge.flushFractures(state)).toHaveLength(0);

      // 3. Method 2: Real Rapier heavy boulder collision breaks ore B
      const bPos = physics.getBodyPos(bodyB);
      const stone = physics.addDynamicSphere(
        new Vector3(bPos.x + (bPos.x > 52.8 ? -2.2 : 2.2), bPos.y, bPos.z),
        0.9,
        new Group(),
        '测试重岩球',
        ['MovableBody'],
        5.5,
        3
      );
      const dirToB = bPos.clone().sub(physics.getBodyPos(stone)).normalize();
      stone.body.setLinvel({ x: dirToB.x * 16, y: 0.5, z: dirToB.z * 16 }, true);
      for (let i = 0; i < 30 && !bodyB.state.destroyed; i++) {
        physics.step(1 / 60);
      }
      expect(bodyB.state.destroyed).toBe(true);
      const dropsB = bridge.flushFractures(state);
      expect(dropsB).toHaveLength(1);
      expect(dropsB[0].qty).toBe(4);

      // 4. Method 3: Real Thermal Explosion breaks ore C AND breaks old Z-01 wall, but ONLY ore C pays out
      physics.triggerExplosion(physics.getBodyPos(oldWall), 6, 34, 'thermal');
      expect(oldWall.state.destroyed).toBe(true);
      expect(bridge.flushFractures(state)).toHaveLength(0);

      physics.triggerExplosion(physics.getBodyPos(bodyC), 5.5, 24, 'thermal');
      expect(bodyC.state.destroyed).toBe(true);
      const dropsC = bridge.flushFractures(state);
      expect(dropsC).toHaveLength(1);
      expect(dropsC[0].itemId).toBe('cuOre');
      expect(dropsC[0].qty).toBe(4);

      // 5. Collect all three pending drops
      for (const drop of [...state.pendingDrops]) {
        collectDrop(state, drop.dropId);
      }
      expect(countInInventory(state.bag, 'feOre')).toBe(8);
      expect(countInInventory(state.bag, 'cuOre')).toBe(4);
      expect(verifyConservation(state)).toEqual({ ok: true, errors: [] });

      // 6. Arena reset must NEVER respawn mined veins or regenerate materials
      physics.clearDynamicWorld();
      physics.addStaticBox(
        new Vector3(52.8, -0.5, -5),
        new Vector3(25, 0.5, 30),
        new Group(),
        '检修区地基'
      );
      bridge.mount(state, true);
      expect(bridge.getOreBody(veinA.veinId)).toBeUndefined();
      expect(bridge.getOreBody(veinB.veinId)).toBeUndefined();
      expect(bridge.getOreBody(veinC.veinId)).toBeUndefined();
      expect(countInInventory(state.bag, 'feOre')).toBe(8);
      expect(countInInventory(state.bag, 'cuOre')).toBe(4);
    } finally {
      physics.world.free();
    }
  });

  it('produces zero ore on silent destroyBody or retireBody', async () => {
    const { physics, state, bridge } = await createCaveHarness(202607);
    try {
      const [veinA, veinB] = state.veins;
      const bodyA = bridge.getOreBody(veinA.veinId)!;
      const bodyB = bridge.getOreBody(veinB.veinId)!;

      physics.destroyBody(bodyA, true);
      physics.retireBody(bodyB);
      expect(bridge.flushFractures(state)).toHaveLength(0);
      expect(veinA.remainingUnits).toBe(4);
      expect(veinB.remainingUnits).toBe(4);
      expect(state.pendingDrops).toHaveLength(0);
    } finally {
      physics.world.free();
    }
  });

  it('allows the real player controller to enter via South portal, reach cave interior, and exit via West escape', async () => {
    const { physics } = await createCaveHarness(202607);
    try {
      const sound = new SoundSynth();
      sound.enabled = false;
      const player = new PlayerController(
        physics.scene,
        new PerspectiveCamera(),
        physics,
        new EnergyCircuit(),
        sound
      );

      // Start outside South Portal facing north into cave
      player.position.set(52.8, 0, -2.5);
      const stepTo = (tx: number, tz: number, maxFrames = 360) => {
        for (let i = 0; i < maxFrames; i++) {
          const dx = tx - player.position.x;
          const dz = tz - player.position.z;
          if (Math.hypot(dx, dz) < 0.75) return true;
          player.yaw = Math.atan2(-dx, -dz);
          player.update(
            1 / 60,
            { moveX: 0, moveZ: -1, mouseDX: 0, mouseDY: 0, selectSlot: null } as InputSnapshot,
            false
          );
          physics.step(1 / 60);
        }
        return Math.hypot(tx - player.position.x, tz - player.position.z) < 0.75;
      };

      // Walk through South portal into cave center
      expect(stepTo(52.8, -10.5, 240)).toBe(true);
      // Verify roof exists overhead inside the cave
      const roofRay = new RAPIER.Ray(
        { x: 52.8, y: 1.5, z: -10.5 },
        { x: 0, y: 1, z: 0 }
      );
      const roofHit = physics.world.castRay(roofRay, 4.0, true);
      expect(roofHit).not.toBeNull();
      expect(roofHit!.timeOfImpact).toBeGreaterThan(2.0);

      // Walk north to West Escape Exit corridor and exit outside x < 48.2
      expect(stepTo(52.0, -14.0, 200)).toBe(true);
      expect(stepTo(47.8, -14.0, 240)).toBe(true);
      expect(player.position.x).toBeLessThan(48.6);

      // Verify all candidate anchors in config have real floor below them
      for (const anchor of WORLD_CONFIG.anchors) {
        const floorHit = physics.world.castRay(
          new RAPIER.Ray({ x: anchor.x, y: anchor.y + 0.5, z: anchor.z }, { x: 0, y: -1, z: 0 }),
          2.5,
          true
        );
        expect(floorHit, `floor below ${anchor.id}`).not.toBeNull();
      }
    } finally {
      physics.world.free();
    }
  });
});
