import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { AtmosphereController } from '../src/visuals/AtmosphereController';
import { InteractiveWater } from '../src/visuals/InteractiveWater';
import { DRY } from '../src/core/Weather';

vi.mock('../src/visuals/Windbreak', () => ({createWindbreak: () => new THREE.Group()}));
vi.mock('../src/visuals/RuinedSkyline', () => ({addRuinedSkyline: () => ({})}));

function setup() {
  const scene = new THREE.Scene();
  const sky = new AtmosphereController(scene, {} as THREE.WebGLRenderer, new THREE.MeshStandardMaterial());
  const lake = new InteractiveWater({minX:-40,maxX:-12,minZ:-18,maxZ:14,surfaceY:.15}, sky.skyline, sky.optics);
  const mesh = lake.group.children.find(m => m instanceof THREE.Mesh && m.material.uniforms?.uSwell) as
    THREE.Mesh<THREE.PlaneGeometry,THREE.ShaderMaterial>;
  const step = (dt:number) => lake.update(dt,sky.liveHorizonColor,sky.liveZenithColor,sky.liveSunColor,sky.liveSunDir);
  return { lake, sky, mesh, u:mesh.material.uniforms, step };
}

describe('lake illumination and surface motion', () => {
  it('uses the sky weights during sunset, starfield and recovery with no planar target on the default path', () => {
    const { sky, lake, mesh, u, step } = setup();
    const version = mesh.material.version;
    expect(mesh.geometry.attributes.aShore.count).toEqual(mesh.geometry.attributes.position.count);
    sky.setMode('dusk');
    sky.update(4.6);
    step(.05);
    expect(u.uSkyOptics.value).toBe(sky.optics);
    expect(u.uSkyOptics.value.x).toBe(1);
    sky.update(2.2, DRY, 1);
    step(.05);
    expect(u.uSkyOptics.value.x).toBeCloseTo(.06);
    expect(u.uSkyOptics.value.y).toBeCloseTo(.92);
    expect(u.uSunDir.value).toEqual(sky.liveSunDir);
    sky.update(2.6);
    step(.05);
    expect(u.uSkyOptics.value.x).toBe(1);
    expect(mesh.material.version).toBe(version);
    expect(lake.reflection.uniforms.uMirror.value).toBeNull();
  });

  it('accelerates waves and lily pads together while keeping ripple and spray age independent', () => {
    const {lake, u, step} = setup();
    const pads = lake.group.children.find(m=>m instanceof THREE.InstancedMesh
      && m.material instanceof THREE.MeshLambertMaterial) as THREE.InstancedMesh;
    const shader = { ...THREE.ShaderLib.lambert, uniforms:{} } as THREE.WebGLProgramParametersWithUniforms;
    (pads.material as THREE.Material).onBeforeCompile(shader, {} as THREE.WebGLRenderer);
    expect(shader.uniforms.uSwell).toBe(u.uSwell);
    step(4);
    lake.addRipple(-35,6,1.6);
    const spray = lake.group.getObjectByName('Lake impact spray')!;
    lake.setWeather({...DRY,wind:1});
    expect(u.uSwell.value.y).toBe(4);
    step(.7);
    expect(u.uSwell.value.y).toBeGreaterThan(5);
    expect(u.uTime.value).toBeCloseTo(4.7);
    expect(spray.visible).toBe(true);
    const travel = u.uSwell.value.y;
    lake.setWeather({...DRY});
    step(.2);
    expect(u.uSwell.value.y).toBeCloseTo(travel+.2);
    expect(spray.visible).toBe(false);
    lake.reset();
    expect(u.uSwell.value.y).toBeCloseTo(travel+.2);
  });
});
