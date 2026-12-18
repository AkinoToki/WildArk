import { readFileSync } from 'node:fs';
import { beforeAll, expect, it, vi } from 'vitest';
import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { FieldEnemies } from '../src/combat/FieldEnemies';
import { SlugRig, slugTemplate } from '../src/visuals/SlugRig';

const bytes = readFileSync('src/assets/characters/wildark-slug/Web/WildArk-Slug-Web.glb');
let scene;
beforeAll(async () => {
  // Exercise the real compressed streams. Only browser image decoding is stubbed.
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).register(()=>({
    name:'EXT_texture_webp', loadTexture: async () => new T.Texture(),
  }));
  scene = (await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length),'')).scene;
});

it('embeds the shell, tangent normal and packed surface maps in one indexed draw',()=>{
  const end=20+bytes.readUInt32LE(12);
  const doc=JSON.parse(bytes.toString('utf8',20,end));
  expect(doc.images).toHaveLength(3);
  for(const image of doc.images) {
    const view=doc.bufferViews[image.bufferView], offset=end+8+(view.byteOffset??0);
    expect(image.uri).toBeUndefined();
    expect(bytes.toString('ascii',offset+8,offset+12)).toBe('WEBP');
  }
  const {geometry,material} = slugTemplate(scene);
  expect(geometry.index.count/3).toBe(8722);
  expect(geometry.attributes.tangent.itemSize).toBe(4);
  expect(geometry.attributes.uv.count).toBe(geometry.attributes.position.count);
  expect(material.roughnessMap).toBe(material.metalnessMap);
  expect(material.map.colorSpace).toBe(T.SRGBColorSpace);
  expect(material.normalMap.colorSpace).toBe(T.NoColorSpace);
});

it('plants the sole through a full wave and crouch, then lifts the shell only during the strike',()=>{
  const slug=new SlugRig(slugTemplate(scene));
  const bounds=()=>new T.Box3().setFromObject(slug.body,true);
  const rest=bounds();
  expect(rest.min.y).toBeCloseTo(0,4);
  expect(rest.max.y).toBeCloseTo(.94,2);
  expect(rest.max.z).toBeCloseTo(.565,2);
  const crest=[];
  for(let i=0;i<12;i++){
    slug.pose('chase',0,i,0,1,0);
    const box=bounds();
    expect(Math.abs(box.min.y)).toBeLessThan(.0003);
    crest.push(box.max.z);
  }
  expect(Math.max(...crest)-Math.min(...crest)).toBeGreaterThan(.04);
  slug.pose('telegraph',1,0,0,0,1);
  expect(bounds().min.y).toBeCloseTo(0,4);
  expect(bounds().max.y).toBeLessThan(rest.max.y-.1);
  slug.pose('strike',.5,0,0,0,0);
  expect(bounds().min.y).toBeGreaterThan(.15);
  slug.pose('recover',1,0,0,0,0);
  expect(bounds()).toEqual(rest);
});

it('installs once for the whole patrol and keeps telegraphs, tints and resets separate',async()=>{
  const enemies=new FieldEnemies({});
  const load=vi.fn(async()=>scene);
  const [a,b]=enemies.riftGuards.map(unit=>unit.model);
  a.update(.1,'telegraph',.7,0,false,false);
  await Promise.all([enemies.prepareSlugs(load),enemies.prepareSlugs(load)]);
  expect(load).toHaveBeenCalledTimes(1);
  const body=a.root.getObjectByName('body'), peer=b.root.getObjectByName('body');
  expect(body.geometry).toBe(peer.geometry);
  expect(body.material.map).toBe(peer.material.map);
  expect(body.material).not.toBe(peer.material);
  expect(body.morphTargetInfluences).not.toBe(peer.morphTargetInfluences);
  expect(a.root.getObjectByName('left')).toBeUndefined();
  expect(a.root.getObjectByName('warning').visible).toBe(true);
  expect(body.material.emissive.r).toBeGreaterThan(0);
  expect(peer.material.emissive.r).toBe(0);
  a.update(0,'telegraph',.8,0,false,false);
  expect(body.morphTargetInfluences[2]).toBe(1);
  expect(peer.morphTargetInfluences[2]).toBe(0);
  body.material.color.setHex(0x38bdf8);
  a.update(.1,'telegraph',1,0,true,false);
  expect(a.root.getObjectByName('warning').visible).toBe(false);
  expect(body.material.emissive.r).toBe(0);
  expect(peer.material.color.getHex()).toBe(0xffffff);
  a.reset();
  expect(body.material.color.getHex()).toBe(0xffffff);
  expect(a.root.getObjectByName('body')).toBe(body);
});

it('keeps the original active model when the Web GLB is incomplete',async()=>{
  const enemies=new FieldEnemies({});
  const warn=vi.spyOn(console,'warn').mockImplementation(()=>{});
  try {
    const unit=enemies.riftGuards[0].model;
    const old=unit.root.getObjectByName('body');
    await enemies.prepareSlugs(async()=>new T.Group());
    expect(warn).toHaveBeenCalledOnce();
    expect(unit.root.getObjectByName('body')).toBe(old);
    unit.update(.05,'telegraph',.8,0,false,false);
    expect(unit.root.getObjectByName('warning').visible).toBe(true);
    expect(old.scale.y).toBeLessThan(.8);
  } finally { warn.mockRestore(); }
});
