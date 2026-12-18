import { readFileSync } from 'node:fs';
import { expect, it, vi } from 'vitest';
import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { FieldEnemies } from '../src/combat/FieldEnemies';
import { EnemyModel } from '../src/visuals/EnemyModels';

const bytes = readFileSync('src/assets/characters/wildark-guard/Web/WildArk-Guard-Web.glb');
async function load() {
  // Decode the shipped skin and index buffers, substituting only browser WebP decoding.
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).register(()=>({
    name:'EXT_texture_webp', loadTexture:async()=>new T.Texture(),
  }));
  return (await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length),'')).scene;
}
const bounds = mesh => new T.Box3().setFromObject(mesh,true);
const position = node => node.getWorldPosition(new T.Vector3());
const forward = node => node.getWorldDirection(new T.Vector3());
async function fighter() {
  const model = new EnemyModel('guard');
  model.installGuard(await load());
  return model;
}

it('embeds both source atlases and preserves the centred, upright bind pose',async()=>{
  const end = 20+bytes.readUInt32LE(12);
  const doc = JSON.parse(bytes.toString('utf8',20,end));
  expect(doc.images).toHaveLength(2);
  for (const image of doc.images) {
    const view = doc.bufferViews[image.bufferView];
    expect(image.uri).toBeUndefined();
    expect(bytes.toString('ascii',end+16+view.byteOffset,end+20+view.byteOffset)).toBe('WEBP');
  }
  const root = await load();
  root.updateWorldMatrix(true,true);
  const body = root.getObjectByName('Warden'), shield = root.getObjectByName('Shield');
  expect(body.skeleton.bones).toHaveLength(28);
  expect(body.geometry.index.count/3).toBe(48097);
  expect(shield.geometry.index.count/3).toBe(3832);
  expect(body.material.map.colorSpace).toBe(T.SRGBColorSpace);
  expect(shield.material.map.colorSpace).toBe(T.SRGBColorSpace);
  expect(shield.material.map).not.toBe(body.material.map);
  const box = bounds(body);
  expect(box.min.y).toBeCloseTo(0,4);
  expect(box.max.y).toBeCloseTo(2,4);
  expect(box.getCenter(new T.Vector3()).x).toBeCloseTo(0,3);
  expect(bounds(shield).max.z).toBeGreaterThan(box.max.z);
});

it('keeps both grips locked in a moving, turning parent and plants alternate boots',async()=>{
  const model = await fighter(), root=model.root;
  const shield=root.getObjectByName('shield'), hammer=root.getObjectByName('hammer');
  expect(shield.parent.name).toBe('LeftHand');
  expect(hammer.parent.name).toBe('RightHand');
  const grips=[shield.position.clone(),hammer.position.clone()];
  const parent=new T.Group();
  parent.position.set(-24,5,34);
  parent.add(root);
  const footHeights=[];
  for(let i=0;i<12;i++){
    parent.rotation.y+=.67;
    model.update(Math.PI/6/6.2,'chase',0,1,false,true);
    root.updateWorldMatrix(true,true);
    const feet=['LeftFoot','RightFoot'].map(name=>position(root.getObjectByName(name)).y-5);
    footHeights.push(feet[0]-feet[1]);
    expect(Math.min(...feet)).toBeCloseTo(.193,2);
    expect(forward(shield).dot(forward(root))).toBeGreaterThan(.99);
    expect(shield.position).toEqual(grips[0]);
    expect(hammer.position).toEqual(grips[1]);
  }
  expect(Math.min(...footHeights)).toBeLessThan(-.07);
  expect(Math.max(...footHeights)).toBeGreaterThan(.07);
});

it('preserves the tell through late loading, then lands the head and exposes the guard',async()=>{
  const enemies = new FieldEnemies({});
  const model = enemies.guard.model;
  model.update(.12,'telegraph',.68,0,false,true);
  const fetch = vi.fn(load);
  await Promise.all([enemies.prepareGuard(fetch),enemies.prepareGuard(fetch)]);
  expect(fetch).toHaveBeenCalledOnce();
  const root=model.root, shield=root.getObjectByName('shield'), hammer=root.getObjectByName('hammer');
  const warning=root.getObjectByName('warning'), body=root.getObjectByName('body');
  root.updateWorldMatrix(true,true);
  expect(warning.visible).toBe(true);
  expect(warning.position.z).toBeGreaterThan(bounds(shield).max.z);
  expect(body.material.emissive.r).toBeGreaterThan(0);
  expect(bounds(hammer).max.y-position(root).y).toBeGreaterThan(2.5);
  expect(root.getObjectByName('left')).toBeUndefined();
  for (const action of ['strike','recover']) {
    model.update(0,action,0,0,false,false);
    root.updateWorldMatrix(true,true);
    expect(warning.visible).toBe(false);
    expect(forward(shield).x).toBeGreaterThan(.8);
    expect(bounds(shield).min.x).toBeGreaterThan(.5);
    const hit = bounds(hammer);
    const clearance = hit.min.y-position(root).y;
    expect(clearance).toBeGreaterThan(-.01);
    expect(clearance).toBeLessThan(.025);
    expect(hit.max.z).toBeGreaterThan(1.25);
  }
});

it('drops the tell on control, honours a broken defence and clears both atlas tints on reset',async()=>{
  const model=await fighter(), root=model.root;
  const shield=root.getObjectByName('shield'), body=root.getObjectByName('body');
  model.update(.1,'chase',0,1,false,false);
  expect(forward(shield).x).toBeGreaterThan(.8);
  model.update(.1,'telegraph',.65,0,false,true);
  root.traverse(o=>{ if(o.material?.isMeshStandardMaterial) o.material.color.setHex(0x38bdf8); });
  model.update(.1,'telegraph',.7,0,true,false);
  expect(root.getObjectByName('warning').visible).toBe(false);
  expect(forward(shield).x).toBeGreaterThan(.8);
  for(const part of [shield,body]){
    expect(part.material.emissive.r).toBe(0);
    expect(part.material.color.getHex()).toBe(0x38bdf8);
  }
  model.reset();
  expect(forward(shield).z).toBeGreaterThan(.99);
  expect(body.material.color.getHex()).toBe(0xffffff);
  expect(shield.material.color.getHex()).toBe(0xffffff);
});

it('leaves the complete procedural guard in place if a required socket is missing',async()=>{
  const enemies=new FieldEnemies({});
  const model=enemies.guard.model;
  const root=model.root, hammer=root.getObjectByName('hammer'), original=hammer.parent;
  const scene=await load();
  scene.getObjectByName('RightHandIndex1').removeFromParent();
  const warn=vi.spyOn(console,'warn').mockImplementation(()=>{});
  try {
    await enemies.prepareGuard(async()=>scene);
    expect(warn).toHaveBeenCalledOnce();
    expect(hammer.parent).toBe(original);
    expect(root.getObjectByName('hammer')).toBe(hammer);
    model.update(.1,'telegraph',.6,0,false,true);
    expect(root.getObjectByName('warning').visible).toBe(true);
    expect(root.getObjectByName('arm').rotation.x).toBeLessThan(-1);
  } finally { warn.mockRestore(); }
});

it('brings the guard back up continuously after recovery',async()=>{
  const model=await fighter(), shield=model.root.getObjectByName('shield');
  model.update(.1,'recover',1,0,false,false);
  let previous=position(shield);
  for(let i=0;i<10;i++){
    model.update(1/60,'chase',0,1.65,false,true);
    const current=position(shield);
    expect(previous.distanceTo(current)).toBeLessThan(.13);
    previous=current;
  }
  expect(forward(shield).z).toBeGreaterThan(.99);
});
