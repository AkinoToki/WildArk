import { afterEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';

describe('deferred VFX data textures', () => {
  afterEach(() => { vi.restoreAllMocks(); vi.resetModules(); });

  it('loads once on demand, tiles only noise, and fades every receiver in together', async () => {
    const load = vi.spyOn(THREE.TextureLoader.prototype,'loadAsync').mockImplementation(async () => new THREE.Texture());
    const { vfxMasks: m, prepareVfxMasks, updateVfxMasks } = await import('../src/visuals/VfxMasks');
    const receiver = { ...m };
    expect(load).not.toHaveBeenCalled();
    updateVfxMasks(1);
    expect(m.uMasksReady.value).toBe(0);
    await Promise.all([prepareVfxMasks(),prepareVfxMasks()]);
    expect(load).toHaveBeenCalledTimes(4);
    for (const {value: t} of [m.uFbm,m.uVoronoi,m.uSoft,m.uStreak]) {
      expect(t?.colorSpace).toBe(THREE.NoColorSpace);
      const wrap = t === m.uFbm.value || t === m.uVoronoi.value ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
      expect(t?.wrapS).toBe(wrap);
      expect(t?.wrapT).toBe(wrap);
    }
    updateVfxMasks(.1);
    expect(receiver.uMasksReady.value).toBeCloseTo(.5);
    updateVfxMasks(1);
    expect(receiver.uMasksReady.value).toBe(1);
  });

  it('releases partial sets and keeps the analytic fallback if decoding fails', async () => {
    vi.spyOn(THREE.TextureLoader.prototype,'loadAsync')
      .mockImplementation(async () => new THREE.Texture()).mockRejectedValueOnce(new Error('mask unavailable'));
    const dispose = vi.spyOn(THREE.Texture.prototype,'dispose');
    vi.spyOn(console,'warn').mockImplementation(() => {});
    const { vfxMasks: m, prepareVfxMasks, updateVfxMasks } = await import('../src/visuals/VfxMasks');
    await prepareVfxMasks();
    updateVfxMasks(1);
    expect(m.uMasksReady.value).toBe(0);
    expect(m.uSoft.value).toBeNull();
    expect(dispose).toHaveBeenCalledTimes(3);
  });
});
