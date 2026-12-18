import { describe,expect,it,vi } from 'vitest';
import * as T from 'three';
import { AtmosphereController } from '../src/visuals/AtmosphereController';
import { skyField,visibilityRange } from '../src/visuals/SkyField';
import { DRY,WeatherCycle } from '../src/core/Weather';
import { canyonTowers,coastalCity } from '../src/east/CoastalCity';

vi.mock('../src/visuals/Windbreak',()=>({createWindbreak:()=>new T.Group()}));

describe('白汀湾 · 天空与远楼',()=>{
  it('shortens the view continuously during mist, without losing the street or fogging wet ground twice',()=>{
    const cycle=new WeatherCycle();
    const band=new T.Vector2();
    const haze=(d:number)=>T.MathUtils.smoothstep(d,band.x,band.y);
    const clear=visibilityRange(cycle.state,band).clone();
    expect(haze(95)).toBe(0);
    expect(haze(155)).toBeGreaterThan(.8);
    expect(haze(155)).toBeLessThan(1);
    cycle.select('mist');
    for(let frame=0;frame<48;frame++){
      const end=band.y;
      cycle.update(.1);
      expect(visibilityRange(cycle.state,band)).toBe(band);
      expect(end-band.y).toBeGreaterThanOrEqual(0);
      expect(end-band.y).toBeLessThan(1.2);
      expect(haze(56)).toBe(0);
    }
    // In mist the distant mast, backdrop and ground skirt reach the sky
    // limit, but there is still some contrast at the broken tramway.
    expect(haze(102)).toBeGreaterThan(0);
    expect(haze(102)).toBeLessThan(.6);
    for(const reach of [139,155,165]) expect(haze(reach)).toBe(1);
    cycle.select('rain');
    cycle.update(14);
    expect(visibilityRange(cycle.state,band).y).toBeLessThan(clear.y);
    cycle.select('clear');
    cycle.update(5);
    expect(cycle.state.wet).toBeGreaterThan(0);
    expect(visibilityRange(cycle.state,band)).toEqual(clear);
  });

  it('binds one live sky to the dome, low skirt, painted towers and both instanced batches',()=>{
    const scene=new T.Scene();
    const loader=vi.spyOn(T.TextureLoader.prototype,'load').mockReturnValue(new T.Texture());
    try {
      const sky=new AtmosphereController(scene,{} as T.WebGLRenderer,new T.MeshStandardMaterial());
      const field=sky.skyUniforms,range=field.uVisibility.value;
      const district=new T.Group();
      scene.add(district);
      const far=coastalCity(district,{value:0},field),near=canyonTowers(district,{value:0},field);
      const meshes=[...scene.children,...district.children].filter((o):o is T.Mesh<T.BufferGeometry,T.ShaderMaterial>=>
        o instanceof T.Mesh && o.material instanceof T.ShaderMaterial &&
        o.material.fragmentShader.includes(skyField));
      expect(meshes).toHaveLength(5);
      expect(meshes.includes(far) && meshes.includes(near)).toBe(true);
      const dome=meshes.find(m=>m.geometry instanceof T.SphereGeometry)!;
      expect(dome.material.depthWrite).toBe(false);
      expect(meshes.some(m=>m.material.uniforms.uAtlas)).toBe(true);
      for(const {material} of meshes) {
        for(const key of ['uTime','uSkyOptics','uWeather','uVisibility','uHorizon','uNoise','uFine','waCloudTime'] as const)
          expect(material.uniforms[key]).toBe(field[key]);
        if(material!==dome.material){
          const shader=material.fragmentShader.slice(skyField.length);
          expect(shader.indexOf('intoSky(')).toBeGreaterThan(-1);
          expect(shader.indexOf('intoSky(')).toBeLessThan(shader.indexOf('tonemapping_fragment'));
        }
      }
      sky.setCloudDetail(false);
      sky.setMode('dusk');
      sky.update(4.7,{...DRY,mist:1});
      expect(far.material.uniforms.uVisibility.value).toBe(range);
      expect(range.y).toBeLessThan(139);
      expect(far.material.uniforms.uDusk.value).toBe(1);
      expect(far.material.uniforms.uFine.value).toBe(false);
      sky.update(3,DRY,1);
      expect(far.material.uniforms.uNight.value).toBeCloseTo(.92);
      expect(range.y).toBeGreaterThan(155);
    } finally {loader.mockRestore();}
  });
});
