// Produce an optional file:// build. Vite's regular Pages output stays cacheable.
import { readFile, readdir, writeFile } from 'node:fs/promises';

// With base './', Vite resolves ?url imports against the JS chunk. An inline
// module would resolve them against the HTML instead. Embed the original bytes
// only in the offline copy, and fail if a Vite change leaves a model behind.
async function inlineModels(code, entry) {
  const refs = /\bnew URL\(\s*(['"])([\w.-]+\.glb)\1\s*,\s*import\.meta\.url\s*\)\.href/g;
  const models = new Map();
  for (const [, , file] of code.matchAll(refs)) {
    if (models.has(file)) continue;
    const base64 = await readFile(new URL(file, entry), 'base64');
    models.set(file, JSON.stringify('data:model/gltf-binary;base64,' + base64));
  }
  for (const file of await readdir(new URL('.', entry))) {
    if (file.endsWith('.glb') && !models.has(file)) throw new Error('Unresolved offline model: ' + file);
  }
  return code.replace(refs, (_, _quote, file) => models.get(file));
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
  if (tag === 'script') source = await inlineModels(source, entry);
  const open = tag === 'script' ? '<script type="module">' : '<style>';
  html = html.replace(asset[0], () => open + source.replace(/<\/script/gi, '<\\/script') + '</' + tag + '>');
}
if (/<(?:link rel="(?:stylesheet|modulepreload)"|script[^>]+src=)/.test(html)) {
  throw new Error('Offline build requires a single JS and CSS entry.');
}
await writeFile(new URL('WildArk.html', dir), html);
