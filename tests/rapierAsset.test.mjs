import { readFileSync } from 'node:fs';
import { gzipSync, gunzipSync } from 'node:zlib';
import { gunzipSync as fallback } from 'three/addons/libs/fflate.module.js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { rapierAsset, wasmResponse } from '../scripts/rapier-asset.mjs';

afterEach(() => vi.unstubAllGlobals());

describe('Rapier web payload', () => {
  it('emits one lossless asset from the installed compat package', () => {
    const id = '/node_modules/@dimforge/rapier3d-compat/rapier.es.js';
    const code = readFileSync('.' + id, 'utf8');
    const raw = Buffer.from(code.match(/AGFzbQEAAA[A-Za-z0-9+/=]+/)[0], 'base64');
    const emitFile = vi.fn(() => 'test');
    const transformed = rapierAsset().transform.call({emitFile}, code, id);
    expect(emitFile).toHaveBeenCalledOnce();
    const [{name,source}] = emitFile.mock.calls[0];
    expect(name).toBe('rapier.wasm.bin');
    expect(source.length).toBeLessThan(raw.length / 2);
    expect(gunzipSync(source).equals(raw)).toBe(true);
    expect(transformed).toContain('import.meta.ROLLUP_FILE_URL_test');
    expect(transformed).not.toContain('AGFzbQEAAA');
  });

  it.each([true,false])('loads a compilable module with streaming support = %s', async streaming => {
    const module = Uint8Array.of(0,97,115,109,1,0,0,0);
    const request = vi.fn(async () => new Response(gzipSync(module)));
    const gunzip = vi.fn(fallback);
    vi.stubGlobal('fetch',request);
    if (!streaming) vi.stubGlobal('DecompressionStream',undefined);
    const response = await wasmResponse('rapier.wasm.bin',gunzip);
    expect(response.headers.get('Content-Type')).toBe('application/wasm');
    await WebAssembly.compileStreaming(response);
    expect(request).toHaveBeenCalledOnce();
    expect(gunzip).toHaveBeenCalledTimes(streaming ? 0 : 1);
  });

  it('surfaces network errors without trying to inflate an HTML error page', async () => {
    vi.stubGlobal('fetch',async () => new Response('missing',{status:404}));
    await expect(wasmResponse('missing.bin',fallback)).rejects.toThrow('HTTP 404');
  });
});
