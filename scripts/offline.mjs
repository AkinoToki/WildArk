// Produce an optional file:// build. Vite's regular Pages output stays cacheable.
import { readFile, writeFile } from 'node:fs/promises';

const dir = new URL('../dist/', import.meta.url);
let html = await readFile(new URL('index.html', dir), 'utf8');
for (const [pattern, tag] of [
  [/<link rel="stylesheet"[^>]* href="([^"]+)">/g, 'style'],
  [/<script type="module"[^>]* src="([^"]+)"><\/script>/g, 'script'],
]) {
  const [asset] = html.matchAll(pattern);
  if (!asset) throw new Error('Missing Vite ' + tag + ' asset');
  const source = await readFile(new URL(asset[1], dir), 'utf8');
  const open = tag === 'script' ? '<script type="module">' : '<style>';
  html = html.replace(asset[0], () => open + source.replace(/<\/script/gi, '<\\/script') + '</' + tag + '>');
}
if (/<(?:link rel="(?:stylesheet|modulepreload)"|script[^>]+src=)/.test(html)) {
  throw new Error('Offline build requires a single JS and CSS entry.');
}
await writeFile(new URL('WildArk.html', dir), html);
