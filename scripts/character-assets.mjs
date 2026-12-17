// The source GLBs stay importable by DCC tools. Build only the two standalone,
// single-atlas Unlit characters exported by this project's art pipeline.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { MeshoptEncoder } from 'meshoptimizer';

export function readCharacter(glb) {
  const jsonSize = glb.readUInt32LE(12);
  const doc = JSON.parse(glb.subarray(20, 20 + jsonSize));
  const bin = glb.subarray(28 + jsonSize);
  assert.equal(doc.buffers.length, 1);
  assert.equal(doc.images.length, 1);
  assert.equal(doc.images[0].mimeType, 'image/png');
  assert.equal(doc.textures.length, 1);
  assert.equal(doc.textures[0].source, 0);
  const bytes = ({byteOffset = 0, byteLength}) => bin.subarray(byteOffset, byteOffset + byteLength);
  const png = bytes(doc.bufferViews[doc.images[0].bufferView]);
  const hash = createHash('sha256').update(png).digest('hex').slice(0,16);
  return { doc, bytes, png, hash, jsonSize };
}

export async function packCharacter(glb, atlas) {
  await MeshoptEncoder.ready;
  const { doc, bytes, jsonSize } = readCharacter(glb);
  const source = doc.bufferViews;
  const meshopt = 'EXT_meshopt_compression', webp = 'EXT_texture_webp';
  const blocks = [], views = [];
  let length = 0, decodedLength = 0;
  function append(block) {
    const layout = { buffer: 0, byteOffset: length, byteLength: block.length };
    const padding = (-block.length) & 3;
    blocks.push(block, Buffer.alloc(padding));
    length += block.length + padding;
    return layout;
  }

  // Keep skin matrices and animation accessors byte-identical. Batch like-sized
  // elements to avoid thousands of tiny compressed streams and decoder calls.
  const streams = new Map();
  for (const a of doc.accessors) {
    const v = source[a.bufferView];
    assert(!v.byteStride && !a.byteOffset && !a.sparse && v.buffer === 0);
    const stride = v.byteLength / a.count;
    const mode = v.target === 34963 ? 'INDICES' : 'ATTRIBUTES';
    const key = v.target ? a.bufferView : a.type + ':' + stride;
    if (!streams.has(key)) streams.set(key, {
      index: streams.size, target: v.target, mode, stride, chunks: [], size: 0,
    });
    const stream = streams.get(key);
    a.bufferView = stream.index;
    if (stream.size) a.byteOffset = stream.size;
    stream.chunks.push(bytes(v));
    stream.size += v.byteLength;
  }

  for (const { chunks, size, target, mode, stride } of streams.values()) {
    const count = size / stride;
    const raw = Buffer.concat(chunks);
    const compressed = MeshoptEncoder.encodeGltfBuffer(raw, count, stride, mode);
    views.push({
      target, buffer: 1, byteOffset: decodedLength, byteLength: size,
      extensions: { [meshopt]: { ...append(compressed), byteStride: stride, count, mode } },
    });
    decodedLength += (size + 3) & ~3;
  }

  const image = doc.images[0];
  image.bufferView = views.length;
  image.mimeType = 'image/webp';
  views.push(append(atlas));
  doc.textures[0].extensions = { [webp]: {source: 0} };
  delete doc.textures[0].source;
  doc.extensionsUsed.push(meshopt, webp);
  doc.extensionsRequired = [...doc.extensionsRequired ?? [], meshopt, webp];
  doc.bufferViews = views;
  doc.buffers = [{ byteLength: length }, {byteLength: decodedLength, extensions: {[meshopt]: {fallback: true}}}];
  const json = Buffer.from(JSON.stringify(doc));
  const meta = Buffer.concat([json, Buffer.alloc((-json.length) & 3, 32)]);
  const header = Buffer.from(glb.subarray(0, 20));
  header.writeUInt32LE(28 + meta.length + length, 8);
  header.writeUInt32LE(meta.length, 12);
  const dataHeader = Buffer.from(glb.subarray(20 + jsonSize, 28 + jsonSize));
  dataHeader.writeUInt32LE(length);
  return Buffer.concat([header, meta, dataHeader, ...blocks]);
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
