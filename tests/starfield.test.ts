import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { AtmosphereController } from '../src/visuals/AtmosphereController';

vi.mock('../src/visuals/Windbreak', () => ({ createWindbreak: () => new THREE.Group() }));
vi.mock('../src/visuals/RuinedSkyline', () => ({ addRuinedSkyline: () => ({}) }));

function setup() {
  const scene = new THREE.Scene();
  const sky = new AtmosphereController(scene, {} as THREE.WebGLRenderer, new THREE.MeshStandardMaterial());
  const stars = scene.children.find(o => o instanceof THREE.Points && o.material.uniforms.waSky) as
    THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  const { position, aStar, aPhase } = stars.geometry.attributes;
  return { sky, position, aStar, aPhase, count: stars.geometry.drawRange.count, mat: stars.material };
}

describe('highland stars', () => {
  it('keeps a stable sky with rare bright stars and less flicker overhead', () => {
    const { position, aStar, count } = setup();
    expect(position.array).toEqual(setup().position.array);
    const high = [], low = [];
    let bright = 0;
    for (let i = 0; i < count; i++) {
      if (position.getY(i) > .7) high.push(aStar.getZ(i));
      if (position.getY(i) < .25) low.push(aStar.getZ(i));
      if (aStar.getX(i) > .8) bright++;
    }
    expect(bright).toBeGreaterThan(0);
    expect(bright).toBeLessThan(count / 10);
    expect(Math.max(...high)).toBeLessThan(Math.min(...low));
    expect(Math.max(...low)).toBeLessThan(.3);
  });

  it('tracks the moving disc throughout nightfall and keeps the Astra anchors separate', () => {
    const { sky, aPhase, aStar, count, mat } = setup();
    const direction = mat.uniforms.uSunDir.value as THREE.Vector3;
    const previous = direction.clone();
    sky.setMode('night');
    sky.update(2.3);
    expect(direction).toBe(sky.liveSunDir);
    expect(direction.dot(previous)).toBeLessThan(.99);
    expect(direction.length()).toBeCloseTo(1);
    expect(Array.from(aPhase.array).slice(count).filter(x => x <= -10)).toHaveLength(8);
    expect(Array.from(aStar.array).slice(count * 3).every(x => x === 0)).toBe(true);
  });
});
