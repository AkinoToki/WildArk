import RAPIER from '@dimforge/rapier3d-compat';
import { Scene, Vector3 } from 'three';
import { it, expect, vi } from 'vitest';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { createProceduralMaterials } from '../src/visuals/ProceduralMaterials';
import { SandboxArena } from '../src/sandbox/SandboxArena';
import { EastLine } from '../src/east/EastLine';
import { HomesteadScene } from '../src/recovery/world/HomesteadScene';
import { newHomestead, stations, place, pack } from '../src/recovery/sim/homestead';

it('puts the counters on real terrain, gives the cabin a doorway, and retires every box on pack or world swap', async () => {
  const noop = () => {};
  const gradient = () => ({ addColorStop: noop });
  const ctx = new Proxy(
    {
      createLinearGradient: gradient,
      createRadialGradient: gradient,
      getImageData: () => ({ data: new Uint8Array(0) }),
    },
    { get: (obj, k) => Reflect.get(obj, k) ?? noop },
  );
  vi.stubGlobal('Path2D', class {});
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => ctx }) });
  const physics = new PhysicsWorld(new Scene(), {
    onReactionLog: noop,
    onSound: noop,
    onSpRefill: noop,
    onFloatingNumber: noop,
  });
  await physics.init();
  try {
    const mats = createProceduralMaterials();
    new SandboxArena(physics.scene, physics, mats).rebuild();
    new EastLine(physics, mats);
    physics.world.updateSceneQueries();
    const scene = new HomesteadScene(physics),
      h = newHomestead();
    for (const s of stations) {
      const ray = new RAPIER.Ray({ x: s.x, y: s.y + 2, z: s.z }, { x: 0, y: -1, z: 0 });
      const hit = physics.world.castRay(ray, 3, true, RAPIER.QueryFilterFlags.ONLY_FIXED);
      expect(hit?.timeOfImpact, s.name + ' floor').toBeCloseTo(2, 1);
      expect(scene.canArrive({ ...s, z: s.z + 1.6, turn: 0 }), s.name + ' path').toBe(true);
    }
    scene.sync(h);
    const before = physics.world.colliders.len();
    const feet = new Vector3(60, 0, 32);
    const site = scene.probe(h, feet, 'shelter', 60, 27, 0);
    expect(site.reason).toBe('');
    expect(place(h, 'shelter', site.at, feet)).toBe('');
    scene.sync(h);
    scene.sync(h);
    expect(scene.canArrive(site.at)).toBe(true);
    expect(physics.world.colliders.len()).toBe(before + 7);
    expect(physics.raycast(new Vector3(60, 1, 29.5), new Vector3(0, 0, -1), 6)?.distance).toBeCloseTo(
      3.72,
      1,
    );
    expect(pack(h, 1, feet)).toBe(true);
    scene.sync(h);
    expect(physics.world.colliders.len()).toBe(before);
    expect(place(h, 'shelter', site.at, feet)).toBe('');
    scene.sync(h);
    scene.sync(newHomestead());
    expect(physics.world.colliders.len()).toBe(before);
    physics.clearDynamicWorld();
    scene.sync(h);
    expect(physics.world.colliders.len()).toBe(10);
  } finally {
    physics.world.free();
    vi.unstubAllGlobals();
  }
}, 18000);
