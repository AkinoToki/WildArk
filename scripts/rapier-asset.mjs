// Rapier compat normally passes a decoded base64 buffer to wasm-bindgen.
// Its initializer also accepts a URL, enabling streaming and browser caching.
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
      const source = Buffer.from(match[2],'base64');
      const ref = this.emitFile({type:'asset',name:'rapier.wasm',source});
      return code.replace(embedded,'import.meta.ROLLUP_FILE_URL_' + ref);
    },
  };
}
