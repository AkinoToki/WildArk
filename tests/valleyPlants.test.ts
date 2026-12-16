import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { isGrass, meadowHeight, MeadowReactions, roadX } from '../src/physics/MeadowReactions';
import { MeadowWind } from '../src/visuals/MeadowWind';
import { ValleyPlants } from '../src/visuals/ValleyPlants';

const lake = { minX: -40, maxX: -12, minZ: -18, maxZ: 14, surfaceY: .15 };

function makeBeds() {
  const meadow = new MeadowReactions(lake);
  const field = new THREE.DataTexture(meadow.pixels, meadow.size, meadow.size);
  const wind = new MeadowWind();
  const beds = new ValleyPlants(lake, field, wind.texture);
  const meshes = beds.group.children as THREE.InstancedMesh<THREE.BufferGeometry, THREE.ShaderMaterial>[];
  return { meadow, beds, field, wind, meshes };
}

describe('highland undergrowth', () => {
  it('plants on the playable surface, clear of the road, walls, water and spawn supplies', () => {
    const {meshes} = makeBeds();
    const matrix = new THREE.Matrix4(), root = new THREE.Vector3();
    for (const m of meshes) {
      expect(m.count).toBeGreaterThan(0);
      for (let i=0; i<m.count; i++) {
        m.getMatrixAt(i,matrix);
        root.setFromMatrixPosition(matrix);
        const { x,y,z } = root;
        expect(y).toBeCloseTo(meadowHeight(x,z)-.024,4);
        expect(isGrass(x,z,lake)).toBe(true);
        if (z>-9 && z<19) expect(Math.abs(x-roadX(z))).toBeGreaterThan(2.84);
        expect(Math.hypot(Math.abs(x)-6,z-18)).toBeGreaterThanOrEqual(1.5);
      }
    }
  });

  it('shares the live reaction and pressure fields through resets with four batched draws', () => {
    const {beds, meadow, field, wind, meshes} = makeBeds();
    expect(meshes).toHaveLength(4);
    expect(meshes.reduce((n,m)=>n+m.geometry.index!.count*m.count/3,0)).toBeLessThan(24000);
    const {material} = meshes[0];
    expect(meshes[1].material).toBe(material);
    expect(meshes[2].material).toBe(material);
    const player = new THREE.Vector3(-5,0,20);
    meadow.react('thermal',player,3);
    expect(meadow.burning.size).toBeGreaterThan(0);
    meadow.reset();
    beds.update(3.5,player,new THREE.Color(),new THREE.Color(),new THREE.Vector3(0,1,0));
    for (const m of meshes) {
      const uniforms = m.material.uniforms;
      expect(uniforms.uTime.value).toBe(3.5);
      expect(uniforms.uMeadow.value).toBe(field);
      expect(uniforms.uLean.value).toBe(wind.texture);
    }
  });
});
