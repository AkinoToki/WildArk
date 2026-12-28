import RAPIER from '@dimforge/rapier3d-compat';
import { Group, InstancedMesh, Light, Mesh, PerspectiveCamera, Scene, Vector3 } from 'three';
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
  // Mirror SandboxArena's 3-box split around the shaft opening x in [50, 56], z in [-16, -4]
  physics.addStaticBox(new Vector3(125, -0.5, 0), new Vector3(69, 0.5, 50), new Group(), '东线地基');
  physics.addStaticBox(new Vector3(53, -0.5, -33), new Vector3(3, 0.5, 17), new Group(), '东线地基北');
  physics.addStaticBox(new Vector3(53, -0.5, 23), new Vector3(3, 0.5, 27), new Group(), '东线地基南');

  const state = createRecoveryWorld({ seed });
  bridge = new FractureBridge(physics);
  bridge.mount(state, false);
  return { physics, state, bridge };
}

describe('R02 / A03: underground canal tunnel, giant crystal grotto, multi-route ore fracture, and negative guards', () => {
  it('supports cryo+kinetic, heavy boulder impact, and explosion underground while rejecting weak hits, silent removal, and Z-01 rift wall', async () => {
    const { physics, state, bridge } = await createCaveHarness(202607);
    try {
      const [veinA, veinB, veinC] = state.veins;
      const bodyA = bridge.getOreBody(veinA.veinId)!;
      const bodyB = bridge.getOreBody(veinB.veinId)!;
      const bodyC = bridge.getOreBody(veinC.veinId)!;
      expect(bodyA).toBeDefined();
      expect(bodyB).toBeDefined();
      expect(bodyC).toBeDefined();
      expect(physics.getBodyPos(bodyA).y).toBeLessThan(-5);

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

      // 2. Method 1: Cryo chill + Kinetic T0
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
      expect(dropsA[0].position.y).toBeLessThan(-6);
      expect(veinA.remainingUnits).toBe(0);

      // 3. Method 2: Real Rapier heavy boulder collision breaks ore B underground
      const bPos = physics.getBodyPos(bodyB);
      const stone = physics.addDynamicSphere(
        new Vector3(bPos.x + (bPos.x > 53 ? -2.2 : 2.2), bPos.y, bPos.z),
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

      // 5. Collect all three underground pending drops
      for (const drop of [...state.pendingDrops]) {
        collectDrop(state, drop.dropId);
      }
      expect(countInInventory(state.bag, 'feOre')).toBe(8);
      expect(countInInventory(state.bag, 'cuOre')).toBe(4);
      expect(verifyConservation(state)).toEqual({ ok: true, errors: [] });

      // 6. Arena reset must NEVER respawn mined veins
      physics.clearDynamicWorld();
      physics.addStaticBox(new Vector3(125, -0.5, 0), new Vector3(69, 0.5, 50), new Group(), '东线地基');
      physics.addStaticBox(new Vector3(53, -0.5, -33), new Vector3(3, 0.5, 17), new Group(), '东线地基北');
      physics.addStaticBox(new Vector3(53, -0.5, 23), new Vector3(3, 0.5, 27), new Group(), '东线地基南');
      bridge.mount(state, true);
      expect(bridge.getOreBody(veinA.veinId)).toBeUndefined();
      expect(bridge.getOreBody(veinB.veinId)).toBeUndefined();
      expect(bridge.getOreBody(veinC.veinId)).toBeUndefined();
    } finally {
      physics.world.free();
    }
  });

  it('rebuilds cave latches on a trial return without advancing the formal epoch', async () => {
    const {physics, bridge, state} = await createCaveHarness();
    try {
      const original = bridge.getCaveObjects();
      const before = structuredClone(state);
      physics.clearDynamicWorld();
      bridge.mount(state, false);
      expect(bridge.getCaveObjects()).not.toBe(original);
      expect(state).toEqual(before);
      expect(bridge.getOreBody(state.veins[0].veinId)!.collider.isEnabled()).toBe(true);
      const count = physics.world.colliders.len();
      bridge.mount(state, false);
      expect(physics.world.colliders.len()).toBe(count);
    } finally {
      physics.world.free();
    }
  });

  it('replaces live veins and drops without duplicating the cave or replaying stale fractures on import', async () => {
    const { physics, bridge, state } = await createCaveHarness();
    try {
      const original = bridge.getCaveObjects()!;
      const count = physics.world.colliders.len();
      const ore = bridge.getOreBody(state.veins[0].veinId)!;
      physics.triggerExplosion(physics.getBodyPos(ore), 1.4, 24, 'thermal');
      expect(ore.fractured).toBe(true);

      const next = createRecoveryWorld({ seed: 81 });
      bridge.mount(next);
      expect(bridge.flushFractures(next)).toEqual([]);
      expect(bridge.getCaveObjects()).toBe(original);
      expect(physics.world.colliders.len()).toBe(count);
      const nextOre = bridge.getOreBody(next.veins[0].veinId)!;
      physics.triggerExplosion(physics.getBodyPos(nextOre), 1.4, 24, 'thermal');
      expect(bridge.flushFractures(next)).toHaveLength(1);
      const piles = physics.scene.getObjectByName('recovery_pending_drops')!;
      expect(piles.children).toHaveLength(1);

      for (let i = 0; i < 3; i++) {
        bridge.mount(state);
        expect(bridge.getCaveObjects()).toBe(original);
        expect(physics.world.colliders.len()).toBe(count);
        expect(physics.bodies).toHaveLength(count);
        expect(piles.children).toHaveLength(0);
        bridge.mount(next);
        expect(physics.world.colliders.len()).toBe(count - 1);
        expect(bridge.getOreBody(next.veins[0].veinId)).toBeUndefined();
        expect(piles.children).toHaveLength(1);
      }
      expect(verifyConservation(next).ok).toBe(true);
      bridge.dispose();
      expect(physics.world.colliders.len()).toBe(3); // Only the arena foundation remains.
    } finally {
      physics.world.free();
    }
  });

  it('batches the quartz and steelwork, with shared water and no scene lights', async () => {
    const { physics, bridge } = await createCaveHarness();
    try {
      const { decorGroup, boulder } = bridge.getCaveObjects()!;
      const quartz = decorGroup.getObjectByName('乳石英晶簇') as Mesh;
      const steel = decorGroup.getObjectByName('钢制暗河步道和检修桥') as InstancedMesh;
      expect(quartz.geometry.index!.count / 3).toBe(187 * 18);
      expect(steel.count).toBeGreaterThan(250);
      expect((decorGroup.getObjectByName('翡翠暗河') as Mesh).material)
        .toBe((decorGroup.getObjectByName('晶洞北侧翡翠水潭') as Mesh).material);
      let meshes = 0;
      decorGroup.traverse(part => {
        expect(part).not.toBeInstanceOf(Light);
        if (part instanceof Mesh) meshes++;
      });
      expect(meshes).toBeLessThan(32);
      expect(physics.getBodyPos(boulder).x).toBeGreaterThan(55);
      expect(physics.bodies.filter(b => b.state.label === '暗河步道护栏')).toHaveLength(2);
    } finally {
      physics.world.free();
    }
  });

  it('hides only buried detail at street level, never the gantry, bodies or sky view', async () => {
    const { physics, bridge } = await createCaveHarness();
    try {
      const { decorGroup, shaft, boulder } = bridge.getCaveObjects()!;
      const count = physics.world.colliders.len();
      bridge.focusMine(new Vector3(121,1.4,22));
      expect(shaft.visible).toBe(false);
      expect(decorGroup.visible).toBe(true);
      expect(boulder.mesh.visible).toBe(true);
      bridge.focusMine(new Vector3(121,56,22));
      expect(shaft.visible).toBe(true);
      bridge.focusMine(new Vector3(53,-6,-42),601.75);
      expect(bridge.getCaveObjects()!.waterTime.value).toBe(601.75);
      expect(shaft.visible).toBe(true);
      expect(physics.world.colliders.len()).toBe(count);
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

  it('walks smoothly from surface yard down the sloped tunnel into the y=-7.2 crystal grotto and back up without jumping', async () => {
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

      player.position.set(53.0, 0, -2.0);
      const stepTo = (tx: number, tz: number, maxFrames = 600) => {
        for (let i = 0; i < maxFrames; i++) {
          const dx = tx - player.position.x;
          const dz = tz - player.position.z;
          if (Math.hypot(dx, dz) < 0.8) return true;
          player.yaw = Math.atan2(-dx, -dz);
          player.update(
            1 / 60,
            { moveX: 0, moveZ: -1, mouseDX: 0, mouseDY: 0, selectSlot: null } as InputSnapshot,
            false
          );
          physics.step(1 / 60);
        }
        return Math.hypot(tx - player.position.x, tz - player.position.z) < 0.8;
      };

      // Walk down the 22m descending canal tunnel into the Crystal Grotto
      expect(stepTo(53.0, -27.5, 450)).toBe(true);
      expect(player.position.y).toBeCloseTo(-7.2, 1);

      // Explore inside the Crystal Grotto
      expect(stepTo(53.0, -33.0, 200)).toBe(true);
      expect(player.position.y).toBeCloseTo(-7.2, 1);

      // After descending, the relaxed follow camera clears both the
      // maintenance bridge and the vaulted ceiling from inside the grotto.
      expect(player.camera.position.y).toBeLessThan(-3);
      expect(player.camera.position.distanceTo(player.position)).toBeLessThan(5.5);
      expect(player.camera.position.distanceTo(player.position)).toBeGreaterThan(3);

      // Verify vaulted cavern roof overhead
      const roofHit = physics.world.castRay(
        new RAPIER.Ray({ x: 53.0, y: -5.5, z: -33.0 }, { x: 0, y: 1, z: 0 }),
        8.0,
        true
      );
      expect(roofHit).not.toBeNull();
      expect(roofHit!.timeOfImpact).toBeGreaterThan(3.5);

      // Walk back up the sloped tunnel to the surface yard (y = 0)
      expect(stepTo(53.0, -25.0, 200)).toBe(true);
      expect(stepTo(53.0, -2.0, 500)).toBe(true);
      expect(player.position.y).toBeCloseTo(0, 1);

      // Verify all underground grotto anchors sit on real floor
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
