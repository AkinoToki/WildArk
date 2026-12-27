// Web assets only. Never load the verification manifest at game runtime.
import { createHash } from 'node:crypto';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join, posix, relative } from 'node:path';
import { pathToFileURL } from 'node:url';

const manifest = 'release-manifest.json';
const hash = bytes => createHash('sha256').update(bytes).digest('hex');

export async function inventory(root, commit='local') {
  const files = (await readdir(root, { recursive:true, withFileTypes:true }))
    .filter(f => f.isFile() && f.name !== manifest)
    .map(f => relative(root,join(f.parentPath, f.name)).replaceAll('\\','/')).sort();
  const entries = [];
  if (!files.includes('index.html')) throw Error('Missing web index.html');
  for (const file of files) {
    const bytes = await readFile(join(root,file));
    if (!bytes.length) throw Error('Empty web asset '+file);
    entries.push({file, bytes:bytes.length, sha256:hash(bytes)});
    if (/\.(?:html|js|css)$/.test(file)) {
      const text = bytes.toString('utf8');
      if (file === 'index.html' && !/<script type="module"[^>]* src="\.\/assets\/[^"]+\.js"/.test(text))
        throw Error('Missing page entry');
      // Vite emits quoted relative URLs for imports, models, dependency maps and WASM.
      const imports = text.matchAll(/["'](\.\/[\w./-]+\.(?:js|css))["']/g);
      const assets = text.matchAll(/new URL\(\s*["']([\w./-]+\.(?:bin|webp|glb))["']\s*,\s*import\.meta\.url/g);
      for (const [,ref] of [...imports,...assets]) {
        if (!files.includes(posix.join(posix.dirname(file),ref))) throw Error('Unresolved '+ref+' in '+file);
      }
    }
  }
  return {version:'R40.1', commit, entries};
}

export function releaseManifest() {
  return {
    name: 'wildark-release-inventory',
    apply: 'build',
    async writeBundle({dir}) {
      const report = await inventory(dir,process.env.GITHUB_SHA || 'local');
      await writeFile(join(dir,manifest), JSON.stringify(report,null,2)+'\n');
    },
  };
}

export async function verify(root, site) {
  const bytes = await readFile(join(root,manifest));
  const report = JSON.parse(bytes);
  if (process.env.GITHUB_SHA && report.commit !== process.env.GITHUB_SHA) throw Error('Commit mismatch');
  if (!site) {
    const current = await inventory(root,report.commit);
    if (JSON.stringify(current) !== JSON.stringify(report)) throw Error('Local release differs from manifest');
  } else {
    const base = new URL(site.endsWith('/') ? site : site + '/');
    const pending = [{file:manifest,sha256:hash(bytes)}, ...report.entries];
    async function worker() {
      while (pending.length) {
        const {file, sha256} = pending.shift();
        const target = new URL(file === 'index.html' ? '' : file,base);
        const response = await fetch(target,{signal:AbortSignal.timeout(30000),cache:'no-store'});
        if (!response.ok || hash(new Uint8Array(await response.arrayBuffer())) !== sha256)
          throw Error('Published page mismatch for '+file+' (HTTP '+response.status+')');
      }
    }
    await Promise.all(Array.from({length:4},worker));
  }
  return report.entries.length;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const [, , root, site] = process.argv;
  if (!root) throw Error('Expected web build directory and optional Pages URL');
  console.log('Release verified',await verify(root,site),'files plus manifest');
}
