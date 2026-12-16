import { afterEach, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { DRY, WeatherCycle } from '../src/core/Weather';
import { shadeGround } from '../src/visuals/MeadowShade';
import { advanceGroundWeather, fieldWeather, setGroundWeather } from '../src/visuals/WeatherGround';

describe('highland surface weather', () => {
  afterEach(() => {
    fieldWeather.value.set(0, 0, 0, 0);
  });

  it('keeps gust phase continuous through a change in wind and a paused frame', () => {
    setGroundWeather({ ...DRY, wind: 1 });
    advanceGroundWeather(.5);
    setGroundWeather({ ...DRY, wind: .5 });
    advanceGroundWeather(0);
    expect(fieldWeather.value.w).toBeCloseTo(1.2);
    advanceGroundWeather(1);
    setGroundWeather(DRY);
    advanceGroundWeather(3);
    expect(fieldWeather.value.w).toBeCloseTo(5.9);
  });

  it('links terrain and stone to the same drying surface while retaining meadow reactions', () => {
    const shaders = [true, false].map(meadow => {
      const mat = meadow ? new THREE.MeshLambertMaterial() : new THREE.MeshStandardMaterial();
      const field = meadow ? { reactions: new THREE.DataTexture(), lean: new THREE.DataTexture() } : undefined;
      shadeGround(mat, { value: 0 }, field);
      const shader = { ...THREE.ShaderLib[meadow ? 'lambert' : 'standard'], uniforms: {} } as THREE.WebGLProgramParametersWithUniforms;
      mat.onBeforeCompile(shader, {} as THREE.WebGLRenderer);
      expect(shader.uniforms.uFieldWeather).toBe(fieldWeather);
      expect(shader.fragmentShader).toContain('float pool =');
      if (meadow) {
        const fragment = shader.fragmentShader;
        expect(fragment.indexOf('float pool =')).toBeLessThan(fragment.indexOf('vec4 field = meadowAt'));
      }
      return shader;
    });
    const weather = new WeatherCycle();
    weather.select('rain');
    weather.update(10);
    weather.select('mist');
    weather.update(6);
    const dusk = new THREE.Color('#ff9464');
    setGroundWeather(weather.state, dusk);
    for (const { uniforms } of shaders) {
      expect(uniforms.uFieldWeather.value.y).toBeGreaterThan(.5);
      expect(uniforms.uFieldWeather.value.z).toBe(0);
      expect(uniforms.uFieldHorizon.value).toEqual(dusk);
    }
  });
});
