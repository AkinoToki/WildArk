import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { buildMeadow, meadowHeight } from '../src/visuals/HighlandTerrain';
import { InteractiveWater } from '../src/visuals/InteractiveWater';
import type { ProceduralMaterialSet } from '../src/visuals/ProceduralMaterials';

async function field() {
  const physics = new PhysicsWorld(new THREE.Scene(), {
    onFloatingNumber: vi.fn(), onReactionLog: vi.fn(), onSound: vi.fn(), onSpRefill: vi.fn(),
  });
  await physics.init();
  buildMeadow(physics, { meadowGround: new THREE.MeshLambertMaterial() } as ProceduralMaterialSet);
  physics.world.updateSceneQueries();
  return physics;
}

describe('rendering / collision boundary', () => {
  it('preserves the level lab floors and samples the same triangles as Rapier on both halves of a cell', async () => {
    const physics = await field();
    try {
      const down = new THREE.Vector3(0, -1, 0);
      for (const [x, z] of [[0, 22], [0, -18], [-40, -18], [-12, 14], [24, -4], [31, -34], [-18, 24]]) {
        expect(meadowHeight(x, z)).toBe(0);
      }
      for (const [x, z] of [[44.1, 6.3], [45.6, 7.3], [-44.8, 9.3], [-17, -36], [0, 46], [1.4, -47.1], [0, 0]]) {
        const hit = physics.raycast(new THREE.Vector3(x, 2, z), down, 3);
        expect(hit?.point.y).toBeCloseTo(meadowHeight(x, z), 5);
        expect(hit?.body).toBe(physics.bodies[0]);
      }
    } finally {
      physics.world.free();
    }
  });

  it('detects ice at the waterline once per entry and clears contacts on reset', async () => {
    const physics = await field();
    try {
      const water = new InteractiveWater(physics.waterBounds);
      const ripple = vi.spyOn(water, 'addRipple');
      const cube = physics.spawnIceCube(new THREE.Vector3(-17, 1, 5));
      water.syncContacts(physics.bodies);
      expect(ripple).not.toHaveBeenCalled();
      for (let i = 0; i < 60; i++) {
        physics.step(1 / 60);
        water.syncContacts(physics.bodies);
      }
      expect(cube.mesh.position.y).toBeGreaterThan(physics.waterBounds.surfaceY);
      expect(ripple).toHaveBeenCalledTimes(1);
      const surface = water.group.children.find(o => o instanceof THREE.Mesh && o.material instanceof THREE.ShaderMaterial) as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
      expect(surface.material.uniforms.uContactCount.value).toBe(1);
      water.reset();
      expect(surface.material.uniforms.uContactCount.value).toBe(0);
      expect(surface.material.uniforms.uRipples.value.every((v: THREE.Vector4) => v.w === 0)).toBe(true);
    } finally {
      physics.world.free();
    }
  });
});
