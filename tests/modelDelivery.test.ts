import { afterEach, describe, expect, it, vi } from 'vitest';
import type { GLTF, GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { loadModel } from '../src/core/ModelAsset';

const source = 'https://example.test/WildArk/assets/Viaduct-test.glb';
const http = (status: number) => Object.assign(new Error('HTTP '+status), {
  response: new Response(null, {status}),
});

describe('model delivery after a connection interruption', () => {
  afterEach(() => { vi.useRealTimers(); });

  it('waits and retries the same URL with the same progress callback', async () => {
    vi.useFakeTimers();
    const result = {} as GLTF;
    const progress = vi.fn();
    const loadAsync = vi.fn<GLTFLoader['loadAsync']>()
      .mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValue(result);
    const pending = loadModel({loadAsync}, source, progress);
    await vi.advanceTimersByTimeAsync(499);
    expect(loadAsync).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    await expect(pending).resolves.toBe(result);
    expect(loadAsync.mock.calls).toEqual([[source,progress], [source,progress]]);
  });

  it.each([408,429,503])('stops after the second HTTP %i and returns control to the fallback', async status => {
    vi.useFakeTimers();
    const error = http(status);
    const loadAsync = vi.fn<GLTFLoader['loadAsync']>().mockRejectedValue(error);
    const pending = expect(loadModel({loadAsync}, source)).rejects.toBe(error);
    await vi.runAllTimersAsync();
    await pending;
    expect(loadAsync).toHaveBeenCalledTimes(2);
  });

  it('does not refetch a missing or malformed file or unpack an offline blob twice', async () => {
    const blob = vi.fn(async () => 'blob:embedded');
    for (const [asset, error] of [
      [source,http(404)], [source,new SyntaxError('bad glTF')], [blob,new TypeError('broken blob')],
    ] as const) {
      const loadAsync = vi.fn<GLTFLoader['loadAsync']>().mockRejectedValue(error);
      await expect(loadModel({loadAsync},asset)).rejects.toBe(error);
      expect(loadAsync).toHaveBeenCalledTimes(1);
    }
    expect(blob).toHaveBeenCalledOnce();
  });
});
