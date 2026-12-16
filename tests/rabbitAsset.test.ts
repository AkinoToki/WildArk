import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { loadRabbit } from './helpers/loadRabbit';

describe('WildArk Rabbit Web GLB', () => {
  it('loads one skinned player and the embedded 2K unlit atlas', async () => {
    const { scene, parser } = await loadRabbit();
    const meshes = scene.getObjectsByProperty('isMesh', true);
    expect(meshes).toHaveLength(1);
    const [rabbit] = meshes;
    if (!(rabbit instanceof THREE.SkinnedMesh)) throw new Error('Missing player skin');
    expect(rabbit.name).toBe('WA_Rabbit');
    expect(rabbit.parent?.name).toBe('WA_Rig');
    expect(rabbit.geometry.index?.count).toBe(28600 * 3);
    expect(rabbit.geometry.attributes.position.count).toBe(20424);
    expect(rabbit.skeleton.bones).toHaveLength(100);
    expect(rabbit.skeleton.getBoneByName('mixamorigRightHand')).toBeInstanceOf(THREE.Bone);
    expect(rabbit.material).toBeInstanceOf(THREE.MeshBasicMaterial);
    expect(rabbit.material.side).toBe(THREE.DoubleSide);
    expect(rabbit.material.map.colorSpace).toBe(THREE.SRGBColorSpace);

    // Read width and height from the actual PNG's IHDR without a DOM.
    const [image] = parser.json.images;
    expect(image.mimeType).toBe('image/png');
    const png = new DataView(await parser.loadBufferView(image.bufferView));
    expect([png.getUint32(16), png.getUint32(20)]).toEqual([2048, 2048]);
  });

  it('binds the supplied defeat clip to the full rig without moving another instance', async () => {
    const { scene, animations } = await loadRabbit();
    const other = await loadRabbit();
    const [clip] = animations;
    expect(clip.name).toBe('Defeated_WildArk');
    expect(clip.duration).toBeCloseTo(202 / 30, 5);
    expect(clip.tracks).toHaveLength(300);
    const hips = scene.getObjectByName('mixamorigHips')!;
    const rest = hips.position.clone();
    const mixer = new THREE.AnimationMixer(scene);
    mixer.clipAction(clip).play();
    mixer.update(1.5);
    expect(hips.position.distanceTo(rest)).toBeGreaterThan(.01);
    expect(other.scene.getObjectByName('mixamorigHips')!.position).toEqual(rest);
    mixer.stopAllAction();
    expect(hips.position).toEqual(rest);
  });
});
