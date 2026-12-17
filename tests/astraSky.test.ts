import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { DRY } from '../src/core/Weather';
import { AtmosphereController } from '../src/visuals/AtmosphereController';

vi.mock('../src/visuals/Windbreak', () => ({ createWindbreak: () => new THREE.Group() }));
vi.mock('../src/visuals/RuinedSkyline', () => ({ addRuinedSkyline: () => ({}) }));

function setup() {
  const scene = new THREE.Scene();
  const lamp = new THREE.MeshStandardMaterial();
  const sky = new AtmosphereController(scene, {} as THREE.WebGLRenderer, lamp);
  const stars = scene.children.find(o =>
    o instanceof THREE.Points && o.material.uniforms.uAstra) as THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  return { scene, sky, lamp, stars };
}

describe('Astra sky overlay', () => {
  it('blends over 2.2 s and returns to the original day in 2.6 s without a new draw or probe', () => {
    const { sky, scene, stars } = setup();
    const original = sky.liveHorizonColor.clone();
    const sun = sky.sunLight.intensity, count = stars.geometry.drawRange.count;
    const objects = scene.children.length;
    sky.update(1.1, DRY, 1);
    const half = sky.sunLight.intensity;
    expect(half).toBeLessThan(sun);
    sky.update(1.1, DRY, 1);
    expect(half).toBeCloseTo((sky.sunLight.intensity + sun) / 2);
    expect(sky.liveZenithColor.b).toBeGreaterThan(4 * sky.liveZenithColor.g);
    expect(sky.currentMode).toBe('day');
    expect(stars.visible).toBe(true);
    expect(stars.geometry.drawRange.count).toBeGreaterThan(count);
    sky.update(1.3);
    expect(sky.sunLight.intensity).toBeCloseTo(half);
    sky.update(1.3);
    expect(sky.sunLight.intensity).toBe(sun);
    expect(sky.liveHorizonColor).toEqual(original);
    expect(stars.visible).toBe(false);
    expect(stars.geometry.drawRange.count).toBe(count);
    expect(scene.environment).toBeNull();
    expect(scene.children).toHaveLength(objects);
  });

  it('retargets smoothly and restores the selected rainy night after the encounter', () => {
    const { sky, lamp, stars } = setup();
    const normal = setup();
    const rain = { rain: 1, mist: .36, wet: 1, wind: .48 };
    sky.update(2.2, DRY, .38);
    expect(stars.material.uniforms.uAstra.value).toBeCloseTo(.38);
    sky.update(.9, rain, .85);
    const interrupted = sky.liveHorizonColor.clone();
    sky.setMode('night');
    sky.update(0, rain, 1);
    expect(sky.liveHorizonColor).toEqual(interrupted);
    sky.update(4.6, rain, 1);
    normal.sky.setMode('night');
    normal.sky.update(4.6, rain);
    expect(sky.rimLight.intensity).toBeGreaterThan(normal.sky.rimLight.intensity);
    expect(sky.liveSunDir).toEqual(normal.sky.liveSunDir);
    expect(sky.liveZenithColor).not.toEqual(normal.sky.liveZenithColor);
    sky.update(2.6, rain);
    expect(sky.currentMode).toBe('night');
    expect(sky.liveHorizonColor).toEqual(normal.sky.liveHorizonColor);
    expect(sky.liveZenithColor).toEqual(normal.sky.liveZenithColor);
    expect(sky.sunLight.intensity).toBe(normal.sky.sunLight.intensity);
    expect(lamp.emissiveIntensity).toBe(normal.lamp.emissiveIntensity);
    expect(stars.visible).toBe(true);
    expect(stars.material.uniforms.uAstra.value).toBe(0);
  });
});
