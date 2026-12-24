import { describe, it, expect, vi } from 'vitest';
import { Vector3, Scene, PerspectiveCamera } from 'three';
import { SoundSynth } from '../src/core/SoundSynth';
import { EnergyCircuit } from '../src/arts/EnergyCircuit';
import type { InputSnapshot } from '../src/core/InputManager';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { PlayerController } from '../src/player/PlayerController';
import { studioStairs, stairPath } from '../src/recovery/sim/studioStairs';
import { newHomestead } from '../src/recovery/sim/homestead';
import { arrange, preset, type StudioHouse } from '../src/recovery/sim/studio';
import {
  StairWalk,
  inHome,
  localFeet,
  coversVisitor,
  homeLevel,
  stairAction,
} from '../src/recovery/world/HomePassage';
import { HomesteadScene } from '../src/recovery/world/HomesteadScene';

const idle = { moveX: 0, moveZ: 0, mouseDX: 0, mouseDY: 0, selectSlot: null } as InputSnapshot;
const vec = (x: number, y: number, z: number) => new Vector3(x, y, z);
async function sample(turn: number, width = 6, depth = 5,
  placement: Pick<StudioHouse['design'], 'stairMirror' | 'stairInset' | 'stairForward'> = {}) {
  const p = new PhysicsWorld(new Scene(), {
    onFloatingNumber: vi.fn(),
    onReactionLog: vi.fn(),
    onSound: vi.fn(),
    onImpact: vi.fn(),
    onSpRefill: vi.fn(),
  });
  await p.init();
  p.addStaticBox(vec(14, -0.5, 28), vec(20, 0.5, 20), null, '地面');
  const scene = new HomesteadScene(p),
    h = newHomestead();
  const sound = new SoundSynth();
  sound.enabled = false;
  const hero = new PlayerController(p.scene, new PerspectiveCamera(), p, new EnergyCircuit(), sound);
  const design = { ...preset(), floors: 2 as const, width, depth, ...placement };
  const house: StudioHouse = {
    id: 1,
    design,
    items: [...arrange(design), ...arrange(design, 1)],
    at: { x: 14, y: 0, z: 28, turn },
  };
  h.studios = [house];
  scene.sync(h);
  const world = (x: number, y: number, z: number) =>
    vec(x, y, z)
      .applyAxisAngle(vec(0, 1, 0), (turn * Math.PI) / 2)
      .add(house.at);
  const plan = studioStairs(design);
  const [base] = stairPath(design);
  hero.position.copy(world(base.x, 0.11, base.z));
  hero.yaw = 1.32;
  hero.camera.position.copy(hero.position).add(vec(0, 4, 5));
  const frame = (input: InputSnapshot, dt: number, walking = false) => {
    hero.update(dt, input, false);
    p.step(dt, hero.damage);
    return scene.homeFrame(hero, dt, walking ? 1 : undefined);
  };
  return { hero, house, p, frame, scene, h, plan, world };
}

describe('Two-storey Rapier walkthrough', () => {
  it.each([
    [0, 6, 5],
    [1, 4, 4],
    [2, 10, 8],
    [3, 4, 8],
    [0, 10, 4],
    [1, 6, 5],
    [2, 6, 5],
    [3, 6, 5],
    // Mirrored minimum, offset one flight at a time, then move the whole corner.
    [0, 4, 4, 1, 0, 0],
    [1, 6, 5, 1, 0.75, 0],
    [2, 6, 5, 1, 0, 0.75],
    [3, 6, 5, 1, 0.75, 0.75],
    [1, 10, 8, 0, 2.75, 3.75],
    [2, 10, 8, 1, 2.75, 3.75],
  ])('turn %i %ix%i traverses both flights, then descends (#%#)',
    async (turn, width, depth, mirror = 0, stairInset = 0, stairForward = 0) => {
    const { hero, house, p, frame, scene } = await sample(turn, width, depth, {
      stairMirror: !!mirror, stairInset, stairForward,
    });
    try {
      const dt = turn % 2 ? 0.05 : 1 / 60;
      for (const down of [false, true]) {
        expect(stairAction(house, hero.position)).toBe(down ? 'down' : 'up');
        const walk = new StairWalk(house, down);
        let steps = 0;
        for (let i = 0; i < 10 / dt; i++) {
          const before = hero.position.clone(),
            input = walk.steer(hero, idle, dt);
          const view = frame(input ?? idle, dt);
          if (!input) break;
          steps++;
          expect(view).toBeDefined();
          expect(inHome(house, hero.position)).toBe(true);
          expect(Math.abs(hero.position.y - before.y)).toBeLessThan(0.2);
          expect((hero.position.y - before.y) * (down ? -1 : 1)).toBeGreaterThan(-0.004);
        }
        const feet = localFeet(house, hero.position);
        expect(feet.y, JSON.stringify({ feet, steps, state: hero.locomotion })).toBeCloseTo(
          down ? 0.11 : 3,
          2,
        );
        expect(homeLevel(house, hero.position)).toBe(down ? 0 : 1);
        expect(hero.locomotion).toBe('grounded');
        for (let i = 0; i < 30; i++) frame(idle, dt);
        expect(p.scene.getObjectByName('实景室内 1 · 二层')?.visible).toBe(!down);
      }
      scene.sync(newHomestead());
      expect(p.scene.getObjectByName('实景室内 1 · 二层')).toBeUndefined();
    } finally {
      p.world.free();
    }
  });
});

