import { describe, expect, it } from 'vitest';
import * as T from 'three';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { Traversal } from '../src/player/Traversal';
import { PlayerController } from '../src/player/PlayerController';
import { EnergyCircuit } from '../src/arts/EnergyCircuit';
import { SoundSynth } from '../src/core/SoundSynth';
import type { InputSnapshot } from '../src/core/InputManager';
import { stairEnd, stairRise, stairStart } from '../src/recovery/sim/stairLayout';
import { editKit, type KitAction } from '../src/recovery/sim/architecture';
import { newHomestead } from '../src/recovery/sim/homestead';
import { HomesteadScene } from '../src/recovery/world/HomesteadScene';

const up = new T.Vector3(0, 1, 0);
const noop = () => {};
async function setup(turn: number, groundDepth = 12) {
  const physics = new PhysicsWorld(new T.Scene(), {
    onReactionLog: noop,
    onFloatingNumber: noop,
    onSound: noop,
    onSpRefill: noop,
  });
  await physics.init();
  const origin = new T.Vector3(14, 0, 28);
  const site = { x: origin.x, y: 0, z: origin.z, turn };
  const at = (x: number, y: number, z: number) =>
    new T.Vector3(x, y, z).applyAxisAngle(up, (turn * Math.PI) / 2).add(origin);
  physics.addStaticBox(at(0, -0.5, 0), new T.Vector3(12, 0.5, groundDepth), new T.Group(), '地面');
  const scene = new HomesteadScene(physics),
    h = newHomestead();
  scene.sync(h);
  const bodies = physics.world.colliders.len();
  const builder = at(0, 0, -4);
  function fit(kind: KitAction['kind'], facing: number, level: 0 | 1 = 0) {
    const op = { kind, at: { ...site, turn: facing }, level };
    expect(scene.kitObstruction(h, op, builder), kind).toBe('');
    expect(editKit(h, op, builder), kind).toBe('');
    scene.sync(h);
  }
  fit('base', 0);
  fit('door', (turn + 2) % 4);
  fit('wall', turn);
  fit('terrace', turn);
  const stair: KitAction = { kind: 'stairs', at: site };
  const finish = () => {
    fit('stairs', turn);
    fit('door', turn, 1);
    fit('wall', (turn + 2) % 4, 1);
    fit('roof', turn, 1);
  };
  return { physics, scene, h, site, origin, at, builder, bodies, stair, fit, finish };
}

describe('Second-storey stairs in the shared Rapier scene', () => {
  it.each([0, 1, 2, 3])('walks both ways and picks the right level on side %i', async (turn) => {
    const { physics, scene, h, origin, at, finish, bodies } = await setup(turn);
    try {
      finish();
      const traversal = new Traversal(physics);
      const player = at(0, 0, stairEnd + 0.68);
      const forward = at(0, 0, -1).sub(origin);
      for (const way of [1, -1]) {
        for (let i = 0; i < 105; i++) {
          const velocity = forward
            .clone()
            .multiplyScalar(way * 4.2)
            .setY(-0.4);
          expect(traversal.move(player, velocity, 1 / 60, false), 'lost footing at step ' + i).toBe(true);
          const z = player.distanceTo(new T.Vector3(origin.x, player.y, origin.z));
          const height = stairRise * T.MathUtils.clamp((stairEnd - z) / (stairEnd - stairStart), 0, 1);
          expect(player.y).toBeCloseTo(height, 3);
        }
        expect(
          player.distanceTo(way === 1 ? at(0, stairRise, 0.23) : at(0, 0, stairEnd + 0.68)),
        ).toBeLessThan(0.01);
      }
      const pick = (height: number) => new T.Raycaster(at(1.18, height, 0), forward);
      expect(scene.pickKit(pick(1.2))?.level).toBe(0);
      expect(scene.pickKit(pick(4.02))?.level).toBe(1);
      expect(scene.pickKit(pick(4.02), 0)).toBeUndefined();
      const down = new T.Raycaster(at(0, 5, 4), new T.Vector3(0, -1, 0));
      const hitPoint = new T.Vector3();
      expect(scene.pickKit(down, 0, hitPoint)).toMatchObject({
        kind: 'stairs',
        level: 0,
        remove: true,
        at: { turn },
      });
      expect(hitPoint.y).toBeGreaterThan(1.6);
      expect(hitPoint.y).toBeLessThan(1.95);
      expect(scene.canArrive({ x: origin.x, y: 0.16, z: origin.z, turn })).toBe(true);
      const count = physics.world.colliders.len();
      scene.sync(h);
      expect(physics.world.colliders.len()).toBe(count);
      scene.sync(newHomestead());
      expect(physics.world.colliders.len()).toBe(bodies);
    } finally {
      physics.world.free();
    }
  });

  it('walks through the upper doorway with normal player input and stops at the handrail', async () => {
    const { physics, at, finish } = await setup(0);
    try {
      finish();
      const sound = new SoundSynth();
      sound.enabled = false;
      const player = new PlayerController(
        physics.scene,
        new T.PerspectiveCamera(),
        physics,
        new EnergyCircuit(),
        sound,
      );
      const walk = (moveZ: number, stop: number) => {
        for (let i = 0; i < 220; i++) {
          player.update(
            1 / 60,
            { moveX: 0, moveZ, mouseDX: 0, mouseDY: 0, selectSlot: null } as InputSnapshot,
            false,
          );
          physics.step(1 / 60);
          if ((player.position.z - stop) * moveZ >= 0) return true;
        }
        return false;
      };
      player.yaw = 0;
      player.position.copy(at(0, 0, 7.68));
      expect(walk(-1, at(0, 0, 0.17).z)).toBe(true);
      expect(player.position.y).toBeCloseTo(2.8, 3);
      expect(walk(1, at(0, 0, 7.54).z)).toBe(true);
      expect(player.position.y).toBeCloseTo(0, 3);
      const traversal = new Traversal(physics);
      const start = at(0, 1.4, (stairEnd + stairStart) / 2),
        feet = start.clone();
      for (let i = 0; i < 20; i++) traversal.move(feet, new T.Vector3(5, 0, 0), 1 / 60, false);
      expect(feet.x - start.x).toBeLessThan(0.43);
      expect(feet.y).toBeCloseTo(1.4);
    } finally {
      physics.world.free();
    }
  });

  it('requires real lower support, unobstructed approach, overhead space and width', async () => {
    const gap = await setup(0, 6.65);
    try {
      expect(gap.scene.kitObstruction(gap.h, gap.stair, gap.builder)).toContain('悬空');
    } finally {
      gap.physics.world.free();
    }
    const { physics, h, scene, at, builder, stair, fit, site } = await setup(0);
    try {
      for (const [x, y, z] of [
        [0, 4.52, 2.11],
        [0.88, 2.22, 3.75],
        [0, 1.23, 7.43],
      ]) {
        const body = physics.addStaticBox(
          at(x, y, z),
          new T.Vector3(0.085, 0.1, 0.1),
          new T.Group(),
          '遮挡物',
        );
        physics.world.updateSceneQueries();
        expect(scene.kitObstruction(h, stair, builder)).toBeTruthy();
        physics.retireBody(body);
        physics.world.updateSceneQueries();
      }
      fit('stairs', 0);
      physics.addStaticBox(at(0, 4.5, 0), new T.Vector3(0.7, 0.14, 0.22), new T.Group(), '上方横梁');
      physics.world.updateSceneQueries();
      expect(scene.kitObstruction(h, { kind: 'door', at: site, level: 1 }, builder)).toContain('露台上方');
    } finally {
      physics.world.free();
    }
  });
});
