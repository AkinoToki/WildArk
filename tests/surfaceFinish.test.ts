import { afterEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { finishSurface, prepareSurfaces, updateSurfaces } from '../src/visuals/SurfaceFinish';
import { fieldWeather, rainRoof } from '../src/visuals/WeatherGround';

function compile(kind: Parameters<typeof finishSurface>[1]) {
  const mat = new THREE.MeshStandardMaterial();
  const shader = { ...THREE.ShaderLib.standard, uniforms: {} } as THREE.WebGLProgramParametersWithUniforms;
  finishSurface(mat,kind);
  mat.onBeforeCompile(shader,{} as THREE.WebGLRenderer);
  return shader;
}

describe('highland surface finishes', () => {
  afterEach(() => { vi.restoreAllMocks(); });

  it('shares complete sets across rebuilds and falls back independently when one map fails', async () => {
    const dispose = vi.spyOn(THREE.Texture.prototype,'dispose');
    const warn = vi.spyOn(console,'warn').mockImplementation(() => {});
    const load = vi.spyOn(THREE.TextureLoader.prototype,'loadAsync').mockImplementation(async url => {
      if (url.includes('originium_cliff/normal')) throw new Error('missing normal');
      return new THREE.Texture();
    });
    const u = compile('transit').uniforms;
    expect(load).not.toHaveBeenCalled();
    expect(u.wfReady.value).toBe(0);
    await Promise.all([prepareSurfaces(),prepareSurfaces()]);
    expect(load).toHaveBeenCalledTimes(12);
    expect(dispose).toHaveBeenCalledTimes(2);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(u.wfInk.value.colorSpace).toBe(THREE.SRGBColorSpace);
    expect(u.wfN.value.colorSpace).toBe(THREE.NoColorSpace);
    expect(u.wfOrm.value.colorSpace).toBe(THREE.NoColorSpace);
    expect(u.wfRailN.value.wrapT).toBe(THREE.RepeatWrapping);
    updateSurfaces(.1);
    expect(u.wfReady.value).toBeCloseTo(.3);
    expect(compile('transit').uniforms.wfInk).toBe(u.wfInk);
    updateSurfaces(1);
    expect(u.wfRailReady.value).toBe(1);
    const fallback = compile('slate').uniforms;
    expect(fallback.wfInk.value).toBeNull();
    expect(fallback.wfReady.value).toBe(0);
  });

  it('uses the same rain state and preserves the existing path reflection', () => {
    const path = compile('paving'), bridge = compile('transit');
    expect(path.uniforms.wfWeather).toBe(fieldWeather);
    expect(bridge.uniforms.wfWeather).toBe(fieldWeather);
    expect(bridge.uniforms.uRainRoof).toBe(rainRoof);
    expect(path.fragmentShader).not.toContain('outgoingLight = wetSky(');
    expect(bridge.fragmentShader).toContain('outgoingLight = wetSky(');
    expect(bridge.fragmentShader).toContain('float wfId = vSurfacePaint;');
    expect(bridge.fragmentShader).toContain('indirectDiffuse *= wf.occlusion');
  });
});

describe('painting coordinates', () => {
  it('anchors mineral layers on local geometry but resolves rain in the world', () => {
    for (const kind of ['steel', 'slate', 'concrete'] as const) {
      const shader = compile(kind);
      expect(shader.vertexShader).toContain('wfLocal = position');
      expect(shader.fragmentShader).toContain('vec3 wfP = wfLocal');
      expect(shader.fragmentShader).toContain('exposedWetness(wfWeather.y,wfWorld');
    }
    const bridge = compile('transit');
    expect(bridge.fragmentShader).toContain('vec3 wfP = wfWorld');
  });
});
