import { Group, InstancedMesh, Matrix4, Scene, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { plantVerge } from '../src/east/TerraceMeadow';
import { isGrass, meadowHeight } from '../src/physics/MeadowReactions';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { ServiceYard } from '../src/recovery/world/ServiceYard';

describe('Recovery yard and mine approach', () => {
  it('keeps the factory foundation level and the shaft, service court and farm clear of wild grass', () => {
    const water = { minX: -40, maxX: -12, minZ: -18, maxZ: 14, surfaceY: .15 };
    for (let x = 38; x <= 50; x++) {
      for (let z = -12; z <= 0; z++) {
        expect(meadowHeight(x, z)).toBe(0);
        expect(isGrass(x, z, water)).toBe(false);
      }
    }
    expect(meadowHeight(44, -18)).toBeGreaterThan(0);
    const roadside = new Group(), matrix = new Matrix4();
    plantVerge(roadside);
    for (const name of ['旧城 · 风草', '旧城 · 风花']) {
      const plants = roadside.getObjectByName(name) as InstancedMesh;
      expect(plants.count).toBeGreaterThan(0);
      const stray = [];
      for (let i = 0; i < plants.count; i++) {
        plants.getMatrixAt(i, matrix);
        const x = matrix.elements[12], z = matrix.elements[14];
        if ((x < 56 && z > -16 && z < 13.8) || (x < 61 && z >= 13.8 && z < 20.5)) stray.push([x, z]);
      }
      expect(stray).toEqual([]);
    }
  });

  it('releases only service yard colliders on remount or teardown', async () => {
    const noop = () => {};
    const physics = new PhysicsWorld(new Scene(), {
      onReactionLog: noop, onSound: noop, onSpRefill: noop, onFloatingNumber: noop,
    });
    await physics.init();
    try {
      const existing = physics.addStaticBox(new Vector3(), new Vector3(1, 1, 1), new Group(), '地基');
      const yard = new ServiceYard(physics);
      yard.mount();
      const count = physics.world.colliders.len();
      expect(count).toBeGreaterThan(1);
      yard.mount();
      expect(physics.world.colliders.len()).toBe(count);
      expect(physics.bodies).toHaveLength(count);
      yard.dispose();
      expect(physics.world.colliders.len()).toBe(1);
      expect(physics.bodies[0]).toBe(existing);
    } finally {
      physics.world.free();
    }
  });
});
