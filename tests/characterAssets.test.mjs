import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { it, expect } from 'vitest';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { packCharacter, atlasPath } from '../scripts/character-assets.mjs';

// Read the final container independently of the packer. Check offsets after
// batching, including every channel of every animation and the skin matrices.
function unpack(glb) {
  const end = 20 + glb.readUInt32LE(12);
  const d = JSON.parse(glb.subarray(20, end));
  const bin = glb.subarray(end + 8);
  const bytes = ({ byteOffset=0, byteLength }) => bin.subarray(byteOffset, byteOffset + byteLength);
  const streams = d.bufferViews.map(v => {
    const e = v.extensions?.EXT_meshopt_compression;
    if (!e) return bytes(v);
    const raw = Buffer.alloc(v.byteLength);
    MeshoptDecoder.decodeGltfBuffer(raw, e.count, e.byteStride, bytes(e), e.mode);
    return raw;
  });
  const accessors = d.accessors.map(({bufferView, byteOffset=0, ...metadata}) => {
    const length = metadata.count * ({5121:1,5123:2,5126:4})[metadata.componentType] * ({SCALAR:1,VEC2:2,VEC3:3,VEC4:4,MAT4:16})[metadata.type];
    return { metadata, raw: streams[bufferView].subarray(byteOffset, byteOffset + length) };
  });
  return {accessors, mesh:d.meshes, nodes:d.nodes, animations:d.animations, skins:d.skins, materials:d.materials};
}

it.each(['Rabbit','Astra'])('ships %s below 2 MB with unchanged geometry, rig and clips', async actor => {
  await MeshoptDecoder.ready;
  const name = 'WildArk-' + actor + '-Web';
  const source = readFileSync('src/assets/characters/wildark-' + actor.toLowerCase() + '/Web/' + name + '.glb');
  const atlas = readFileSync(atlasPath(source,name));
  const packed = await packCharacter(source,atlas);
  expect(packed.byteLength).toBeLessThan(2_000_000);
  expect(packed.readUInt32LE(8)).toBe(packed.byteLength);
  const end = 20 + packed.readUInt32LE(12);
  const doc = JSON.parse(packed.subarray(20,end));
  const index = doc.textures[0].extensions.EXT_texture_webp.source;
  const image = doc.images[index];
  expect(image.mimeType).toBe('image/webp');
  const view = doc.bufferViews[image.bufferView];
  const offset = end + 8 + view.byteOffset;
  expect(packed.subarray(offset,offset + view.byteLength).equals(atlas)).toBe(true);
  expect(atlas.toString('ascii',8,16)).toBe('WEBPVP8X');
  expect([atlas.readUIntLE(24,3)+1,atlas.readUIntLE(27,3)+1]).toEqual([2048,2048]);
  assert.deepStrictEqual(unpack(packed),unpack(source));
});

it('ships the window garden with bounded colour and vertex error, exact topology and materials',async()=>{
  const { packProp }=await import('../scripts/prop-assets.mjs');
  await MeshoptDecoder.ready;
  const source=readFileSync('src/assets/environment/garden-station/GardenStation.glb');
  const packed=await packProp(source);
  expect(packed.byteLength).toBeLessThan(240_000);
  const {accessors:before,...model}=unpack(source);
  const {accessors:after,...runtime}=unpack(packed);
  assert.deepStrictEqual(model,runtime);
  const positions=new Set(model.mesh.flatMap(m=>m.primitives.map(p=>p.attributes.POSITION)));
  before.forEach(({metadata,raw},i)=>{
    const decoded=after[i];
    if(metadata.type==='SCALAR') return assert.deepStrictEqual(decoded,before[i]);
    expect(decoded.raw.length).toBe(raw.length);
    let error=0;
    for(let j=0;j<raw.length;j+=4)
      error=Math.max(error,Math.abs(raw.readFloatLE(j)-decoded.raw.readFloatLE(j)));
    expect(error).toBeLessThan(positions.has(i)?.000031:.000123);
  });
});
