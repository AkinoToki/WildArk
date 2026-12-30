import * as T from 'three';
import { it, expect } from 'vitest';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { AstraRig } from '../src/visuals/AstraRig';
import { lightOperator } from '../src/visuals/OperatorLighting';

function compile(atlas:T.MeshBasicMaterial) {
  const shader={...T.ShaderLib.basic,uniforms:{}} as T.WebGLProgramParametersWithUniforms;
  atlas.onBeforeCompile(shader,{} as T.WebGLRenderer);
  return shader;
}

it('limits the backlight to the four crystal strands on the shipped Astra skin',async()=>{
  const path='node:fs/promises';
  const fs:{ readFile(path:URL):Promise<Uint8Array> }=await import(path);
  const bytes=new Uint8Array(await fs.readFile(new URL(
    '../src/assets/characters/wildark-astra/Web/WildArk-Astra-Web.glb',import.meta.url)));
  const loader=new GLTFLoader().register(()=>({name:'HeadlessTexture',loadTexture:async()=>new T.Texture()}));
  const gltf=await loader.parseAsync(bytes.buffer,'');
  const lights={sun:new T.DirectionalLight(),flash:new T.PointLight()};
  const rig=new AstraRig(gltf,lights);
  const skin=rig.root.getObjectByName('WA_Astra') as T.SkinnedMesh<T.BufferGeometry,T.MeshBasicMaterial>;
  const {aCrystal,skinIndex,skinWeight}=skin.geometry.attributes;
  expect(aCrystal.normalized).toBe(true);
  const wings=new Set<string>();
  let cloth=0,crystals=0,misclassified=0;
  for(let i=0;i<skinIndex.count;i++){
    let amount=0;
    for(let j=0;j<4;j++){
      const bone=skin.skeleton.bones[skinIndex.getComponent(i,j)].name;
      const weight=skinWeight.getComponent(i,j);
      const name=/^WA_Crystal_(InnerL|OuterL|InnerR|OuterR)_/.exec(bone);
      if(name && weight>0){amount+=weight;wings.add(name[1]);}
    }
    if(Math.abs(amount-aCrystal.getX(i))>1/255)misclassified++;
    if(amount===0)cloth++;
    if(amount>.95)crystals++;
  }
  expect(misclassified).toBe(0);
  expect(wings.size).toBe(4);
  expect(cloth).toBeGreaterThan(crystals);
  expect(crystals).toBeGreaterThan(0);
  rig.update(.35,'Boss_Flare',0);
  expect(skin.geometry.getAttribute('aCrystal')).toBe(aCrystal);
  const shader=compile(skin.material);
  expect(shader.vertexShader).toContain('vCrystal = aCrystal');
  expect(shader.fragmentShader).toContain('vCrystal*blue');
  const other=new T.MeshBasicMaterial();
  lightOperator(other,lights.sun,lights.flash);
  expect(other.customProgramCacheKey()).not.toBe(skin.material.customProgramCacheKey());
  expect(compile(other).fragmentShader).not.toContain('vCrystal');
});
