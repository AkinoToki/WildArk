import RAPIER from '@dimforge/rapier3d-compat';
import { expect, it, vi } from 'vitest';
import { Mesh, PerspectiveCamera, Raycaster, Scene, Vector3 } from 'three';
import type { InputSnapshot } from '../src/core/InputManager';
import { SoundSynth } from '../src/core/SoundSynth';
import { EnergyCircuit } from '../src/arts/EnergyCircuit';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { PlayerController } from '../src/player/PlayerController';
import { preset, validLayout, type StudioHouse } from '../src/recovery/sim/studio';
import { newHomestead } from '../src/recovery/sim/homestead';
import { deckBox } from '../src/recovery/sim/upperPlan';
import { roofGarden, twinPlan } from '../src/recovery/view/StudioPlans';
import { polygonExterior, polygonInterior } from '../src/recovery/world/PlanModel';
import { HomesteadScene } from '../src/recovery/world/HomesteadScene';
import { localFeet } from '../src/recovery/world/HomePassage';

const down = (x: number, z: number, y = 8) => new Raycaster(new Vector3(x, y, z), new Vector3(0, -1, 0));

it('follows upper recesses and overhangs without stretching the ground footprint', () => {
  const d = roofGarden(preset(), 'balcony');
  d.upperOutline.splice(2, 1, { x: -2, z: 2.5 }, { x: -3, z: 1 });
  d.outline.splice(-1, 1, { x: 3, z: 1.5 }, { x: 2, z: 2.5 });
  const shell = polygonExterior(d, true), loft = polygonInterior(d, true, 1);
  shell.updateMatrixWorld(true);
  loft.updateMatrixWorld(true);
  expect(down(-2.78, 2.23).intersectObject(shell)[0].point.y).toBeCloseTo(3, 2);
  expect(down(-2.78, 2.23).intersectObject(loft)).toHaveLength(0);
  expect(down(2.8, 2.21).intersectObject(shell)[0].point.y).toBeCloseTo(6, 2);
  expect(down(2.8, 2.21, 2).intersectObject(shell)).toHaveLength(0);
  expect(down(2.8, 2.21).intersectObject(loft)[0].point.y).toBeCloseTo(0, 2);
});

it.each(['balcony', 'terrace', 'sky', 'atrium'] as const)(
  'matches the %s opening and trim in cutaway and construction views', (kind) => {
    const d = roofGarden(preset(), kind);
    const deck = deckBox(d);
    for (const scene of [polygonExterior(d, true), polygonInterior(d, true, 1), polygonInterior(d, false, 1)]) {
      const y = scene.name === 'studio-polygon' ? 3 : 0;
      scene.updateMatrixWorld(true);
      const glass = scene.getObjectByName('gallery glass') as Mesh;
      expect(glass.geometry.getAttribute('color').itemSize).toBe(4);
      if (deck) {
        const from = d.upperOutline[0].z + 1;
        const gate = (x: number) => new Raycaster(
          new Vector3(x, y + 1.25, from), new Vector3(0, 0, -1), 0, 1.5,
        ).intersectObject(scene);
        expect(gate(.73)).toHaveLength(0);
        expect(gate(.79).length).toBeGreaterThan(0);
        expect(down(0, deck.z + .031, y + 2).intersectObject(scene)[0].point.y).toBeCloseTo(y, 2);
      }
      if (d.atrium) {
        const { x, z } = d.atrium;
        const hits = down(x, z, y + 2).intersectObject(scene);
        expect(hits.filter((h) => h.point.y > y - 1)).toHaveLength(0);
        if (y) expect(hits[0].point.y).toBeCloseTo(.11, 2);
      }
    }
  },
);

