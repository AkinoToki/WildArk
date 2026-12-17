import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { DRY, WeatherCycle } from '../src/core/Weather';
import { AtmosphereController } from '../src/visuals/AtmosphereController';

vi.mock('../src/visuals/Windbreak', () => ({createWindbreak: () => new THREE.Group()}));
vi.mock('../src/visuals/RuinedSkyline', () => ({addRuinedSkyline: () => ({})}));

function setup() {
  const scene = new THREE.Scene();
  const sky = new AtmosphereController(scene, {} as THREE.WebGLRenderer, new THREE.MeshStandardMaterial());
  const dome = scene.children.find(o => o instanceof THREE.Mesh && o.material.uniforms?.uSkyOptics
    && o.material.fragmentShader.includes('cloudscape(')) as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  return { sky, scene, dome: dome.material };
}

describe('highland sky optics', () => {
  it('reveals the antisolar bow as a shower clears, then fades through mist without another pass', () => {
    const {sky, scene, dome} = setup();
    const cycle = new WeatherCycle();
    const count = scene.children.length;
    const optics = dome.uniforms.uSkyOptics.value as THREE.Vector4;
    expect(optics).toBe(sky.optics);
    expect(optics.toArray()).toEqual([0,0,1,0]);
    for (let i = 0; i < 96; i++) {
      cycle.update(1);
      sky.update(1, cycle.state);
      expect(optics.w).toBe(0);
    }
    expect(optics.z).toBe(0);
    cycle.update(5);
    sky.update(5, cycle.state);
    const strength = optics.w;
    expect(strength).toBeGreaterThan(.5);
    cycle.update(18);
    sky.update(18, cycle.state);
    expect(optics.w).toBeLessThan(strength);
    expect(optics.w).toBeGreaterThan(0);
    cycle.update(14);
    sky.update(14, cycle.state);
    expect(optics.toArray()).toEqual([0,0,1,0]);
    expect(scene.children.length).toBe(count);
    expect(scene.environment).toBeNull();
  });

  it('blends twilight continuously and suppresses rainbows in the Astra and night skies', () => {
    const {sky, dome} = setup();
    const wet = {...DRY, wet:1};
    sky.setMode('dusk');
    sky.update(2.3, wet);
    expect(sky.optics.x).toBeCloseTo(.5);
    const mid = sky.optics.clone();
    sky.setMode('night');
    sky.update(0, wet);
    expect(sky.optics.equals(mid)).toBe(true);
    sky.update(4.6, wet);
    expect(sky.optics.toArray()).toEqual([0,1,1,0]);
    sky.setMode('dusk');
    sky.update(4.6, wet);
    expect(sky.optics.toArray()).toEqual([1,0,1,1]);
    sky.update(2.2, wet, 1);
    expect(sky.optics.w).toBeLessThan(.001);
    expect(sky.optics.x).toBeCloseTo(dome.uniforms.uDusk.value);
    expect(sky.optics.y).toBeCloseTo(dome.uniforms.uNight.value);
    sky.update(2.6, wet);
    expect(sky.optics.toArray()).toEqual([1,0,1,1]);
  });
});
