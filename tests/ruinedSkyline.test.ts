import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { cloudUniforms } from '../src/visuals/CloudLight';
import { addRuinedSkyline, buildSkylineGeometry } from '../src/visuals/RuinedSkyline';

describe('painted skyline growth', () => {
  it('keeps the three torn silhouettes outside the field with outward-facing solid edges', () => {
    const geometry = buildSkylineGeometry();
    const { position, normal } = geometry.attributes;
    const { array } = geometry.index!;
    expect(normal.count).toBe(position.count);
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
    const districts = new Set<string>();
    let solids = 0, aligned = 1, radius = Infinity;
    for (let i=0; i<array.length; i+=3) {
      const [j,k,l] = [array[i],array[i+1],array[i+2]];
      if (!n.fromBufferAttribute(normal,j).lengthSq()) continue;
      a.fromBufferAttribute(position,j);
      b.fromBufferAttribute(position,k);
      c.fromBufferAttribute(position,l);
      radius = Math.min(radius,Math.hypot(a.x,a.z));
      const face = b.sub(a).cross(c.sub(a)).normalize();
      for (const q of [j,k,l]) aligned = Math.min(aligned,face.dot(n.fromBufferAttribute(normal,q)));
      districts.add(a.x > 0 ? 'north-east' : a.z < -45 ? 'lake' : 'west');
      solids++;
    }
    expect(aligned).toBeGreaterThan(.999);
    expect(radius).toBeGreaterThan(90);
    expect(districts.size).toBe(3);
    expect(solids).toBeLessThan(480);
    geometry.dispose();
  });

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