it.each([0, 1, 2, 3])(
  'walks through the upper doorway, meets deck furniture, returns and stops at the void, turn %i',
  async (turn) => {
    const physics = new PhysicsWorld(new Scene(), {
      onFloatingNumber: vi.fn(), onReactionLog: vi.fn(), onSound: vi.fn(), onImpact: vi.fn(), onSpRefill: vi.fn(),
    });
    await physics.init();
    try {
      const d = roofGarden(preset(), 'sky');
      const house: StudioHouse = {
        design: d, id: 1, at: { x: 14, z: 28, y: 0, turn },
        items: [
          { kind: 'chair', turn: 1, level: 1, x: 1.75, z: 3.25 },
          { kind: 'sofa', turn: 0, level: 0, x: d.atrium!.x, z: d.atrium!.z },
        ],
      };
      expect(validLayout(d, house.items)).toBe(true);
      const state = newHomestead(), scene = new HomesteadScene(physics);
      state.studios = [house];
      scene.sync(state);
      const sound = new SoundSynth();
      sound.enabled = false;
      const hero = new PlayerController(physics.scene, new PerspectiveCamera(), physics, new EnergyCircuit(), sound);
      const toWorld = (x: number, y: number, z: number) => new Vector3(x, y, z)
        .applyAxisAngle(new Vector3(0, 1, 0), turn * Math.PI / 2).add(house.at);
      physics.world.updateSceneQueries();
      // Cast from just above the loft through the cut, down to the sofa.
      const ray = new RAPIER.Ray(toWorld(d.atrium!.x, 4, d.atrium!.z), { x: 0, y: -1, z: 0 });
      expect(physics.world.castRay(ray, 4, true)?.timeOfImpact).toBeCloseTo(4 - .11 - .91, 2);
      hero.position.copy(toWorld(0, 3, .48));
      hero.yaw = turn * Math.PI / 2;
      const feet = () => localFeet(house, hero.position);
      const go = (moveX: number, moveZ: number, stop: () => boolean = () => false) => {
        const input = { moveX, moveZ, mouseDX: 0, mouseDY: 0, selectSlot: null, walkSpeed: 2.4 } as InputSnapshot;
        for (let i = 0; i < 72 && !stop(); i++) {
          hero.update(1 / 30, input, false);
          physics.step(1 / 30, hero.damage);
          expect(feet().y).toBeCloseTo(3, 2);
        }
      };
      go(0, 1);
      expect(feet().z).toBeCloseTo(4.04, 1);
      go(0, -1, () => feet().z <= 3.3);
      go(1, 0);
      expect(feet().x).toBeCloseTo(.97, 1);
      go(-1, 0, () => feet().x <= .05);
      go(0, -1, () => feet().z <= .55);
      expect(feet().z).toBeCloseTo(.51, 1);
      go(-1, 0);
      expect(feet().x).toBeCloseTo(-.30, 1);
    } finally {
      physics.world.free();
    }
  },
);

it('applies the gallery print upstairs without obscuring the open threshold or repainting downstairs', () => {
  const d = roofGarden(preset(), 'sky');
  const decorated = { ...d, decor: { upper: { art: 2 as const, curtain: 3 as const } } };
  const panels = (design: typeof d, level: number) => {
    const room = polygonInterior(design, true, level);
    const wallCounts = room.children.filter((w) => w.userData.wall !== undefined)
      .map((w) => (w.getObjectByName('panelling') as Mesh).geometry.attributes.position.count);
    return wallCounts;
  };
  expect(panels(d, 0)).toEqual(panels(decorated, 0));
  const plain = panels(d, 1), styled = panels(decorated, 1);
  expect(plain[0]).toBe(styled[0]);
  expect(plain).not.toEqual(styled);
  expect(panels({ ...d, decor: { upper: { curtain: 3 } } }, 1)).not.toEqual(styled);
});

it('walks through the side portal and collides with the side railing and second atrium', async () => {
    const physics = new PhysicsWorld(new Scene(), {
      onFloatingNumber: vi.fn(), onReactionLog: vi.fn(), onSound: vi.fn(), onImpact: vi.fn(), onSpRefill: vi.fn(),
    });
    await physics.init();
    try {

      const d = twinPlan(preset());
      const turn=1;
      const house: StudioHouse = {
        design: d, id: 1, at: { x: 14, z: 28, y: 0, turn }, items: [],
      };
      expect(validLayout(d, house.items)).toBe(true);
      const state = newHomestead(), scene = new HomesteadScene(physics);
      state.studios = [house];
      scene.sync(state);
      const sound = new SoundSynth();
      sound.enabled = false;
      const hero = new PlayerController(physics.scene, new PerspectiveCamera(), physics, new EnergyCircuit(), sound);
      const toWorld = (x: number, y: number, z: number) => new Vector3(x, y, z)
        .applyAxisAngle(new Vector3(0, 1, 0), turn * Math.PI / 2).add(house.at);
      physics.world.updateSceneQueries();

      const second=d.extraVoids![0];
      const ray=new RAPIER.Ray(toWorld(second.x,4,second.z), { x:0, y:-1, z:0 });
      expect(physics.world.castRay(ray,4,true)?.timeOfImpact).toBeCloseTo(3.89,2);
      hero.position.copy(toWorld(-4,3,0));
      hero.yaw = turn * Math.PI / 2;
      const feet = () => localFeet(house, hero.position);
      const go = (moveX: number, moveZ: number, stop: () => boolean = () => false) => {
        const input = { moveX, moveZ, mouseDX: 0, mouseDY: 0, selectSlot: null, walkSpeed: 2.4 } as InputSnapshot;
        for (let i = 0; i < 72 && !stop(); i++) {
          hero.update(1 / 30, input, false);
          physics.step(1 / 30, hero.damage);
          expect(feet().y).toBeCloseTo(3, 2);
        }
      };

      go(-1,0);
      expect(feet().x).toBeCloseTo(-6.04,1);
      go(1,0);
      expect(feet().x).toBeCloseTo(-3.2,1);
      hero.position.copy(toWorld(0,3,0));
      go(1,0);
      expect(feet().x).toBeCloseTo(.30,1);
    } finally {
      physics.world.free();
    }
},15000);
