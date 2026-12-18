// Optional authoring step. The checked-in GLB is ready for both builds.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { packStreams, readGlb } from './mesh-assets.mjs';

assert(process.argv[2], 'Usage: node scripts/slug-asset.mjs path/to/slug.fbx');
const scratch = mkdtempSync(join(tmpdir(), 'wildark-slug-'));
try {
  const exported = join(scratch, 'slug.glb');
  execFileSync('blender', ['-b', '--factory-startup', '-t', '3', '--python-exit-code', '1',
    '-P', fileURLToPath(new URL('./blender/slug.py',import.meta.url)), '--', resolve(process.argv[2]), exported],
    {stdio:'inherit'});
  const glb = readFileSync(exported);
  const data = readGlb(glb);
  const { doc, bytes } = data;
  const p = doc.meshes[0].primitives[0];
  assert.deepEqual(doc.meshes[0].extras.targetNames,['WaveSin','WaveCos','Fold']);
  assert.equal(doc.images.length,3);
  // Keep UVs and normals at higher precision than the tiny pedal offsets.
  for (const [i,a] of doc.accessors.entries()) {
    if (a.componentType!==5126) continue;
    const precision = i===p.attributes.TEXCOORD_0 ? 65536 : i===p.attributes.POSITION ? 16384 : 4096;
    const round = v=> Math.round(v*precision)/precision;
    const stream = bytes(doc.bufferViews[a.bufferView]);
    for(let off=0;off<stream.length;off+=4) stream.writeFloatLE(round(stream.readFloatLE(off)),off);
    if (a.min) a.min=a.min.map(round);
    if (a.max) a.max=a.max.map(round);
  }
  const webp = 'EXT_texture_webp';
  const packed = await packStreams(glb,data,(views,append)=>{
    doc.extensionsRequired.push(webp);
    doc.extensionsUsed.push(webp);
    const material = doc.materials[0];
    const color = doc.textures[material.pbrMetallicRoughness.baseColorTexture.index].source;
    const normal = doc.textures[material.normalTexture.index].source;
    for (const tex of doc.textures) {
      tex.extensions = {[webp]: {source: tex.source}};
      delete tex.source;
    }
    doc.images=doc.images.map(({bufferView},i)=>{
      const [name,size,quality] = i===color ? ['Shell',1024,91] :
        i===normal ? ['Normal',1024,92] : ['RoughnessMetallic',512,91];
      const atlas=execFileSync('magick',['png:-','-resize',String(size),'-strip',
        '-define','webp:method=5','-define','webp:use-sharp-yuv=true','-quality',String(quality),'webp:-'],
      {input:bytes(doc.bufferViews[bufferView]),maxBuffer:8e6});
      return {name,mimeType:'image/webp',bufferView:views.push(append(atlas))-1};
    });
  });
  writeFileSync(new URL('../src/assets/characters/wildark-slug/Web/WildArk-Slug-Web.glb',import.meta.url),packed);
  console.log('Patrol slug:',packed.length,'bytes');
} finally {
  rmSync(scratch,{recursive:true,force:true});
}
