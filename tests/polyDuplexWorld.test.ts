import { expect, it, vi } from 'vitest';
import { PerspectiveCamera, Raycaster, Scene, Vector3 } from 'three';
import { SoundSynth } from '../src/core/SoundSynth';
import { EnergyCircuit } from '../src/arts/EnergyCircuit';
import type { InputSnapshot } from '../src/core/InputManager';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { PlayerController } from '../src/player/PlayerController';
import { stairPath } from '../src/recovery/sim/studioStairs';
import { newHomestead } from '../src/recovery/sim/homestead';
import { samplePlan } from '../src/recovery/view/StudioPlans';
import {
  arrange,
  fitPlanStairs,
  validDesign,
  validLayout,
  preset,
  type StudioDesign,
  type StudioHouse,
} from '../src/recovery/sim/studio';
import { StairWalk, localFeet, homeLevel, stairAction } from '../src/recovery/world/HomePassage';
import { HomesteadScene } from '../src/recovery/world/HomesteadScene';
import { buildInterior } from '../src/recovery/world/StudioInterior';
import { buildWalkableExterior } from '../src/recovery/world/StudioExterior';

const idle = { moveX: 0, moveZ: 0, mouseDX: 0, mouseDY: 0, selectSlot: null } as InputSnapshot;
function duplex(mirror: boolean): StudioDesign {
  const outline = [
    [1.25, 2.5],
    [-1.25, 2.5],
    [-2, 2.5],
    [-2, 1.5],
    [-3, 1.5],
    [-3, -2.5],
    [3, -2.5],
    [3, 2.5],
  ].map(([x, z]) => ({ x: mirror ? -x : x, z }));
  if (mirror)
    outline.splice(0, outline.length, ...outline.slice(0, 2).reverse(), ...outline.slice(2).reverse());
  return {
    ...preset(),
    roof: 'flat',
    floors: 2,
    outline,
    stairMirror: mirror,
    stairForward: 0.5,
    stairInset: 0.5,
  };
}

it.each([false, true])(
  'matches the floor cut, return, roof and upper glazing to a mirrored duplex (%s)',
  (mirror) => {
    const d = duplex(mirror);
    const shell = buildWalkableExterior(d);
    const upper = buildInterior(d, 1, true);
    const slab = upper.getObjectByName('floor')!;
    for (const root of [shell, upper]) root.updateMatrixWorld(true);
    const down = (x: number, z: number) => new Raycaster(new Vector3(x, 8, z), new Vector3(0, -1, 0));
    const [, bend, landing] = stairPath(d);
    expect(down(bend.x, bend.z).intersectObject(slab)).toHaveLength(0);
    expect(down(landing.x, landing.z).intersectObject(slab)[0].point.y).toBeCloseTo(0, 2);
    expect(down(0, 0).intersectObject(shell)[0].point.y).toBeCloseTo(6, 2);
    for (const part of [slab, shell])
      expect(down((mirror ? 1 : -1) * 2.5, 2).intersectObject(part)).toHaveLength(0);
    const front = new Raycaster(new Vector3(0, 1.44, 3), new Vector3(0, 0, -1), 0, 1);
    expect(front.intersectObject(upper).length).toBeGreaterThan(0);
    expect(upper.getObjectByName('stair-descent')).toBeDefined();
  },
);

it.each(
  [0, 1, 2, 3].flatMap((turn) => [
    { turn, bay: false },
    { turn, bay: true },
  ]),
)(
  'walks both ways in a furnished polygon and keeps its cutout clear, turn $turn, auto-fit bay $bay',
  async ({ turn, bay }) => {
    const physics = new PhysicsWorld(new Scene(), {
      onFloatingNumber: vi.fn(),
      onReactionLog: vi.fn(),
      onSound: vi.fn(),
      onImpact: vi.fn(),
      onSpRefill: vi.fn(),
    });
    await physics.init();
    try {
      physics.addStaticBox(new Vector3(14, -0.5, 28), new Vector3(20, 0.5, 20), null, '地面');
      const scene = new HomesteadScene(physics);
      const h = newHomestead(),
        design = bay ? fitPlanStairs({ ...samplePlan(preset(), 'bay'), floors: 2 })! : duplex(!!(turn % 2));
      expect(validDesign(design)).toBe(true);
      const house: StudioHouse = {
        id: 1,
        design,
        at: { x: 14, y: 0, z: 28, turn },
        items: [...arrange(design), ...arrange(design, 1)],
      };
      expect(validLayout(design, house.items)).toBe(true);
      h.studios = [house];
      scene.sync(h);
      const sound = new SoundSynth();
      sound.enabled = false;
      const hero = new PlayerController(
        physics.scene,
        new PerspectiveCamera(),
        physics,
        new EnergyCircuit(),
        sound,
      );
      const world = (x: number, y: number, z: number) =>
        new Vector3(x, y, z).applyAxisAngle(new Vector3(0, 1, 0), (turn * Math.PI) / 2).add(house.at);
      const [start] = stairPath(design);
      hero.position.copy(world(start.x, 0.11, start.z));
      hero.yaw = 1.32;
      hero.camera.position.copy(hero.position).add(new Vector3(0, 4, 5));
      const dt = 1 / 30;
      const step = (input: InputSnapshot) => {
        hero.update(dt, input, false);
        physics.step(dt, hero.damage);
        scene.homeFrame(hero, dt);
      };
      for (const down of [false, true]) {
        expect(stairAction(house, hero.position)).toBe(down ? 'down' : 'up');
        const walk = new StairWalk(house, down);
        for (let i = 0; i < 300; i++) {
          const input = walk.steer(hero, idle, dt);
          if (!input) break;
          step(input);
        }
        for (let i = 0; i < 24; i++) step(idle);
        expect(localFeet(house, hero.position).y).toBeCloseTo(down ? 0.11 : 3, 2);
        expect(hero.locomotion).toBe('grounded');
        expect(homeLevel(house, hero.position)).toBe(down ? 0 : 1);
        expect(physics.scene.getObjectByName('实景室内 1 · 二层')?.visible).toBe(!down);
      }
      hero.position.copy(bay ? world(-2.97, 7, -2.47) : world(design.stairMirror ? 2.5 : -2.5, 7, 2));
      hero.velocity.set(0, 0, 0);
      for (let i = 0; i < 70; i++) step(idle);
      expect(localFeet(house, hero.position).y).toBeCloseTo(0, 2);
    } finally {
      physics.world.free();
    }
  },
);
