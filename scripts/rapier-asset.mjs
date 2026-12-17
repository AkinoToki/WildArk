import { gzipSync } from 'node:zlib';

// Serialized into the web build. wasm-bindgen awaits the response and uses
// instantiateStreaming when it has the WASM MIME type. Read the body once.
export async function wasmResponse(url, gunzip) {
  const res = await fetch(url);
  if (!res.ok) throw new Error('Rapier download failed (HTTP ' + res.status + ')');
  const body = res.body && typeof DecompressionStream === 'function'
    ? res.body.pipeThrough(new DecompressionStream('gzip'))
    : gunzip(new Uint8Array(await res.arrayBuffer()));
  return new Response(body, {headers: {'Content-Type':'application/wasm'}});
}

// Keep the package's self-contained form for development and file:// builds.
export function rapierAsset() {
  return {
    name: 'wildark-rapier-wasm',
    apply: 'build',
    transform(code,id) {
      if (!id.endsWith('/@dimforge/rapier3d-compat/rapier.es.js')) return;
      const embedded = /\b[\w$]+\.toByteArray\((['"])(AGFzbQEAAA[A-Za-z0-9+/=]{100000,})\1\)\.buffer/;
      const match = code.match(embedded);
      if (!match) {
        this.warn('Rapier packaging changed. Keeping its built-in WASM.');
        return;
      }
      // .bin avoids servers treating the stored gzip payload as HTTP encoding.
      const source = gzipSync(Buffer.from(match[2],'base64'), {level:9});
      const ref = this.emitFile({type:'asset',name:'rapier.wasm.bin',source});
      const loader = `(${wasmResponse})(import.meta.ROLLUP_FILE_URL_${ref}, wildArkGunzip)`;
      return "import { gunzipSync as wildArkGunzip } from 'three/addons/libs/fflate.module.js';\n" +
        code.replace(embedded, () => loader);
    },
  };
}
