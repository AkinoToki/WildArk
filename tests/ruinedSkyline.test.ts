import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { cloudUniforms } from '../src/visuals/CloudLight';
import { addRuinedSkyline } from '../src/visuals/RuinedSkyline';

describe('painted skyline growth', () => {
  it('reuses one atlas and the live cloud field on a single lake-visible batch', () => {
    const loader = vi.spyOn(THREE.TextureLoader.prototype,'load').mockReturnValue(new THREE.Texture());
    try {
      const scene = new THREE.Scene();
      const lighting = {
        ...cloudUniforms, uNight:{value:0}, uDusk:{value:0},
        uNoise:{value:new THREE.DataTexture()}, uPigment:{value:new THREE.DataTexture()},
      };
      const reflection = addRuinedSkyline(scene,lighting);
      expect(loader).toHaveBeenCalledTimes(1);
      expect(scene.children).toHaveLength(1);
      const skyline = scene.children[0] as THREE.Mesh<THREE.BufferGeometry,THREE.ShaderMaterial>;
      expect(skyline.layers.isEnabled(3)).toBe(true);
      expect(skyline.material.uniforms.uAtlas.value).toBe(reflection.texture);
      for (const [name,uniform] of Object.entries(lighting)) {
        expect(skyline.material.uniforms[name]).toBe(uniform);
      }
      // The facade mask must keep the painted silhouette. Night windows
      // are added after the vegetation, before distant haze.
      const shader = skyline.material.fragmentShader;
      const leaves = shader.indexOf('hangingVine(p-');
      const windows = shader.indexOf('windowDistance(bay');
      expect(shader.indexOf('discard')).toBeGreaterThan(0);
      expect(leaves).toBeGreaterThan(shader.indexOf('discard'));
      expect(windows).toBeGreaterThan(leaves);
      expect(shader.indexOf('throughValley(facade')).toBeGreaterThan(windows);
    } finally {
      loader.mockRestore();
    }
  });
});
