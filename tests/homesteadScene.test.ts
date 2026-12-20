import RAPIER from '@dimforge/rapier3d-compat';
import { Scene, Vector3 } from 'three';
import { it, expect, vi } from 'vitest';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { createProceduralMaterials } from '../src/visuals/ProceduralMaterials';
import { SandboxArena } from '../src/sandbox/SandboxArena';
import { EastLine } from '../src/east/EastLine';
import { HomesteadScene } from '../src/recovery/world/HomesteadScene';
import { campPorts, editKit } from '../src/recovery/sim/architecture';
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
    const assembled = newHomestead();
    const floor = scene.probe(assembled, feet, 'base', 60, 27, 0);
    expect(floor.reason).toBe('');
    const room = [
      ['base', 0],
      ['door', 0],
      ['window', 1],
      ['wall', 2],
      ['wall', 3],
      ['roof', 0],
    ] as const;
    for (const [kind, turn] of room) {
      expect(editKit(assembled, { kind, at: { ...floor.at, turn } }, feet)).toBe('');
      scene.sync(assembled);
    }
    expect(scene.canArrive(campPorts(assembled)[0].at)).toBe(true);
    // A finished room must leave enough clearance to expand on its actual grid.
    const extension = scene.probe(assembled, feet, 'base', 63.8, 27.4, 0);
    expect(extension.reason).toBe('');
    expect(extension.at).toMatchObject({ x: 63.5, z: 27, y: 0 });
    expect(editKit(assembled, { kind: 'base', at: extension.at }, feet)).toBe('');
    scene.sync(assembled);
    // Trace from outside the door to the opposite wall, then into the window.
    expect(physics.raycast(new Vector3(60, 1, 29.5), new Vector3(0, 0, -1), 6)?.distance).toBeCloseTo(
      4.11,
      1,
    );
    expect(physics.raycast(new Vector3(60, 1, 27), new Vector3(1, 0, 0), 3)?.distance).toBeCloseTo(1.61, 1);
    scene.sync(h);
    expect(physics.world.colliders.len()).toBe(before);
    // A complete two-storey room on the same playable old-town apron. Test
    // the stock starter sequence while all of EastLine's real colliders exist.
    const house = newHomestead();
    const pad = scene.probe(house, feet, 'base', 66, 27, 0);
    expect(pad.reason).toBe('');
    for (const [kind, turn, level] of [
      ['base', 0, 0],
      ['door', 0, 0],
      ['wall', 2, 0],
      ['terrace', 0, 0],
      ['stairs', 2, 0],
      ['door', 2, 1],
      ['wall', 0, 1],
      ['roof', 0, 1],
    ] as const) {
      const op = { kind, at: { ...pad.at, turn }, level };
      expect(scene.kitObstruction(house, op, feet), kind).toBe('');
      expect(editKit(house, op, feet), kind).toBe('');
      scene.sync(house);
    }
    expect(scene.canArrive(campPorts(house)[0].at)).toBe(true);
    scene.sync(h);
    expect(physics.world.colliders.len()).toBe(before);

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
