import { mkdtemp, writeFile, mkdir, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { it, expect, afterEach, vi } from 'vitest';
import { releaseManifest, verify } from '../scripts/release-check.mjs';

let dir;
async function sample() {
  dir = await mkdtemp(join(tmpdir(), 'wildark-release-'));
  await mkdir(join(dir,'assets'));
  await writeFile(join(dir,'index.html'), '<script type="module" src="./assets/main.js"></script>');
  await writeFile(join(dir,'assets/main.js'), 'new URL("operator.glb",import.meta.url);import("./vfx.js")');
  await writeFile(join(dir,'assets/vfx.js'), 'export default 0');
  await writeFile(join(dir,'assets/operator.glb'), new Uint8Array([0,1,2,255]));
  await releaseManifest().writeBundle({dir});
}
afterEach(async () => {
  vi.unstubAllGlobals();
  if (dir) await rm(dir,{recursive:true,force:true});
});
it('fails closed on a missing model or a silently modified lazy module', async () => {
  await sample();
  expect(await verify(dir)).toBe(4);
  await writeFile(join(dir,'assets/vfx.js'), 'export default 1');
  await expect(verify(dir)).rejects.toThrow(/differs/);
  await rm(join(dir,'assets/operator.glb'));
  await expect(verify(dir)).rejects.toThrow(/operator.glb/);
});
it('validates the public entry, manifest and lazy bytes under the repository path', async () => {
  await sample();
  // The virtual site uses a local-only scheme even if the fetch stub is lost.
  const site = 'file:///WildArk';
  const seen = new Set();
  let stale = false;
  vi.stubGlobal('fetch',async url => {
    expect(url.protocol).toBe('file:');
    expect(url.pathname.startsWith('/WildArk/')).toBe(true);
    seen.add(url.pathname);
    const file = url.pathname.slice('/WildArk/'.length) || 'index.html';
    return new Response(stale && file === 'assets/vfx.js' ? 'old' : await readFile(join(dir,file)));
  });
  expect(await verify(dir,site)).toBe(4);
  expect(seen.size).toBe(5);
  expect(seen.has('/WildArk/')).toBe(true);
  stale = true;
  await expect(verify(dir,site+'/')).rejects.toThrow(/vfx.js/);
});

it('keeps the public title and diagnostic revision aligned with the release manifest', async () => {
  await sample();
  const {version} = JSON.parse(await readFile(join(dir,'release-manifest.json'),'utf8'));
  const html = await readFile(new URL('../index.html',import.meta.url),'utf8');
  const desk = await readFile(new URL('../src/ui/TitleDesk.ts',import.meta.url),'utf8');
  expect(html).toContain('<title>WildArk '+version+' ');
  expect(html).toContain("'WildArk "+version+" / '");
  expect(desk).toContain('class="wa-version">'+version+'</b>');
  expect(desk).toContain(version+' · 存档与恢复');
});
