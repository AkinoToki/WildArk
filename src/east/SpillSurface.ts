import * as T from 'three';
import type { SkyUniforms } from '../visuals/SkyField';
import { spillway as plan } from './SpillwayPlan';
import { shallowWater, streetUniforms } from './StreetWater';
import shoreWash from '../visuals/ShoreWash.glsl?raw';
import surface from './SpillSurface.glsl?raw';

export function spillSurface(parent:T.Group, sky:SkyUniforms) {
  const {x,half,toe,back,film,cut,rx,rz,islandZ,spacing}=plan;
  const geom=new T.PlaneGeometry(half*2+1.72,back-toe+.86);
  geom.rotateX(-Math.PI/2);
  geom.translate(x,film,(back+toe-.86)*.5);
  // Receiving the actual shadow map lets a new house, a player or a box
  // shade the water, without changing the shared Rapier floor.
  const mat=new T.MeshLambertMaterial();
  mat.customProgramCacheKey=()=>'spill-surface';
  mat.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,streetUniforms,{
      pad:{value:new T.Vector4(x,half,toe,cut)},
      dryRock:{value:new T.Vector4(x,islandZ,rx,rz)},
      weirPitch:{value:spacing},riverTime:sky.uTime,waterWeather:sky.uWeather,
      waveNoise:sky.uNoise,sluiceBrush:sky.uPigment,night:sky.uNight,dusk:sky.uDusk,
      lowSky:sky.uHorizon,zenith:sky.uZenith,solar:sky.uSunColor,beamDir:sky.uSunDir,
    });
    shader.vertexShader='varying vec3 apron;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      apron=position;`);
    shader.fragmentShader=shallowWater+shoreWash+surface+'\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
      outgoingLight=spillSurface(outgoingLight);
      #include <opaque_fragment>`);
  };
  const water=new T.Mesh(geom,mat);
  water.name='白汀湾 · 漫水石滩';
  water.receiveShadow=true;
  parent.add(water);
}
