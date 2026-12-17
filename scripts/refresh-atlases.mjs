// Optional authoring step, only when a GLB's embedded PNG changes.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { atlasPath, readCharacter } from './character-assets.mjs';

for (const actor of ['Rabbit','Astra']) {
  const name = 'WildArk-' + actor + '-Web';
  const glb = readFileSync(new URL('../src/assets/characters/wildark-' + actor.toLowerCase() +
    '/Web/' + name + '.glb',import.meta.url));
  const { png } = readCharacter(glb);
  const atlas = execFileSync('magick', ['png:-', '-define', 'webp:method=5',
    '-define', 'webp:use-sharp-yuv=true', '-quality', actor === 'Rabbit' ? '88' : '91', 'webp:-'],
    { input:png, maxBuffer:16e6 });
  const path = atlasPath(glb,name);
  writeFileSync(path,atlas);
  console.log(path.pathname, atlas.byteLength);
}
