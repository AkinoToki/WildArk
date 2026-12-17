import { describe, it, expect, vi } from 'vitest';
import * as THREE from 'three';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { buildCrossing } from '../src/sandbox/Crossing';
import { spans } from '../src/sandbox/TransitPlan';
import { SurfacePaint } from '../src/visuals/Weathering';
import { TransitFabric } from '../src/visuals/TransitFabric';

describe('Line 07 material groups', () => {
  it('preserves one draw per structure and one surface code per triangle', async () => {
    const scene = new THREE.Scene();
    const physics = new PhysicsWorld(scene, {
      onFloatingNumber: vi.fn(), onReactionLog: vi.fn(), onSound: vi.fn(), onSpRefill: vi.fn(),
    });
    await physics.init();
    try {
      buildCrossing(physics);
      const meshes = scene.children.filter((m): m is THREE.Mesh =>
        m instanceof THREE.Mesh && /^(旧线|07 号站)/.test(m.name));
      expect(meshes).toHaveLength(spans.length);
      for (const mesh of meshes) {
        expect(mesh.material).toBeInstanceOf(THREE.MeshStandardMaterial);
        expect(mesh.geometry.groups).toHaveLength(0);
        expect(mesh.customDepthMaterial).toBeInstanceOf(THREE.MeshDepthMaterial);
        expect(mesh.geometry.getAttribute('ivyFlex').count).toBe(mesh.geometry.getAttribute('position').count);
        const {position, surfacePaint, color} = mesh.geometry.attributes;
        expect(surfacePaint.count).toBe(position.count);
        expect(color.count).toBe(position.count);
        const codes = new Set<number>();
        let mixed = 0;
        for (let i = 0; i < position.count; i += 3) {
          const code = surfacePaint.getX(i);
          codes.add(code);
          if (code !== surfacePaint.getX(i+1) || code !== surfacePaint.getX(i+2)) mixed++;
        }
        expect(mixed).toBe(0);
        expect(codes).toEqual(new Set([SurfacePaint.Concrete,SurfacePaint.Steel,
          SurfacePaint.Enamel,SurfacePaint.Growth]));
      }
    } finally { physics.world.free(); }
  });

  it('keeps ivy stems out of the steel pass even though both use beam geometry', () => {
    const f = new TransitFabric();
    f.ivy(1,2,0,1);
    const mesh = f.mesh(new THREE.Vector3());
    expect(new Set(mesh.geometry.attributes.surfacePaint.array)).toEqual(new Set([SurfacePaint.Growth]));
  });
});
