import {it,expect} from 'vitest';
import * as T from 'three';
import {PixelLayers,sliceSurface} from '../src/visuals/PixelLayers';

it('retains height, slab caps, atlas coordinates and clamped edge texels',()=>{
  const block=new T.BoxGeometry(1,2,1).translate(0,3,0);
  const g=sliceSurface(block,8)!;
  g.computeBoundingBox();
  expect(g.userData.layers).toHaveLength(8);
  expect(g.boundingBox!.min.y).toBe(2);
  expect(g.boundingBox!.max.y).toBe(4);
  expect(Array.from(g.attributes.uv.array).every(x=>x>=0&&x<=1)).toBe(true);
  expect(g.index!.array.every(i=>i<g.attributes.position.count)).toBe(true);
  expect(sliceSurface(block,0)).toBeUndefined();
});

it('carries four rig influences through slicing and never changes the source',()=>{
  const g=new T.BoxGeometry(),n=g.attributes.position.count;
  g.setAttribute('skinIndex',new T.Uint16BufferAttribute(Array(n).fill([1,2,3,4]).flat(),4));
  g.setAttribute('skinWeight',new T.Float32BufferAttribute(Array(n).fill([.75,.25,0,0]).flat(),4));
  const v=sliceSurface(g,12)!;
  expect(v.attributes.skinIndex.count).toEqual(v.attributes.position.count);
  expect(v.attributes.skinWeight.getY(17)).toBe(.25);
  expect(v.attributes.skinIndex.getZ(5)).toBe(3);
  expect(g.attributes.position.count).toBe(n);
});
it('reuses a shared paint stack, restores both meshes after throws, and frees GPU data',()=>{
  const scene=new T.Scene(),layers=new PixelLayers(),a=new T.Mesh(new T.BoxGeometry());
  const g=a.geometry,n=g.attributes.position.count;
  g.setAttribute('paintFinish',new T.Float32BufferAttribute(new Float32Array(n),1));
  g.setAttribute('color',new T.Float32BufferAttribute(new Float32Array(n*3),3));
  const b=a.clone();scene.add(a,b);
  let freed=false;
  expect(()=>layers.draw(scene,new T.Group(),new T.PerspectiveCamera(),()=>{
    expect(a.geometry).not.toBe(g);expect(a.geometry).toBe(b.geometry);
    a.geometry.addEventListener('dispose',()=>{freed=true;});
    throw Error('interrupted');
  })).toThrow('interrupted');
  expect(a.geometry).toBe(g);expect(b.geometry).toBe(g);
  layers.dispose();expect(freed).toBe(true);
});

it('evicts a removed prop once and bakes a fresh stack if the geometry returns',()=>{
  const scene=new T.Scene(),layers=new PixelLayers(),source=new T.BoxGeometry();
  const n=source.attributes.position.count;
  source.setAttribute('paintFinish',new T.Float32BufferAttribute(new Float32Array(n),1));
  source.setAttribute('color',new T.Float32BufferAttribute(new Float32Array(3*n),3));
  const mesh=new T.Mesh(source),seen=new Set<T.BufferGeometry>();
  scene.add(mesh);
  let releases=0;
  function draw(){
    layers.draw(scene,new T.Group(),new T.PerspectiveCamera(),()=>{
      if(!seen.has(mesh.geometry))mesh.geometry.addEventListener('dispose',()=>releases++);
      seen.add(mesh.geometry);
    });
    expect(mesh.geometry).toBe(source);
  }
  draw();draw();expect(seen.size).toBe(1);
  source.dispose();expect(releases).toBe(1);
  draw();expect(seen.size).toBe(2);
  layers.dispose();source.dispose();expect(releases).toBe(2);
});
