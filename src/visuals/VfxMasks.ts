import * as THREE from 'three';
import fbm from '../assets/vfx/vfx_noise_fbm.webp?url';
import voronoi from '../assets/vfx/vfx_noise_voronoi.webp?url';
import soft from '../assets/vfx/vfx_particle_soft.webp?url';
import streak from '../assets/vfx/vfx_spark_streak.webp?url';

const source = [fbm, voronoi, soft, streak];
const slots = source.map(() => ({ value: null as THREE.Texture | null }));

/** Shared for all effects and arena resets. Bind the four images atomically
 * so a missing map never draws a particle's rectangular backing card. */
export const vfxMasks = {
  uFbm: slots[0], uVoronoi: slots[1], uSoft: slots[2], uStreak: slots[3],
  uMasksReady: { value: 0 },
};

let loading: Promise<void> | undefined;
export function prepareVfxMasks() {
  if (loading) return loading;
  const loader = new THREE.TextureLoader();
  loading = Promise.allSettled(source.map(url => loader.loadAsync(url))).then(results => {
    if (results.some(r => r.status === 'rejected')) {
      for (const r of results) if (r.status === 'fulfilled') r.value.dispose();
      console.warn('Using analytic effects without VFX masks.');
      return;
    }
    results.forEach((r,i) => {
      if (r.status !== 'fulfilled') return;
      const texture = r.value;
      texture.colorSpace = THREE.NoColorSpace;
      if (i < 2) texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
      slots[i].value = texture;
    });
  });
  return loading;
}

export function updateVfxMasks(dt: number) {
  const ready = vfxMasks.uMasksReady;
  if (slots[0].value && ready.value < 1) ready.value = Math.min(1,ready.value + 5*dt);
}
