import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { getBrushField } from '../src/visuals/BrushField';
import { StructureLight } from '../src/visuals/CloudLight';
import { shadeGround } from '../src/visuals/MeadowShade';
import { fieldHorizon } from '../src/visuals/WeatherGround';
import { SurfacePaint, weatherSurface } from '../src/visuals/Weathering';

describe('moving sunlight on painted surfaces', () => {
  it('keeps facade paint and shares the meadow clock across arena rebuilds', () => {
    const clock = { value: 3 };
    const sky = new StructureLight(clock, new THREE.Vector3(0, 1, 0));
    const paint = new THREE.MeshLambertMaterial();
    weatherSurface(paint, 'mixed');
    const wall = new THREE.Mesh(new THREE.BoxGeometry(), paint);
    sky.apply(wall);
    const first = paint.onBeforeCompile;
    sky.apply(wall.clone());
    expect(paint.onBeforeCompile).toBe(first);
    const shader = { ...THREE.ShaderLib.lambert, uniforms: {} } as THREE.WebGLProgramParametersWithUniforms;
    paint.onBeforeCompile(shader, {} as THREE.WebGLRenderer);
    expect(shader.uniforms.uPigment.value).toBe(getBrushField());
    expect(shader.uniforms.waCloudField.value).toBe(shader.uniforms.uPigment.value);
    expect(shader.uniforms.waCloudTime).toBe(clock);
    // Three unrolls this loop. Don't shade the rim light and local flashes.
    expect(shader.fragmentShader).toMatch(/#if UNROLLED_LOOP_INDEX == 0\s+vec2 waXZ/);
  });

  it('keeps the rock fill linked to the changing horizon on both surface pipelines', () => {
    const sky = new StructureLight({ value: 0 }, new THREE.Vector3(0, 1, 0));
    for (const mat of [new THREE.MeshLambertMaterial(), new THREE.MeshStandardMaterial()]) {
      weatherSurface(mat, SurfacePaint.Slate);
      sky.apply(new THREE.Mesh(new THREE.BoxGeometry(), mat));
      const template = mat instanceof THREE.MeshLambertMaterial ? THREE.ShaderLib.lambert : THREE.ShaderLib.standard;
      const shader = { ...template, uniforms: {} } as THREE.WebGLProgramParametersWithUniforms;
      mat.onBeforeCompile(shader, {} as THREE.WebGLRenderer);
      expect(shader.uniforms.waRockSky).toBe(fieldHorizon);
      expect(shader.fragmentShader).toMatch(/vec3 totalEmissiveRadiance[\s\S]*totalEmissiveRadiance \+= waRockSky/);
    }
  });

  it('leaves ground shading, transparent layers and light sources alone', () => {
    const clock = { value: 0 };
    const sky = new StructureLight(clock, new THREE.Vector3(0, 1, 0));
    const ground = new THREE.MeshLambertMaterial();
    shadeGround(ground, clock);
    for (const mat of [ground, new THREE.MeshStandardMaterial({ transparent: true }),
      new THREE.MeshStandardMaterial({ emissive: 0xfc9933 })]) {
      const original = mat.onBeforeCompile;
      sky.apply(new THREE.Mesh(new THREE.BoxGeometry(), mat));
      expect(mat.onBeforeCompile).toBe(original);
    }
  });
});
