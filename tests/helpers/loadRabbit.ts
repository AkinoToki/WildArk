import { Texture } from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';

async function readWebAsset(): Promise<ArrayBuffer> {
  // Keep Node types out of the browser project's dependencies.
  const moduleName = 'node:fs/promises';
  const fs: { readFile(path: URL): Promise<Uint8Array> } = await import(moduleName);
  const url = new URL('../../src/assets/characters/wildark-rabbit/Web/WildArk-Rabbit-Web.glb', import.meta.url);
  return new Uint8Array(await fs.readFile(url)).buffer;
}

let bytes: Promise<ArrayBuffer> | undefined;

/** Each test gets its own skeleton, material and clips. Only skip browser image decoding. */
export async function loadRabbit(): Promise<GLTF> {
  const loader = new GLTFLoader().register(() => ({
    name: 'HeadlessTexture',
    loadTexture: async () => new Texture(),
  }));
  return loader.parseAsync(await (bytes ??= readWebAsset()), '');
}
