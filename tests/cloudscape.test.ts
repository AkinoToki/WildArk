import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { DRY } from '../src/core/Weather';
import { AtmosphereController } from '../src/visuals/AtmosphereController';
import { cloudHeight, cloudUniforms } from '../src/visuals/CloudLight';
import { getBrushField } from '../src/visuals/BrushField';

vi.mock('../src/visuals/Windbreak', () => ({createWindbreak: () => new THREE.Group()}));
vi.mock('../src/visuals/RuinedSkyline', () => ({addRuinedSkyline: () => ({})}));

function setup() {
  const scene = new THREE.Scene();
  const sky = new AtmosphereController(scene, {} as THREE.WebGLRenderer, new THREE.MeshStandardMaterial());
  const materials = scene.children.flatMap(o => (o instanceof THREE.Mesh || o instanceof THREE.Points)
    && o.material instanceof THREE.ShaderMaterial ? [o.material] : []);
  const dome = materials.find(m => m.fragmentShader.includes('cloudscape('))!;
  return {scene, sky, materials, dome};
}

describe('highland cloud layer', () => {
  it('projects the same column at all heights throughout changes of sun, rain and Astra light', () => {
    const {sky, dome} = setup();
    for (const mode of ['dusk','night','day'] as const) {
      sky.setMode(mode);
      for (const rain of [0,.65,1,0]) {
        sky.update(1.15, {...DRY, rain}, rain);
        const sun = sky.liveSunDir;
        const d = dome.uniforms.waDeck.value as THREE.Vector4;
        expect(d.z).toBe(rain);
        expect(d.w).toBe(dome.uniforms.uNight.value);
        expect(dome.uniforms.uSunDir.value.equals(sun)).toBe(true);
        const point = new THREE.Vector3(-12, 2, 20);
        const hit = point.clone().addScaledVector(sun,(cloudHeight-point.y)/sun.y);
        for (const h of [2, 7, 28, 47]) {
          const p = point.clone().addScaledVector(sun,(h-point.y)/sun.y);
          expect(p.x + d.x*(cloudHeight-h)).toBeCloseTo(hit.x);
          expect(p.z + d.y*(cloudHeight-h)).toBeCloseTo(hit.z);
        }
      }
    }
  });

  it('follows the Astra sky even when the sunset key light is still warm', () => {
    const {sky, dome} = setup();
    sky.setMode('dusk');
    sky.update(4.6);
    expect(dome.uniforms.waDeck.value.w).toBe(0);
    sky.update(2.2, DRY, 1);
    expect(dome.uniforms.waDeck.value.w).toBeCloseTo(.92);
    sky.update(2.6);
    expect(dome.uniforms.waDeck.value.w).toBe(0);
  });

  it('keeps sky, valley fog and stars in phase after wind drops', () => {
    const {sky, materials, dome} = setup();
    sky.update(100);
    const drift = dome.uniforms.waCloudTime;
    expect(drift.value).toBe(100);
    sky.update(2, {...DRY, wind: 1});
    const gust = drift.value;
    expect(gust).toBeGreaterThan(102);
    sky.update(8);
    expect(drift.value).toBeCloseTo(gust+8);
    for (const mat of [dome, materials.find(m => m.uniforms.waSky)!,
      materials.find(m => m.transparent && m.uniforms.uPigment)!]) {
      expect(mat.uniforms.waCloudTime).toBe(cloudUniforms.waCloudTime);
      expect(mat.uniforms.waDeck).toBe(cloudUniforms.waDeck);
      expect((mat.uniforms.uPigment ?? mat.uniforms.waSky).value).toBe(getBrushField());
    }
  });

  it('draws the filtered openings in one batch, only when direct sunlight is present', () => {
    const { sky, scene, materials, dome } = setup();
    const shafts = scene.getObjectByName('Canopy light') as THREE.Mesh<THREE.InstancedBufferGeometry,THREE.ShaderMaterial>;
    const mat = shafts.material, geo = shafts.geometry;
    const mist = materials.find(m=>m.side===THREE.BackSide && m.uniforms.uSunDepth)!;
    expect(geo.instanceCount).toBe(geo.getAttribute('opening').count);
    expect(geo.index!.count*geo.instanceCount/3).toBeLessThanOrEqual(24);
    expect(mat.depthTest && !mat.depthWrite && mat.forceSinglePass).toBe(true);
    expect(mat.uniforms.uSunDir).toBe(dome.uniforms.uSunDir);
    expect(mat.uniforms.uSunDepth).toBe(mist.uniforms.uSunDepth);
    expect(mat.uniforms.uHazeShadow).toBe(mist.uniforms.uHazeShadow);
    const v = mat.version;
    sky.update(1);
    expect(shafts.visible).toBe(true);
    sky.setCloudDetail(false);
    sky.update(1);
    expect(shafts.visible).toBe(false);
    sky.setCloudDetail(true);
    expect(shafts.visible).toBe(true);
    sky.update(1,{...DRY,rain:1});
    expect(shafts.visible).toBe(false);
    sky.update(2.2,DRY,1);
    expect(shafts.visible).toBe(false);
    sky.update(2.6);
    expect(shafts.visible).toBe(true);
    sky.setMode('night');
    sky.update(4.6);
    expect(shafts.visible).toBe(false);
    expect(mat.version).toBe(v);
  });

  it('uses the live sun shadow for bridge mist and fades it out in rain, night or low detail', () => {
    const { sky, scene, materials } = setup();
    const valley = materials.find(m => m.uniforms.uSunDepth && m.side===THREE.BackSide)!;
    const before = valley.version;
    const render = () => {
      valley.onBeforeRender({} as THREE.WebGLRenderer, scene, new THREE.Camera(),
        new THREE.BufferGeometry(), new THREE.Mesh(), new THREE.Group());
      return valley.uniforms.uHazeShadow.value;
    };
    sky.update(1);
    expect(render()).toBe(0);
    const target = new THREE.WebGLRenderTarget(8, 8);
    sky.sunLight.shadow.map = target;
    expect(render()).toBe(1);
    expect(valley.uniforms.uSunDepth.value).toBe(target.texture);
    expect(valley.uniforms.uWorldToSun.value).toBe(sky.sunLight.shadow.matrix);
    sky.setCloudDetail(false);
    expect(render()).toBe(0);
    sky.setCloudDetail(true);
    sky.update(1, {...DRY, rain:.5});
    expect(render()).toBeCloseTo(.5);
    sky.update(2.2, DRY, 1);
    expect(render()).toBeCloseTo(.08);
    sky.setMode('night');
    sky.update(4.6);
    expect(render()).toBe(0);
    expect(valley.version).toBe(before);
    expect(scene.environment).toBeNull();
    target.dispose();
  });

  it('switches cloud detail in place without an environment bake or changing the weather', () => {
    const {sky, scene, dome} = setup();
    sky.update(3, {...DRY, rain:.7});
    const before = dome.version;
    for (const fine of [false,true]) {
      sky.setCloudDetail(fine);
      expect(dome.uniforms.uFine.value).toBe(fine);
      expect(dome.version).toBe(before);
      expect(dome.uniforms.waDeck.value.z).toBe(.7);
      expect(dome.uniforms.waCloudTime.value).toBe(3);
      expect(scene.environment).toBeNull();
    }
  });
});
