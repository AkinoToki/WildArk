import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { DRY } from '../src/core/Weather';
import { AtmosphereController } from '../src/visuals/AtmosphereController';

// The tree sheet and skyline atlas need a browser. Keep the actual light rig,
// sky and fog uniforms so transitions can be exercised without a GPU.
vi.mock('../src/visuals/Windbreak', () => ({ createWindbreak: () => new THREE.Group() }));
vi.mock('../src/visuals/RuinedSkyline', () => ({ addRuinedSkyline: () => ({}) }));

function setup() {
  const scene = new THREE.Scene();
  const lamp = new THREE.MeshStandardMaterial();
  const sky = new AtmosphereController(scene, {} as THREE.WebGLRenderer, lamp);
  return { sky, lamp, scene, fog: scene.fog as THREE.FogExp2 };
}

const shower = { rain: 1, wet: 1, mist: .35, wind: .48 };

describe('weather and time of day', () => {
  it('tracks a reused weather state and restores the clear palette without new sky objects', () => {
    const { sky, scene, fog } = setup();
    const weather = { ...shower };
    const objects = scene.children.length;
    const sun = sky.sunLight.intensity, fill = sky.hemiLight.intensity, density = fog.density;
    const horizon = sky.liveHorizonColor.clone();
    sky.update(1, weather);
    expect(sky.sunLight.intensity).toBeLessThan(sun);
    expect(sky.hemiLight.intensity).toBeGreaterThan(fill);
    expect(sky.liveHorizonColor.equals(horizon)).toBe(false);
    const inRain = fog.density;
    expect(inRain).toBeGreaterThan(density);

    Object.assign(weather, DRY, { mist: 1 });
    sky.update(1, weather);
    expect(fog.density).toBeGreaterThan(inRain);
    expect(sky.sunLight.intensity).toBeGreaterThan(.85*sun);
    sky.update(1);
    expect(sky.liveHorizonColor.equals(horizon)).toBe(true);
    expect(sky.sunLight.intensity).toBe(sun);
    expect(fog.density).toBe(density);
    expect(scene.children.length).toBe(objects);
    expect(scene.environment).toBeNull();
  });

  it('preserves rainy lighting when a sunset is interrupted, without compounding attenuation', () => {
    const { sky, lamp, fog } = setup();
    const day = sky.sunLight.intensity;
    sky.setMode('dusk');
    sky.update(2.3, shower);
    const dusk = sky.liveSunColor.clone(), intensity = sky.sunLight.intensity, density = fog.density;
    sky.setMode('night');
    sky.update(0, shower);
    expect(sky.liveSunColor.equals(dusk)).toBe(true);
    expect(sky.sunLight.intensity).toBe(intensity);
    expect(fog.density).toBe(density);
    sky.update(4.6, shower);
    expect(lamp.emissiveIntensity).toBeGreaterThan(3);
    expect(sky.liveSunColor.b).toBeGreaterThan(sky.liveSunColor.r);
    sky.setMode('day');
    sky.update(4.6);
    expect(sky.sunLight.intensity).toBeCloseTo(day);
  });

  it('integrates extra cloud drift only during wind, even after a long clear spell', () => {
    const { sky, scene } = setup();
    const skyLayer = scene.children.find(o => o instanceof THREE.Mesh && o.material.uniforms?.uWeather);
    const material = (skyLayer as THREE.Mesh).material as THREE.ShaderMaterial;
    const weather = material.uniforms.uWeather.value as THREE.Vector4;
    sky.update(100);
    sky.update(2, { ...DRY, wind: 1 });
    expect(weather.w).toBe(2);
    sky.update(1, { ...DRY, wind: .5 });
    expect(weather.w).toBe(2.5);
    sky.update(100);
    expect(weather.w).toBe(2.5);
  });
});
