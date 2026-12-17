import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { createWindbreak } from '../src/visuals/Windbreak';
import { fieldWeather } from '../src/visuals/WeatherGround';

function trees() {
  const atlas = new THREE.Texture();
  const group = createWindbreak({},atlas);
  const [wood, crowns, leaves] = group.children as THREE.Mesh<THREE.InstancedBufferGeometry,THREE.ShaderMaterial>[];
  return { group, wood, crowns, leaves, atlas };
}

describe('wind-shaped trees', () => {
  it('plants stable, irregular boughs outside the arena in a single canopy batch', () => {
    const {group,crowns,leaves,wood} = trees();
    expect(group.children).toHaveLength(3);
    const geo = crowns.geometry;
    const {root,spray} = geo.attributes;
    expect(root.count).toBe(geo.instanceCount);
    expect(root.count).toBeGreaterThan(1200);
    expect(spray.count).toBe(root.count);
    expect(root.array).toEqual(trees().crowns.geometry.attributes.root.array);
    const tiles = new Set<number>();
    let innermost = Infinity;
    const p = new THREE.Vector3();
    for (let i=0;i<root.count;i++) {
      p.fromBufferAttribute(root,i);
      innermost = Math.min(innermost,Math.max(Math.abs(p.x),Math.abs(p.z)));
      expect(p.length()+spray.getX(i)).toBeLessThan(geo.boundingSphere!.radius);
      tiles.add(Math.floor(spray.getW(i)*4));
    }
    expect(innermost).toBeGreaterThan(38);
    expect(tiles.size).toBe(4);
    expect(wood.geometry.attributes.color.count).toBe(wood.geometry.attributes.position.count);
    const tris = (m:typeof crowns) => m.geometry.index!.count/3 * (m.geometry.instanceCount || 1);
    expect(tris(wood)+tris(crowns)+tris(leaves)).toBeLessThan(35000);
  });

  it('shares the bent canopy, clock and leaf cutouts with the sun shadow pass', () => {
    const {crowns, atlas} = trees();
    expect(crowns.castShadow).toBe(true);
    const depth = crowns.customDepthMaterial as THREE.ShaderMaterial;
    for (const m of [crowns.material, depth]) {
      expect(m.uniforms.uBrush.value).toBe(atlas);
      expect(m.uniforms.uFieldWeather).toBe(fieldWeather);
      expect(m.fragmentShader).toContain('discard');
      expect(m.vertexShader).toContain('windFront(root.xz)');
    }
    expect(depth.vertexShader).not.toContain('cameraPosition');
    expect(crowns.material.vertexShader).toContain(depth.vertexShader.split('void main')[0].trim());
  });
});
