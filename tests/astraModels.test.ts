import * as THREE from 'three';
import { describe, it, expect, vi } from 'vitest';
import { astraModels } from '../src/visuals/AstraModels';

function asset() {
  const scene = new THREE.Group();
  const skin = new THREE.SkinnedMesh(new THREE.BufferGeometry(),new THREE.MeshBasicMaterial());
  const bone = new THREE.Bone();
  skin.add(bone);
  skin.bind(new THREE.Skeleton([bone]));
  scene.add(skin);
  return { scene,animations:[] };
}

describe('Astra model sharing', () => {
  it('decodes once and keeps the encounter and player poses independent', async () => {
    const bind = asset();
    const fetch = vi.fn(async () => bind);
    const copy = astraModels(fetch);
    expect(fetch).not.toHaveBeenCalled();
    const skins = (await Promise.all([copy(),copy()])).map(a =>
      a.scene.children[0] as THREE.SkinnedMesh<THREE.BufferGeometry,THREE.MeshBasicMaterial>);
    const [npc,player] = skins;
    expect(fetch).toHaveBeenCalledOnce();
    expect(player.geometry).toBe(npc.geometry);
    expect(player.material).not.toBe(npc.material);
    npc.skeleton.bones[0].rotation.x = .42;
    expect(player.skeleton.bones[0].rotation.x).toBeCloseTo(0,10);
    expect(npc.skeleton.bones[0].parent).toBe(npc);
    expect((bind.scene.children[0] as THREE.SkinnedMesh).skeleton.bones[0].rotation.x).toBeCloseTo(0,10);
  });

  it('forwards progress on a shared load and retries after failure', async () => {
    const report = vi.fn();
    const copy = astraModels(vi.fn(async (notify:(event:ProgressEvent)=>void) => {
      await Promise.resolve();
      notify({loaded:10,total:12} as ProgressEvent);
      return asset();
    }).mockRejectedValueOnce(new Error('network')));
    await expect(copy(report)).rejects.toThrow('network');
    await Promise.all([copy(),copy(report)]);
    expect(report).toHaveBeenCalledOnce();
    expect(report).toHaveBeenCalledWith({loaded:10,total:12});
  });
});
