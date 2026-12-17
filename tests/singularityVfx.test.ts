import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { SingularityVfx } from '../src/visuals/SingularityVfx';

function layers(fx: SingularityVfx) {
  const [field, stars] = fx.root.children;
  const core = field.children[0] as THREE.Mesh<THREE.SphereGeometry, THREE.MeshBasicMaterial>;
  return { field, core, stars: stars as THREE.InstancedMesh };
}

describe('Astra singularity visuals', () => {
  it('matches the encounter radius in both FX settings and preserves the caller’s transform', () => {
    const fx = new SingularityVfx();
    fx.root.position.set(-17, 2, 23);
    fx.root.visible = false;
    const { field, core, stars } = layers(fx);
    fx.update(.5, 7, 1.55, true);
    const highCount = stars.count;
    for (const radius of [.58, 1.55]) {
      fx.update(.5, 7, radius, false);
      expect(fx.root.visible).toBe(false);
      expect(field.visible && core.visible).toBe(true);
      expect(core.getWorldPosition(new THREE.Vector3())).toEqual(fx.root.position);
      expect(core.geometry.parameters.radius * core.getWorldScale(new THREE.Vector3()).x).toBeCloseTo(radius);
      expect(core.material.color.getHex()).toBe(0x03050c);
      expect(stars.count).toBeGreaterThan(0);
      expect(stars.count).toBeLessThan(highCount);
    }
  });

  it('contracts, flashes, then clears the burst and reuses the same buffers on restart', () => {
    const fx = new SingularityVfx();
    const { field, core, stars } = layers(fx);
    fx.update(1.1, 2.5, .58, true);
    const matrices = stars.instanceMatrix.array;
    const replay = matrices.slice();
    fx.update(1.1, 2.5, .58, true, .36);
    expect(field.scale.x).toBeLessThan(.1);
    expect(core.material.color.r).toBeGreaterThan(1);
    fx.update(1.1, 2.5, .58, true, .8);
    expect(field.visible).toBe(false);
    expect(stars.visible).toBe(true);
    expect(matrices).not.toEqual(replay);
    fx.update(1.1, 2.5, .58, true, 1);
    expect(fx.root.children.every(layer => !layer.visible)).toBe(true);
    fx.update(1.1, 2.5, .58, true);
    expect(field.visible && core.visible && stars.visible).toBe(true);
    expect(core.material.color.getHex()).toBe(0x03050c);
    expect(stars.instanceMatrix.array).toBe(matrices);
    expect(matrices).toEqual(replay);
  });
});
