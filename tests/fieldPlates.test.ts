import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { FieldPlates } from '../src/visuals/FieldPlates';
import { vfxMasks } from '../src/visuals/VfxMasks';

describe('active surface indicators', () => {
  it('reuses the same glyph and buffers, with each footprint scaled to its own contact radius', () => {
    const plates = new FieldPlates();
    for (const kind of ['burning_zone','ice_slide','repulsion_pad'] as const) {
      const x = plates.make(kind,1.7), y = plates.make(kind,3);
      const a = x.children[0] as THREE.Mesh<THREE.CircleGeometry,THREE.ShaderMaterial>;
      const b = y.children[0] as typeof a;
      expect(a.geometry).toBe(b.geometry);
      expect(a.material).toBe(b.material);
      expect(a.material.uniforms.uClock).toBe(plates.clock);
      expect(a.material.uniforms.uFbm).toBe(vfxMasks.uFbm);
      expect(a.material.depthWrite).toBe(false);
      expect(a.geometry.parameters.radius*a.scale.x).toBe(1.7);
      expect(b.scale.x).toBe(3);
      expect(x.children).toHaveLength(kind === 'repulsion_pad' ? 2 : 1);
    }
  });
});
