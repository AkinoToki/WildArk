import { Box3 } from 'three';
import { it, expect } from 'vitest';
import { skyUniforms } from '../src/visuals/SkyField';
import { EAST_WALL } from '../src/east/Bounds';
import { buildBayRidge } from '../src/east/BayRidge';

it('batches the ridge and derelict cranes beyond the playable edge in one unshadowed draw',()=>{
  const sky=skyUniforms();
  const ridge=buildBayRidge(sky);
  const bounds=new Box3().setFromObject(ridge);
  expect(bounds.min.x).toBeGreaterThan(EAST_WALL);
  expect(bounds.max.y).toBeGreaterThan(96);
  expect(ridge.castShadow).toBe(false);
  expect(ridge.children).toHaveLength(0);
  expect(ridge.material.uniforms.uHorizon).toBe(sky.uHorizon);
  const points=ridge.geometry.getAttribute('position');
  expect(points.count/3).toBeLessThan(3200);
  expect(points.array.every(Number.isFinite)).toBe(true);
  for (const data of Object.values(ridge.geometry.attributes)) expect(data.count).toBe(points.count);
  ridge.material.dispose();
  ridge.geometry.dispose();
});
