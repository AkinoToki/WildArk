import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { getBrushField } from '../src/visuals/BrushField';
import { buildEscarpments } from '../src/visuals/Escarpments';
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
  it('keeps the distant escarpments outside the entire playable square', () => {
    const geo = buildEscarpments();
    const points = geo.getAttribute('position');
    const indices = geo.getIndex()!;
    expect(geo.getAttribute('turf').count).toBe(points.count);
    expect(indices.count).toBeGreaterThan(0);
    expect(indices.count / 3).toBeLessThan(6500);
    const corner = 50 * Math.SQRT2;
    // A separating plane for all three vertices excludes the triangle too.
    let clearance = Infinity;
    for (let i = 0; i < indices.count; i += 3) {
      const a = indices.getX(i);
      const axis = new THREE.Vector2(points.getX(a), points.getZ(a)).normalize();
      for (let k = 0; k < 3; k++) {
        const j = indices.getX(i + k);
        clearance = Math.min(clearance, points.getX(j) * axis.x + points.getZ(j) * axis.y - corner);
      }
    }
    expect(clearance).toBeGreaterThan(0);
    geo.dispose();
  });

  it('shares a mipmapped pigment tile and keeps bright dry-brush marks sparse', () => {
    const map = getBrushField();
    expect(getBrushField()).toBe(map);
    expect([map.wrapS, map.wrapT]).toEqual([THREE.RepeatWrapping, THREE.RepeatWrapping]);
    expect(map.generateMipmaps).toBe(true);
    const { data, width, height } = map.image;
    if (!(data instanceof Uint8Array)) throw new Error('Expected packed RGBA8 pigment');
    expect(data.length).toBe(width * height * 4);
    let scuffs = 0;
    for (let i = 3; i < data.length; i += 4) if (data[i] > 0) scuffs++;
    expect(scuffs).toBeGreaterThan(0);
    expect(scuffs / (width * height)).toBeLessThan(.10);
  });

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
