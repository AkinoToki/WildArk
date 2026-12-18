import { readFileSync } from 'node:fs';
import { Box3, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { it, expect } from 'vitest';

it('keeps the botanical bench in metre scale with its chair facing the aisle and lamp over the journal', async () => {
  const glb = readFileSync('src/assets/environment/garden-station/GardenStation.glb');
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const { scene, parser } = await loader.parseAsync(glb.buffer.slice(glb.byteOffset, glb.byteOffset + glb.length), '');
  const bounds = new Box3().setFromObject(scene, true);
  expect(bounds.min.y).toBeCloseTo(0, 2);
  expect(bounds.max.y).toBeGreaterThan(2);
  expect(bounds.max.y).toBeLessThan(2.5);
  expect(bounds.min.x).toBeCloseTo(-1.8, 2);
  expect(bounds.max.x).toBeCloseTo(1.8, 2);
  expect(bounds.min.z).toBeCloseTo(-.65, 2);
  expect(bounds.max.z).toBeGreaterThan(1.5);
  expect(bounds.max.z).toBeLessThan(1.72);

  // The tint and baked short-range occlusion live in COLOR_0, with no
  // separate textures. Preserve a single luminous primitive for the lamp.
  expect(parser.json.images ?? []).toHaveLength(0);
  const meshes = scene.getObjectsByProperty('isMesh', true);
  expect(meshes.length).toBeLessThanOrEqual(3);
  let triangles = 0;
  for (const { material, geometry } of meshes) {
    expect(material.vertexColors).toBe(true);
    const { position, color, normal } = geometry.attributes;
    expect(color.count).toBe(position.count);
    expect(normal.count).toBe(position.count);
    triangles += geometry.index.count / 3;
  }
  expect(triangles).toBeLessThan(12000);
  const lights = meshes.filter(m => m.material.emissive.r > .5);
  expect(lights).toHaveLength(1);
  const lamp = new Box3().setFromObject(lights[0], true).getCenter(new Vector3());
  expect(lamp.distanceTo(new Vector3(-.70, 1.83, .10))).toBeLessThan(.08);
});