describe('Stair and furnishing collision', () => {
  it.each([
    [4, 4],
    [6, 5],
    [10, 8],
  ])('holds the inner rail, allows unassisted ascent and descent at %ix%i', async (w, d) => {
    const { hero, frame, plan, p, house, scene, h } = await sample(0, w, d);
    try {
      house.items = [];
      scene.sync(h);
      hero.yaw = 0;
      const go = (moveX: number, moveZ: number, stop: () => boolean) => {
        for (let i = 0; i < 180 && !stop(); i++) {
          frame({ ...idle, moveX, moveZ, walkSpeed: 3.25 }, 1 / 30);
        }
        for (let i = 0; i < 12; i++) frame(idle, 1 / 30);
      };
      const feet = () => localFeet(house, hero.position);
      expect(new StairWalk(house, false).steer(hero, { ...idle, moveX: 1 }, 0.03)).toBeUndefined();
      go(0, -1, () => feet().z <= plan.cz + 0.12);
      expect(feet().y).toBeCloseTo(0.11 + plan.mid, 2);
      go(-1, 0, () => feet().x <= -plan.a + 0.98);
      expect(feet().y).toBeCloseTo(3, 2);
      go(0, 1, () => feet().z >= 0);
      expect(feet().y).toBeCloseTo(3, 2);
      go(1, 0, () => feet().x >= 0);
      go(0, -1, () => false);
      expect(feet().y).toBeCloseTo(3, 2);
      expect(feet().z).toBeCloseTo(plan.innerZ + 0.43, 1);
      go(-1, 0, () => feet().x <= -plan.a + 0.98);
      go(0, -1, () => feet().z <= plan.cz + 0.12);
      go(1, 0, () => feet().x >= plan.cx - 0.12);
      expect(feet().y).toBeCloseTo(0.11 + plan.mid, 2);
      go(0, 1, () => feet().z >= plan.startZ + 0.3);
      expect(feet().y).toBeCloseTo(0.11, 2);
    } finally {
      p.world.free();
    }
  });
  it('uses the rotated footprint on its own floor, updates the collision immediately and lets the player cross rugs', async () => {
    const { p, frame, world, hero, house, h, scene } = await sample(1);
    try {
      const desk = { kind: 'desk' as const, x: 0, z: 0, turn: 1, level: 1 };
      const mat = { ...desk, turn: 0, kind: 'rug' as const };
      house.items = [desk, mat];
      scene.sync(h);
      expect(coversVisitor(house, [desk], world(0, 0.11, 0))).toBe(false);
      expect(coversVisitor(house, [desk], world(0, 3, 0))).toBe(true);
      expect(coversVisitor(house, [mat], world(0, 3, 0))).toBe(false);
      hero.position.copy(world(-1.75, 3, 0));
      hero.yaw = Math.PI / 2;
      const across = () => {
        for (let i = 0; i < 25; i++) frame({ ...idle, moveX: 1, walkSpeed: 3 }, 0.03);
      };
      across();
      expect(localFeet(house, hero.position).x).toBeCloseTo(-0.77, 1);
      house.items = [{ ...desk, level: 0 }, mat];
      scene.sync(h);
      across();
      expect(localFeet(house, hero.position).x).toBeGreaterThan(0.8);
      expect(hero.position.y).toBeCloseTo(3, 2);
      hero.velocity.set(0, 0, 0);
      hero.position.copy(world(-1.75, 0.11, 0));
      across();
      expect(localFeet(house, hero.position).x).toBeCloseTo(-0.77, 1);
    } finally {
      p.world.free();
    }
  });
});

it('follows the existing external staircase to an L-shaped upper room and keeps its supporting tiles', async () => {
  const { hero, scene, p, frame, h } = await sample(0);
  try {
    h.studios = [];
    h.tiles = [
      [14, 28],
      [17.5, 28],
      [14, 31.5],
    ].map(([x, z], i) => ({
      id: i + 1,
      at: { x, z, turn: 0, y: 0 },
      roof: 'terrace',
      ridge: 0,
      sides:
        i === 0
          ? [null, null, 'wall', 'wall']
          : i === 1
            ? ['wall', 'wall', 'window', null]
            : ['door', 'window', null, 'wall'],
      stairs: i === 1 ? 0 : undefined,
      upper: {
        roof: 'roof',
        ridge: 0,
        sides:
          i === 0
            ? [null, null, 'wall', 'wall']
            : i === 1
              ? ['door', 'wall', 'window', null]
              : ['wall', 'window', null, 'wall'],
      },
    }));
    scene.sync(h);
    const [lower, upper] = scene.liveElbows;
    expect(upper.id).toBe(1101);
    const tile = p.scene.getObjectByName('自建屋 2')!;
    hero.position.set(17.5, 0, 35.4);
    hero.yaw = 0;
    for (const sign of [-1, 1]) {
      for (let i = 0; i < 88; i++) frame({ ...idle, moveZ: sign, walkSpeed: 3.25 }, 1 / 45);
      for (let i = 0; i < 30; i++) frame(idle, 1 / 45);
      expect(inHome(lower, hero.position)).toBe(false);
      expect(inHome(upper, hero.position)).toBe(sign < 0);
      expect(hero.position.y).toBeCloseTo(sign < 0 ? 2.8 : 0, 1);
      expect(tile.visible).toBe(true);
      expect(tile.children.find((n) => n.userData.part === 'stairs')?.visible).toBe(true);
      expect(tile.children.find((n) => n.userData.level === 1)?.visible).toBe(sign > 0);
    }
  } finally {
    p.world.free();
  }
});
