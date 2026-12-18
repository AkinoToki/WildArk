import assert from 'node:assert/strict';
import { MeshoptEncoder } from 'meshoptimizer';

export function readGlb(glb) {
  assert.equal(glb.toString('ascii',0,4),'glTF');
  assert.equal(glb.readUInt32LE(4),2);
  assert.equal(glb.readUInt32LE(8),glb.length);
  const jsonSize = glb.readUInt32LE(12);
  const doc = JSON.parse(glb.subarray(20, 20 + jsonSize));
  const bin = glb.subarray(28 + jsonSize);
  assert.equal(doc.buffers.length, 1);
  const bytes = ({byteOffset = 0, byteLength}) => bin.subarray(byteOffset, byteOffset + byteLength);
  return {doc,bytes,jsonSize};
}

// Blender exports one packed buffer view per accessor. Leave material and
// node data intact. Texture handling stays with the relevant asset family.
export async function packStreams(glb,{doc,bytes,jsonSize},extras) {
  await MeshoptEncoder.ready;
  const source = doc.bufferViews;
  const meshopt = 'EXT_meshopt_compression';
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

  doc.extensionsUsed=[...doc.extensionsUsed ?? [],meshopt];
  doc.extensionsRequired=[...doc.extensionsRequired ?? [],meshopt];
  if (extras) extras(views,append);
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
