import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { flareRelease } from '../src/combat/AstraBrain';
import { AstraRegalia } from '../src/visuals/AstraRegalia';
import { AstraRig } from '../src/visuals/AstraRig';

let rig: AstraRig, effects: AstraRegalia, skin: THREE.SkinnedMesh;
let stars: THREE.InstancedMesh, trails: THREE.Mesh, halo: THREE.Mesh;

beforeAll(async () => {
  const moduleName = 'node:fs/promises';
  const fs: { readFile(path: URL): Promise<Uint8Array> } = await import(moduleName);
  const url = new URL('../src/assets/characters/wildark-astra/Web/WildArk-Astra-Web.glb', import.meta.url);
  const bytes = new Uint8Array(await fs.readFile(url));
  const loader = new GLTFLoader().register(() => ({
    name: 'HeadlessTexture',
    loadTexture: async () => new THREE.Texture(),
  }));
  rig = new AstraRig(await loader.parseAsync(bytes.buffer, ''));
  effects = new AstraRegalia(rig.root);
  skin = rig.root.getObjectByName('WA_Astra') as THREE.SkinnedMesh;
  stars = rig.root.getObjectByName('Astra · Stars') as THREE.InstancedMesh;
  trails = rig.root.getObjectByName('Astra · Crystal trails') as THREE.Mesh;
  halo = rig.root.getObjectByName('Astra · Infinity') as THREE.Mesh;
});

beforeEach(() => {
  rig.reset();
  effects.reset();
  rig.root.position.set(-20, 3.5, 21);
  rig.root.rotation.y = .89;
});

function starPosition(i: number) {
  const matrix = new THREE.Matrix4();
  stars.getMatrixAt(i, matrix);
  return stars.localToWorld(new THREE.Vector3().setFromMatrixPosition(matrix));
}

// Measure the actual animated geometry independently of the socket offsets.
function distalVertex(name: string) {
  const bone = skin.skeleton.getBoneByName('WA_Crystal_' + name + '_02')!;
  const index = skin.skeleton.bones.indexOf(bone);
  const { skinIndex, skinWeight } = skin.geometry.attributes;
  const point = new THREE.Vector3(), tip = new THREE.Vector3();
  for (let i = 0; i < skinIndex.count; i++) {
    if (skinIndex.getX(i) !== index || skinWeight.getX(i) < .95) continue;
    bone.worldToLocal(skin.localToWorld(skin.getVertexPosition(i, point)));
    if (point.y > tip.y) tip.copy(point);
  }
  expect(tip.y).toBeGreaterThan(.2);
  return bone.localToWorld(tip);
}

describe('Astra crystal regalia', () => {
  it('tracks the four distal vertices through Boss_Flare without changing the authored skeleton', () => {
    for (const time of [.25, flareRelease]) {
      rig.update(time === .25 ? .25 : time-.25, 'Boss_Flare', 0);
      rig.root.updateMatrixWorld(true);
      const pose = skin.skeleton.bones.map(b => b.matrixWorld.clone());
      const points = ['OuterL', 'InnerL', 'OuterR', 'InnerR'].map(distalVertex);
      effects.update(1/60, 2, time, false, true);
      expect(stars.count).toBe(4);
      expect(trails.visible).toBe(true);
      expect(halo.visible).toBe(false);
      points.forEach((p, i) => expect(starPosition(i).distanceTo(p)).toBeLessThan(.001));
      rig.root.updateMatrixWorld(true);
      skin.skeleton.bones.forEach((bone, i) => expect(bone.matrixWorld.equals(pose[i])).toBe(true));
    }
  });

  it('retains the rotating infinity and four tip markers on low FX, then cancels all charge on control', () => {
    effects.update(.5, 3, 0, false, false);
    expect(halo.visible && stars.visible).toBe(true);
    expect(stars.count).toBeGreaterThan(4);
    const angle = halo.rotation.z;
    expect(trails.visible).toBe(false);
    effects.update(.1, 3, 0, false, true);
    expect(halo.rotation.z).not.toBe(angle);
    expect(trails.visible).toBe(true);
    expect(rig.root.getObjectsByProperty('isLight', true)).toHaveLength(0);
    effects.update(.01, 3, flareRelease, true, true);
    expect([stars, trails, halo].every(mesh => !mesh.visible)).toBe(true);
    effects.update(.1, 2, 0, false, true);
    expect(stars.count).toBe(0);
    expect(trails.visible).toBe(false);
  });

  it('keeps prior world positions in the wakes but restarts at the tips after teleporting', () => {
    effects.update(.5, 3, 0, false, true);
    const positions = trails.geometry.getAttribute('position');
    const start = positions.getX(4);
    rig.root.translateX(.25);
    effects.update(.016, 3, 0, false, true);
    expect(positions.getX(4)).toBeLessThan(start - .01);
    rig.root.translateX(30);
    effects.update(.016, 3, 0, false, true);
    expect(positions.getX(4)).toBeCloseTo(start);
  });

  it('collapses, scatters and recycles one world-space batch even with the rig removed', () => {
    const scene = new THREE.Scene();
    const center = new THREE.Vector3(-21, 2, 20);
    effects.defeat(scene, center, true);
    const count = stars.count;
    expect(stars.parent).toBe(scene);
    rig.root.position.set(0, 0, 0);
    effects.tickDefeat(.25);
    expect(starPosition(3).distanceTo(center)).toBeLessThan(.001);
    effects.tickDefeat(.8);
    expect(starPosition(3).distanceTo(center)).toBeGreaterThan(1);
    effects.tickDefeat(1.6);
    expect(scene.children).toHaveLength(0);
    expect(stars.parent).toBe(rig.root);
    expect(stars.visible).toBe(false);
    effects.defeat(scene, center, false);
    expect(stars.count).toBeLessThan(count);
    effects.reset();
    effects.tickDefeat(.05);
    expect(scene.children).toHaveLength(0);
    expect(stars.position.length()).toBe(0);
    expect(stars.visible).toBe(false);
  });
});
