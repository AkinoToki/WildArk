import { readFileSync } from 'node:fs';
import { expect, it, vi } from 'vitest';
import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { packProp } from '../scripts/prop-assets.mjs';
import { buildDryDock, ferryFrame } from '../src/east/DryDock';
import { installFerry } from '../src/east/Ferry';
import { fieldWeather } from '../src/visuals/WeatherGround';

it('ships a two-paint wheelhouse in the exact deck frame, clear of the recorder and boarding path',async()=>{
  const source=readFileSync('src/assets/environment/ferry/Ferry.glb');
  const bytes=await packProp(source);
  const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const model=await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length),'');
  const parts=model.scene.getObjectsByProperty('isMesh',true);
  expect(model.parser.json.images??[]).toHaveLength(0);
  expect(parts.map(p=>p.material.name).sort()).toEqual(['Enamel','Steel']);
  expect(parts.reduce((n,p)=>n+p.geometry.index.count/3,0)).toBeLessThan(11000);
  const vertex=new T.Vector3();
  let beacon=Infinity;
  for(const {geometry} of parts){
    const {position,normal,color}=geometry.attributes;
    expect(position.count).toBe(normal.count);
    expect(normal.count).toBe(color.count);
    let inPath=0;
    for(let i=0;i<position.count;i++){
      vertex.fromBufferAttribute(position,i);
      if(vertex.y>0 && vertex.y<2.18 && vertex.z<3.75 && vertex.z>-.92) inPath++;
      beacon=Math.min(beacon,vertex.distanceTo(new T.Vector3(0,5.45,-4.3)));
    }
    expect(inPath).toBe(0);
  }
  expect(beacon).toBeLessThan(.205);

  const root=new T.Group();
  const addStaticBox=vi.fn();
  const animate=buildDryDock(root,{addStaticBox},{});
  const before=addStaticBox.mock.calls.length;
  const loadAsync=vi.fn(async()=>model);
  await installFerry(root,{loadAsync});
  await installFerry(root,{loadAsync});
  expect(loadAsync).toHaveBeenCalledTimes(1);
  expect(addStaticBox).toHaveBeenCalledTimes(before);
  root.updateMatrixWorld(true);
  const lod=root.getObjectByName('归港号 · 船桥');
  expect(lod.getWorldPosition(new T.Vector3()).distanceTo(ferryFrame.origin)).toBeLessThan(.001);
  const camera=new T.PerspectiveCamera();
  for(const [x,visible] of [[99,true],[170,false],[110,true]]){
    camera.position.set(x,5,-26);
    camera.updateMatrixWorld();
    lod.update(camera);
    expect(model.scene.visible).toBe(visible);
    expect(lod.levels[1].object.visible).toBe(!visible);
  }
  animate(3,.43);
  const shader={...T.ShaderLib.standard,uniforms:{}};
  parts[0].material.onBeforeCompile(shader,{});
  expect(shader.uniforms.dockWeather).toBe(fieldWeather);
  expect(shader.uniforms.dockSun.value).toBe(.43);
  for(const part of parts){
    expect(part.material).toBe(lod.levels[1].object.material);
    expect(part.geometry.attributes.surfacePaint.count).toBe(part.geometry.attributes.position.count);
  }
});

it('keeps the distant bridge visible when the detailed artwork cannot load',async()=>{
  const root=new T.Group();
  buildDryDock(root,{addStaticBox(){}},{});
  const proxy=root.getObjectByName('归港号 · 驾驶舱远景');
  const warn=vi.spyOn(console,'warn').mockImplementation(()=>{});
  try{
    await installFerry(root,{loadAsync:async()=>{throw Error('missing GLB');}});
    expect(warn).toHaveBeenCalledOnce();
    expect(proxy.visible).toBe(true);
    expect(root.getObjectByName('归港号 · 驾驶舱远景')).toBe(proxy);
    expect(root.getObjectByName('归港号 · 船桥')).toBeUndefined();
  }finally{
    warn.mockRestore();
  }
});
