// Offline conversion of the two supplied FBXs. Never resolve paths from the
// FBX material table. Embed the original sRGB atlases without transcoding.
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import * as T from 'three';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { packStreams, readGlb } from './mesh-assets.mjs';

const dir = process.argv[2];
assert(dir,'Usage: node scripts/guard-asset.mjs <source-directory>');
const atlases = new Map([
  ['Armour','be52d50a_a165_4a03_b5d5_38d7fa2efc4a_base_color.webp'],
  ['Bulwark','tripo_image_6f1bcc54-3fa6-40c1-b73d-3acbd418e1bf_0_0.webp'],
]);
T.TextureLoader.prototype.load = () => new T.Texture();
function read(name) {
  const data = readFileSync(join(dir,name+'.fbx'));
  const root = new FBXLoader().parse(data.buffer.slice(data.byteOffset,data.byteOffset+data.length),'');
  root.updateMatrixWorld(true);
  const nodes = root.getObjectsByProperty('isMesh',true);
  assert.equal(nodes.length,1);
  const mesh = nodes[0];
  // Mixamo's mesh node has a different axis convention from the bind
  // pose. Verify that the rig uses one rigid correction across all joints.
  let rest = mesh.matrixWorld;
  if (mesh.isSkinnedMesh) {
    const {bones,boneInverses} = mesh.skeleton;
    const bind = i=>bones[i].matrixWorld.clone().multiply(boneInverses[i]).multiply(mesh.bindMatrix);
    rest = bind(0);
    bones.forEach((_,i)=>assert(bind(i).elements.every((x,j)=>Math.abs(x-rest.elements[j])<.001)));
  }
  mesh.geometry.applyMatrix4(rest);
  return mesh;
}

function indexed(geometry) {
  geometry.clearGroups();
  const {uv,position,normal,skinWeight} = geometry.attributes;
  for (let i=0; i<uv.count; i++) uv.setY(i,1-uv.getY(i));
  for (let i=0; i<position.array.length; i++) position.array[i]=Math.round(position.array[i]*16384)/16384;
  geometry.setAttribute('normal',new T.Int8BufferAttribute(normal.array.map(x=>Math.round(x*127)),3,true));
  assert(uv.array.every(x=>x>=0 && x<=1));
  geometry.setAttribute('uv',new T.Uint16BufferAttribute(uv.array.map(x=>Math.round(x*65535)),2,true));
  if (skinWeight) {
    // FBXLoader keeps the four largest influences. Preserve a unit sum
    // after quantisation so that moving a joint never changes mesh scale.
    const w = Uint8Array.from(skinWeight.array,x=>Math.round(x*255));
    for (let i=0; i<w.length; i+=4) {
      const weights=w.subarray(i,i+4);
      weights[weights.indexOf(Math.max(...weights))] += 255-weights.reduce((x,y)=>x+y);
    }
    geometry.setAttribute('skinWeight',new T.Uint8BufferAttribute(w,4,true));
  }
  return mergeVertices(geometry,1e-6);
}

const source = read('盾卫角色');
const shield = read('盾牌');
const scene = new T.Group();
const scale = .02;
source.geometry.scale(scale,scale,scale);
source.geometry.computeBoundingBox();
const offset = new T.Vector3(0,-source.geometry.boundingBox.min.y,.24);
source.geometry.translate(...offset);
const body = new T.SkinnedMesh(indexed(source.geometry),
  new T.MeshStandardMaterial({name:'Armour',roughness:.68,metalness:.16}));
body.name = 'Warden';
const hips = source.parent.getObjectByName('mixamorigHips');
hips.traverse(bone => {
  bone.name = bone.name.replace(/^mixamorig/,'');
  bone.position.multiplyScalar(scale);
  bone.userData = {};
});
hips.position.add(offset);
// Centre the shield on the upper of its two rear grips, lens facing +Z.
const height = 1.43;
shield.geometry.rotateY(-Math.PI/2).translate(0,-.095,.16).scale(height,height,height);
const plate = new T.Mesh(indexed(shield.geometry),
  new T.MeshStandardMaterial({name:'Bulwark',roughness:.46,metalness:.32}));
plate.name = 'Shield';
plate.position.set(.29,1.01,.48);
scene.add(hips,body,plate);
scene.updateMatrixWorld(true);
body.bind(new T.Skeleton(source.skeleton.bones));

// Only the binary FileReader path of GLTFExporter is needed in Node.
globalThis.FileReader = class {
  async readAsArrayBuffer(blob) {
    this.result = await blob.arrayBuffer();
    this.onloadend();
  }
};
const glb = Buffer.from(await new GLTFExporter().parseAsync(scene,{binary:true}));
const raw = readGlb(glb), doc = raw.doc;
for (const a of doc.accessors) {
  const view = doc.bufferViews[a.bufferView];
  // Drop uint16 index padding and redundant strides before Meshopt packing.
  if (view.target===34963) view.byteLength = a.count*(a.componentType===5123 ? 2 : 4);
  if (view.byteStride===view.byteLength/a.count) delete view.byteStride;
}
const webp = 'EXT_texture_webp';
doc.extensionsUsed.push(webp);
doc.extensionsRequired.push(webp);
const result = await packStreams(glb,raw,(views,append)=>{
  // glTF aligns quantised VEC3 normals on four-byte boundaries.
  for (const a of doc.accessors) if (a.componentType===5120) views[a.bufferView].byteStride = 4;
  doc.images = doc.materials.map(({name})=>{
    const bytes = readFileSync(join(dir,atlases.get(name)));
    assert.equal(bytes.toString('ascii',8,12),'WEBP');
    return {mimeType:'image/webp',bufferView:views.push(append(bytes))-1};
  });
  doc.textures = doc.materials.map((mat,index)=>{
    mat.pbrMetallicRoughness.baseColorTexture = {index};
    return {extensions:{[webp]:{source:index}}};
  });
});
const out = 'src/assets/characters/wildark-guard/Web';
mkdirSync(out,{recursive:true});
writeFileSync(join(out,'WildArk-Guard-Web.glb'),result);
console.log('Guard + shield',result.length,'bytes');
