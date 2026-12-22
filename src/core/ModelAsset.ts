import type { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

// Vite supplies a normal URL. scripts/offline.mjs substitutes a lazy loader
// so each embedded GLB is decompressed only when the game requests its URL.
type ModelSource = string | (() => Promise<string>);
export async function modelUrl(asset: ModelSource): Promise<string> {
  return typeof asset === 'string' ? asset : asset();
}

// Three's FileLoader rejects a failed fetch with TypeError and wraps a
// non-OK HTTP response in an error carrying the original Response.
function transient(error: unknown) {
  if (error instanceof TypeError) return true;
  if (!(error instanceof Error) || !('response' in error) || !(error.response instanceof Response)) return false;
  const status=error.response.status;
  return status===408 || status===429 || status>=500;
}

/** One delayed retry for an interrupted web transfer. Keep the original
 * fallback for invalid models, offline blobs and persistent HTTP failures. */
export async function loadModel(loader: Pick<GLTFLoader,'loadAsync'>, asset: ModelSource,
  onProgress?: (event: ProgressEvent) => void) {
  const url=await modelUrl(asset);
  try {
    return await loader.loadAsync(url,onProgress);
  } catch (error) {
    if (!/^https?:\/\//i.test(url) || !transient(error)) throw error;
    await new Promise(resolve=>setTimeout(resolve,500));
    return loader.loadAsync(url,onProgress);
  }
}
