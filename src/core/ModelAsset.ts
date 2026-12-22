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
  if(loader instanceof SurfaceModels) await loader.ready;
  const url=await modelUrl(asset);
  try {
    return await loader.loadAsync(url,onProgress);
  } catch (error) {
    if (!/^https?:\/\//i.test(url) || !transient(error)) throw error;
    await new Promise(resolve=>setTimeout(resolve,500));
    return loader.loadAsync(url,onProgress);
  }
}

// Keep the painted shell and collision in the startup graph. Only the cosmetic
// GLBs wait. Releasing twice or resetting a yard cannot request them twice.
export class SurfaceModels {
  private release!: () => void;
  readonly ready = new Promise<void>(resolve => { this.release = resolve; });
  constructor(private readonly loader: Pick<GLTFLoader,'loadAsync'>) {}
  open() { this.release(); }
  readonly loadAsync: GLTFLoader['loadAsync'] = async (url, progress) => {
    await this.ready;
    return this.loader.loadAsync(url, progress);
  };
}

// These GLBs are self-contained. Abort the HTTP body on an idle connection
// so a manual retry cannot join a stuck request in Three's FileLoader cache.
// Embedded models retain the offline packer's lazy decompression path.
export function boundedGlb(loader: Pick<GLTFLoader,'loadAsync'|'parseAsync'>, asset: ModelSource,
  onProgress?: (event:ProgressEvent)=>void) {
  if (typeof asset !== 'string') return loadModel(loader,asset,onProgress);
  const source = typeof document === 'undefined' ? asset : new URL(asset,document.baseURI).href;
  if (!/^https?:\/\//i.test(source)) return loadModel(loader,asset,onProgress);
  return loadModel({
    async loadAsync(url) {
      const abort = new AbortController();
      const arm = () => setTimeout(() => abort.abort(),12000);
      let timer = arm();
      try {
        const response = await fetch(url,{signal:abort.signal});
        if (!response.ok) throw Object.assign(new Error('HTTP '+response.status),{response});
        let body=response;
        if(response.body) {
          let loaded=0;
          const total=Number(response.headers.get('content-length')) || 0;
          body=new Response(response.body.pipeThrough(new TransformStream<Uint8Array,Uint8Array>({
            transform(chunk,stream) {
              clearTimeout(timer);
              timer=arm();
              loaded+=chunk.byteLength;
              onProgress?.(new ProgressEvent('progress',{loaded,total,lengthComputable:total>0}));
              stream.enqueue(chunk);
            }
          })));
        }
        const buffer = await body.arrayBuffer();
        return loader.parseAsync(buffer, new URL('.',url).href);
      } finally { clearTimeout(timer); }
    },
  },source);
}
