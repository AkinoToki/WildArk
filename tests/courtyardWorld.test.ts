import { describe, expect, it, vi } from 'vitest';
import * as T from 'three';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { courtyard, onPlot } from '../src/recovery/sim/courtyard';
import { newHomestead } from '../src/recovery/sim/homestead';
import { studioDoor } from '../src/recovery/sim/studio';
import {
  buildCourtyard,
  courtyardModel,
  findCourtyard,
  probeCourtyard,
} from '../src/recovery/world/Courtyard';
import { HomesteadScene } from '../src/recovery/world/HomesteadScene';
import { RecoveryController } from '../src/recovery/world/RecoveryController';
import { SandboxArena } from '../src/sandbox/SandboxArena';
import { createProceduralMaterials } from '../src/visuals/ProceduralMaterials';

const noop = () => {};
async function world() {
  const physics = new PhysicsWorld(new T.Scene(), {
    onReactionLog: noop,
    onSound: noop,
    onFloatingNumber: noop,
    onSpRefill: noop,
  });
  await physics.init();
  return { physics, scene: new HomesteadScene(physics) };
}

describe('Courtyard survey and scene', () => {
  it('fits the compact courts at the 07 spawn and the full compound to its west', async () => {
    const { physics, scene } = await world();
    const gradient = () => ({ addColorStop: noop });
    const ctx = new Proxy(
      {
        createLinearGradient: gradient,
        createRadialGradient: gradient,
        getImageData: () => ({ data: new Uint8Array(0) }),
      },
      { get: (obj, key) => Reflect.get(obj, key) ?? noop },
    );
    vi.stubGlobal('Path2D', class {});
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => ctx }) });
    try {
      new SandboxArena(physics.scene, physics, createProceduralMaterials()).rebuild();
      const ctrl = new RecoveryController(physics, {}, null);
      ctrl.mount(false);
      const feet = new T.Vector3(53.48, 0, 1.32);
      // The larger five-piece design fits on the field west of the yard.
      const full = courtyard('compound');
      const rich = newHomestead();
      Object.assign(rich.cargo, { wood: 19, metal: 4 });
      scene.sync(rich);
      physics.world.updateSceneQueries();
      const west = { x: 40, z: 8, y: scene.ground(40, 8, 0)! };
      const plot = findCourtyard(scene, rich, west, full);
      expect(plot.reason).toBe('');
      expect(buildCourtyard(scene, rich, west, full, plot.at)).toBe('');
      scene.sync(rich);
      physics.world.updateSceneQueries();
      for (const home of rich.studios!.slice(0, 2)) {
        expect(scene.canArrive({ ...studioDoor(home), turn: home.at.turn })).toBe(true);
      }
      for (const kind of ['garden', 'veranda'] as const) {
        for (const seed of [2418, 2419]) {
          const plan = courtyard(kind, seed);
          const h = newHomestead();
          scene.sync(h);
          physics.world.updateSceneQueries();
          const { at, reason } = findCourtyard(scene, h, feet, plan);
          expect(reason, kind + ' ' + seed).toBe('');
          expect(buildCourtyard(scene, h, feet, plan, at)).toBe('');
          expect(h.studios).toHaveLength(3);
          scene.sync(h);
          physics.world.updateSceneQueries();
          const home = h.studios![0];
          expect(scene.canArrive({ ...studioDoor(home), turn: at.turn })).toBe(true);
          for (let z = 0.75; z <= 4.75; z += 0.25) expect(scene.canArrive(onPlot(at, 0, z))).toBe(true);
        }
      }
    } finally {
      physics.world.free();
      vi.unstubAllGlobals();
    }
  }, 18000);

  it('surveys all five parts and both door paths, then rechecks for a crate before settlement', async () => {
    const { physics, scene } = await world();
    const centre = { x: 26, z: 32, turn: 1, y: 0 },
      feet = onPlot(centre, 0, 6.25);
    const plan = courtyard('compound'),
      h = newHomestead();
    h.cargo.wood = 30;
    h.cargo.metal = 5;
    const before = structuredClone(h);
    try {
      physics.addStaticBox(new T.Vector3(26, -0.5, 32), new T.Vector3(12, 0.5, 12), null, '地面');
      scene.sync(h);
      physics.world.updateSceneQueries();
      const survey = probeCourtyard(scene, h, feet, plan, 26.02, 32.07, centre.turn);
      expect(survey.locations, survey.reason).toHaveLength(5);
      const crate = physics.addDynamicBox(
        new T.Vector3(29, 0.5, 32),
        new T.Vector3(0.35, 0.5, 0.35),
        new T.Group(),
        '箱子',
        ['MovableBody'],
        1,
        1,
      );
      physics.world.updateSceneQueries();
      expect(buildCourtyard(scene, h, feet, plan, centre)).toContain('通道');
      expect(h).toEqual(before);
      const last = plan.parts.at(-1)!.at;
      const hit = onPlot(centre, last.x, last.z);
      crate.body.setTranslation({ ...hit, y: 0.5 }, true);
      physics.world.propagateModifiedBodyPositionsToColliders();
      physics.world.updateSceneQueries();
      expect(buildCourtyard(scene, h, feet, plan, centre)).toContain('围栏');
      expect(h).toEqual(before);
    } finally {
      physics.world.free();
    }
  });

  it('refuses a break in the central walkway even when all footings have ground', async () => {
    const { physics, scene } = await world();
    const centre = { x: 26, z: 32, turn: 0, y: 0 },
      feet = onPlot(centre, 0, 6.25);
    const plan = courtyard('compound'),
      h = newHomestead();
    try {
      // Both wings and both fences stand on flat rock. Only the unbuilt middle is missing.
      const slab = (x: number, z: number, hx: number, hz: number) =>
        physics.addStaticBox(new T.Vector3(x, -0.5, z), new T.Vector3(hx, 0.5, hz), null, '地面');
      slab(26, 27, 10, 6);
      slab(20.5, 37, 4.5, 4);
      slab(31.5, 37, 4.5, 4);
      scene.sync(h);
      physics.world.updateSceneQueries();
      expect(buildCourtyard(scene, h, feet, plan, centre)).toContain('悬空');
      expect(h.studios).toBeUndefined();
    } finally {
      physics.world.free();
    }
  });

  it('previews the same geometry, orientation and offsets as the local design', () => {
    const plan = courtyard('compound', 1);
    const model = courtyardModel(plan);
    expect(model.children).toHaveLength(5);
    for (const [i, child] of model.children.entries()) {
      const { at } = plan.parts[i];
      expect(child.position.toArray()).toEqual([at.x, at.y, at.z]);
      expect(child.rotation.y).toBe((at.turn * Math.PI) / 2);
      expect(new T.Box3().setFromObject(child).isEmpty()).toBe(false);
    }
  });
});
