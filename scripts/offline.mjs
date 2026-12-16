// Produce an optional file:// build. Vite's regular Pages output stays cacheable.
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';

// Keep the module ordinary JavaScript. Compress just the binary resources
// that dominate the file:// version, leaving the regular Pages build alone.
async function readOfflineAsset(encoded, mime) {
  if (!globalThis.DecompressionStream) {
    document.querySelector('#app').textContent = '请使用新版 Chrome、Edge、Firefox 或 Safari 打开离线版。';
    throw new Error('Offline asset loading needs DecompressionStream');
  }
  const raw = atob(encoded);
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  const blob = await new Response(stream).blob();
  // Rapier compat expects base64, while GLTFLoader accepts a data URL.
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error);
    reader.onload = () => {
      const url = reader.result;
      resolve(mime ? url : url.slice(url.indexOf(',') + 1));
    };
    reader.readAsDataURL(blob.slice(0, blob.size, mime));
  });
}

// With base './', Vite resolves ?url imports against the JS chunk. An inline
// module would resolve them against the HTML instead. Fail on missing models.
async function inlineAssets(code, entry) {
  const assets = [];
  function pack(bytes, mime) {
    const data = gzipSync(bytes, { level: 9 }).toString('base64');
    const i = assets.push(`readOfflineAsset('${data}','${mime}')`) - 1;
    return `waAssets[${i}]`;
  }
  // Match only the WebAssembly v1 signature in a large standalone string.
  // A change to Rapier bundling can leave it embedded verbatim, still valid.
  code = code.replace(/(['"])(AGFzbQEAAA[A-Za-z0-9+/=]{100000,})\1/g,
    (_, _quote, data) => pack(Buffer.from(data, 'base64'), ''));
  const refs = /\bnew URL\(\s*(['"])([\w.-]+\.glb)\1\s*,\s*import\.meta\.url\s*\)\.href/g;
  const models = new Map();
  for (const [, , file] of code.matchAll(refs)) {
    if (models.has(file)) continue;
    models.set(file, pack(await readFile(new URL(file, entry)), 'model/gltf-binary'));
  }
  for (const file of await readdir(new URL('.', entry))) {
    if (file.endsWith('.glb') && !models.has(file)) throw new Error('Unresolved offline model: ' + file);
  }
  const module = code.replace(refs, (_, _quote, file) => models.get(file));
  return `${readOfflineAsset}\nconst waAssets = await Promise.all([${assets.join(',')}]);\n${module}`;
}

const dir = new URL('../dist/', import.meta.url);
let html = await readFile(new URL('index.html', dir), 'utf8');
for (const [pattern, tag] of [
  [/<link rel="stylesheet"[^>]* href="([^"]+)">/g, 'style'],
  [/<script type="module"[^>]* src="([^"]+)"><\/script>/g, 'script'],
]) {
  const [asset] = html.matchAll(pattern);
  if (!asset) throw new Error('Missing Vite ' + tag + ' asset');
  const entry = new URL(asset[1], dir);
  let source = await readFile(entry, 'utf8');
  if (tag === 'script') source = await inlineAssets(source, entry);
  const open = tag === 'script' ? '<script type="module">' : '<style>';
  html = html.replace(asset[0], () => open + source.replace(/<\/script/gi, '<\\/script') + '</' + tag + '>');
}
if (/<(?:link rel="(?:stylesheet|modulepreload)"|script[^>]+src=)/.test(html)) {
  throw new Error('Offline build requires a single JS and CSS entry.');
}
await writeFile(new URL('WildArk.html', dir), html);
