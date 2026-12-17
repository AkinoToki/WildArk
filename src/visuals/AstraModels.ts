import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { Group, SkinnedMesh } from 'three';

type Asset = Pick<GLTF, 'scene'|'animations'>;
type Progress = (event: ProgressEvent) => void;

/** Keep the bind pose pristine. Battle and playable Astra share the decoded
 * textures, geometry and clips, but own their skeletons, mixers and lighting. */
export function astraModels(load: (progress: Progress) => Promise<Asset>) {
  let source: Promise<Asset> | undefined;
  const listeners = new Set<Progress>();
  return async (progress?: Progress): Promise<Asset> => {
    if (progress) listeners.add(progress);
    try {
      source ??= load(e => listeners.forEach(fn => fn(e))).catch(error => {
        source = undefined;
        throw error;
      });
      const asset = await source;
      const scene = clone(asset.scene) as Group;
      scene.traverse(child => {
        if (child instanceof SkinnedMesh) {
          child.material = Array.isArray(child.material) ? child.material.map(m => m.clone()) : child.material.clone();
        }
      });
      return {scene,animations:asset.animations};
    } finally {
      if (progress) listeners.delete(progress);
    }
  };
}
