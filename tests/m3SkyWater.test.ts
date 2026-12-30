import * as T from 'three';
import { describe, expect, it, vi } from 'vitest';
import { DRY } from '../src/core/Weather';
import { AtmosphereController } from '../src/visuals/AtmosphereController';
import { makeRiver, PlateauRiverMaterial } from '../src/visuals/PlateauRiver';
import { spillSurface } from '../src/east/SpillSurface';
import { channelWater } from '../src/visuals/ChannelWater';
import { InteractiveWater } from '../src/visuals/InteractiveWater';
import { WORLD_CHUNKS, riverWaterY, roadDistance, sampleWorldHeight } from '../src/world/WorldTerrain';

vi.mock('../src/visuals/Windbreak', () => ({ createWindbreak: () => new T.Group() }));
vi.mock('../src/visuals/RuinedSkyline', () => ({ addRuinedSkyline: () => ({}) }));

function setup() {
  const scene = new T.Scene();
  scene.userData.openWorld = true;
  const renderer = {} as T.WebGLRenderer;
  const sky = new AtmosphereController(scene,renderer,new T.MeshStandardMaterial());
  return { sky, renderer, fog:scene.fog as T.FogExp2 };
}

describe('highland light and running water',()=>{
  it('preserves a four-to-one daylight key, stable long-range fog and texel-aligned shadows after a rebase',()=>{
    const {sky,fog}=setup();
    const clear=fog.density;
    expect(sky.sunLight.intensity/sky.hemiLight.intensity).toBeCloseTo(4);
    sky.update(.2,{ ...DRY,mist:1 });
    expect(fog.density).toBeGreaterThan(clear);
    for(let i=0;i<60;i++)sky.update(1/60);
    expect(fog.density).toBe(clear);
    sky.focusShadows(-85,104,12);
    const point=sky.sunLight.target.position;
    expect(point.distanceTo(new T.Vector3(-85,9,104))).toBeLessThan(.07);
    const right=new T.Vector3().crossVectors(new T.Vector3(0,1,0),sky.liveSunDir).normalize();
    const {camera,mapSize}=sky.sunLight.shadow;
    const texel=point.dot(right)*mapSize.x/(camera.right-camera.left);
    expect(texel).toBeCloseTo(Math.round(texel),6);
  });

  it('eases into the dark shaft and out again independently of the frame rate',()=>{
    const a=setup(),b=setup();
    const base=a.renderer.toneMappingExposure;
    a.sky.update(.5,DRY,0,-10);
    for(let i=0;i<30;i++)b.sky.update(1/60,DRY,0,-10);
    const half=a.renderer.toneMappingExposure;
    expect(half).toBeGreaterThan(base);
    expect(b.renderer.toneMappingExposure).toBeCloseTo(half,7);
    a.sky.update(4,DRY,0,-10);
    expect(a.renderer.toneMappingExposure).toBeGreaterThan(half);
    a.sky.update(.01);
    expect(a.renderer.toneMappingExposure).toBeGreaterThan(half);
    a.sky.update(6);
    expect(a.renderer.toneMappingExposure).toBeCloseTo(base,5);
  });

  it('keeps both water position and surveyed depth continuous at every river chunk boundary',()=>{
    let previous:number[][]|undefined;
    let error=0;
    for(const tile of WORLD_CHUNKS.filter(c=>c.x===100)){
      const mesh=makeRiver(tile), p=mesh.getAttribute('position'), flow=mesh.getAttribute('riverSurvey');
      const first:number[][]=[], last:number[][]=[];
      for(let i=0;i<p.count;i++){
        const x=flow.getX(i),z=flow.getY(i),floor=flow.getZ(i),bank=flow.getW(i);
        const surface=bank===0 ? floor+.004 : riverWaterY(roadDistance(x,z,true));
        error=Math.max(error,Math.abs(sampleWorldHeight(x,z)-floor),Math.abs(p.getY(i)-surface),
          Math.abs(x-tile.x-p.getX(i)),Math.abs(z-tile.z-p.getZ(i)));
        const row=[x,z,p.getY(i),floor,bank];
        if(z===tile.z)first.push(row);
        if(z===flow.getY(p.count-1))last.push(row);
      }
      expect(first.length).toBeGreaterThan(2);
      if(previous)expect(first).toEqual(previous);
      previous=last;
    }
    expect(previous).toBeDefined();
    expect(error).toBeLessThan(.00002);
  });

  it('shares the dome’s painted sky, planet and clock through time and quality changes',()=>{
    const {sky}=setup(),water=new PlateauRiverMaterial();
    water.bindSky(sky.skyUniforms);
    const atlas=water.uniforms.uBanks.value;
    expect(atlas).toBeInstanceOf(T.DataTexture);
    sky.setCloudDetail(false);
    sky.setMode('night');
    sky.update(5);
    expect(water.uniforms.uSkyOptics.value.y).toBeCloseTo(1);
    expect(water.uniforms.uTime.value).toBe(5);
    for(const key of ['uBanks','uPlanet','waCloudTime','uSunDir','uSkyOptics','uPigment'] as const)
      expect(water.uniforms[key]).toBe(sky.skyUniforms[key]);
    expect(setup().sky.skyUniforms.uBanks.value).toBe(atlas);
  });

  it('uses an analytic water column and shoreline wash on all four surfaces without a scene-depth sampler',()=>{
    const {sky}=setup(), apron=new T.Group();
    spillSurface(apron,sky.skyUniforms);
    const creek=channelWater({value:8},{value:0});
    const lake=new InteractiveWater({minX:-40,maxX:-12,minZ:-18,maxZ:14,surfaceY:.15},sky.skyline,sky.optics);
    const fragments=[new PlateauRiverMaterial().fragmentShader];
    for(const obj of lake.group.children)if(obj instanceof T.Mesh && obj.material.uniforms?.uMirror)
      fragments.push(obj.material.fragmentShader);
    for(const material of [creek.material,(apron.children[0] as T.Mesh<T.BufferGeometry,T.Material>).material]){
      const shader={...T.ShaderLib.lambert, uniforms:{}} as T.WebGLProgramParametersWithUniforms;
      material.onBeforeCompile(shader,{} as T.WebGLRenderer);
      fragments.push(shader.fragmentShader);
    }
    expect(fragments).toHaveLength(4);
    for(const shader of fragments){
      expect(shader.match(/waDepth\(/g)).toHaveLength(2);
      expect(shader.match(/waShoreWash\(/g)).toHaveLength(2);
      expect(shader).not.toMatch(/sampler2D\s+\w*depth/i);
    }
  });
});
