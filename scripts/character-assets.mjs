// The source GLBs stay importable by DCC tools. Build only the two standalone,
// single-atlas Unlit characters exported by this project's art pipeline.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { readGlb, packStreams } from './mesh-assets.mjs';

export function readCharacter(glb) {
  const {doc,bytes,jsonSize} = readGlb(glb);
  assert.equal(doc.images.length, 1);
  assert.equal(doc.images[0].mimeType, 'image/png');
  assert.equal(doc.textures.length, 1);
  assert.equal(doc.textures[0].source, 0);
  const png = bytes(doc.bufferViews[doc.images[0].bufferView]);
  const hash = createHash('sha256').update(png).digest('hex').slice(0,16);
  return { doc, bytes, png, hash, jsonSize };
}

export async function packCharacter(glb, atlas) {
  const data = readCharacter(glb);
  const {doc} = data;
  return packStreams(glb,data,(views,append)=>{
    const webp='EXT_texture_webp';
    const image = doc.images[0];
    image.bufferView = views.length;
    image.mimeType = 'image/webp';
    views.push(append(atlas));
    doc.textures[0].extensions = { [webp]: {source: 0} };
    delete doc.textures[0].source;
    doc.extensionsUsed.push(webp);
    doc.extensionsRequired.push(webp);
  });
}

export function atlasPath(glb, name) {
  const { hash } = readCharacter(glb);
  return new URL('../src/assets/runtime/' + name + '-' + hash + '.webp', import.meta.url);
}

// Let Rollup compute cache keys from the final bytes. No network fetch or
// platform-specific image converter is needed on a developer or CI machine.
export function characterAssets() {
  return {
    name: 'wildark-characters',
    apply: 'build',
    enforce: 'pre',
    async load(id) {
      if (!/\/WildArk-(Rabbit|Astra)-Web\.glb\?url$/.test(id)) return;
      const file = id.split('?')[0];
      const glb = readFileSync(file);
      const name = basename(file);
      const atlas = atlasPath(glb,name.slice(0,-4));
      if (!existsSync(atlas)) {
        this.warn('New atlas for ' + name + '. Using the original GLB until npm run textures is run.');
        return;
      }
      const source = await packCharacter(glb,readFileSync(atlas));
      const ref = this.emitFile({type:'asset',name,source});
      return 'export default import.meta.ROLLUP_FILE_URL_' + ref + ';';
    },
  };
}
