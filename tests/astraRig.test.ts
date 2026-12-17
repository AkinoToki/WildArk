import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { EnergyCircuit } from '../src/arts/EnergyCircuit';
import { SoundSynth } from '../src/core/SoundSynth';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { PlayerController } from '../src/player/PlayerController';
import { AstraRig } from '../src/visuals/AstraRig';
import { RabbitRig } from '../src/visuals/RabbitRig';
import { loadRabbit } from './helpers/loadRabbit';

let asset: GLTF;
let rig: AstraRig;
let skin: THREE.SkinnedMesh;

beforeAll(async () => {
  const moduleName = 'node:fs/promises';
  const fs: { readFile(path: URL): Promise<Uint8Array> } = await import(moduleName);
  const url = new URL('../src/assets/characters/wildark-astra/Web/WildArk-Astra-Web.glb', import.meta.url);
  const bytes = new Uint8Array(await fs.readFile(url));
  // Exercise the shipped mesh, skin and animation tracks. Only image decoding needs a browser.
  const loader = new GLTFLoader().register(() => ({
    name: 'HeadlessTexture',
    loadTexture: async () => new THREE.Texture(),
  }));
  asset = await loader.parseAsync(bytes.buffer, '');
  rig = new AstraRig(asset);
  skin = rig.root.getObjectByName('WA_Astra') as THREE.SkinnedMesh;
});

beforeEach(() => rig.reset());

function point(name: string) {
  return skin.skeleton.getBoneByName(name)!.getWorldPosition(new THREE.Vector3());
}

describe('Web Astra rig', () => {
  it('retains the painted skin and its 93 bones, with the soles at the encounter origin', () => {
    expect(skin.material).toBeInstanceOf(THREE.MeshBasicMaterial);
    expect((skin.material as THREE.MeshBasicMaterial).side).toBe(THREE.DoubleSide);
    expect(skin.geometry.index!.count / 3).toBe(31499);
    expect(skin.skeleton.bones).toHaveLength(93);
    expect(rig.root.scale.toArray()).toEqual([1.76, 1.76, 1.76]);
    rig.root.updateMatrixWorld(true);
    const bounds = new THREE.Box3().setFromObject(skin, true);
    expect(bounds.min.y).toBeCloseTo(0, 3);
    expect(bounds.max.y).toBeGreaterThan(1.72);
    expect(bounds.max.y).toBeLessThan(1.77);
    expect(point('mixamorigLeftToeBase').z).toBeGreaterThan(point('mixamorigLeftFoot').z);
  });

  it('matches the standing player at the crown, shoulders and hips without counting ears or tuft', async () => {
    const scene = new THREE.Scene();
    const noop = () => {};
    const world = new PhysicsWorld(scene, {
      onFloatingNumber: noop, onReactionLog: noop, onSound: noop, onSpRefill: noop,
    });
    await world.init();
    try {
      world.addStaticBox(new THREE.Vector3(0,-.5,0), new THREE.Vector3(5,.5,5), new THREE.Group(), 'ground');
      world.world.updateSceneQueries();
      const player = new PlayerController(scene, new THREE.PerspectiveCamera(), world, new EnergyCircuit(), new SoundSynth());
      player.position.set(0,0,0);
      const rabbit = new RabbitRig(player, await loadRabbit());
      const other = player.group.getObjectByName('WA_Rabbit') as THREE.SkinnedMesh;
      function heights(mesh: THREE.SkinnedMesh) {
        const y = (name: string) => mesh.skeleton.getBoneByName('mixamorig'+name)!.getWorldPosition(new THREE.Vector3()).y;
        return [y('HeadTop_End'), (y('LeftShoulder') + y('RightShoulder')) / 2, y('Hips')];
      }
      for (let frame = 0; frame <= 120; frame++) {
        if (frame % 30 === 0) {
          const [crown, shoulder, hip] = heights(other);
          const [top, arms, pelvis] = heights(skin);
          expect(Math.abs(top - crown)).toBeLessThan(.01);
          expect(Math.abs(arms - shoulder)).toBeLessThan(.02);
          expect(Math.abs(pelvis - hip)).toBeLessThan(.02);
        }
        rabbit.update(1 / 60);
        rig.update(1 / 60, 'Idle', 0);
      }
    } finally {
      world.world.free();
    }
  });

  it.each(['Idle', 'Walk', 'Run', 'Strafe_L', 'Strafe_R'] as const)(
    'loops %s at the authored speed without translating the parent', clip => {
      const duration = THREE.AnimationClip.findByName(asset.animations, clip).duration;
      const bone = clip === 'Idle' ? 'mixamorigHead' : 'mixamorigRightFoot';
      rig.update(.25, clip, 0);
      const start = point(bone);
      rig.update(.18, clip, 0);
      const delta = point(bone).sub(start);
      if (clip === 'Idle') expect(delta.length()).toBeGreaterThan(.0005);
      if (clip === 'Walk' || clip === 'Run') expect(delta.z).toBeGreaterThan(.08);
      if (clip === 'Strafe_L') expect(delta.x).toBeGreaterThan(.18);
      if (clip === 'Strafe_R') expect(delta.x).toBeLessThan(-.18);
      rig.update(duration - .18, clip, 0);
      expect(point(bone).distanceTo(start)).toBeLessThan(1e-5);
      expect(rig.root.position.length()).toBe(0);
    },
  );

  it('opens both hands and all four crystals, holds the last flare frame and can replay', () => {
    const crystals = ['OuterL', 'InnerL', 'OuterR', 'InnerR'].map(side => 'WA_Crystal_' + side + '_02');
    const start = crystals.map(point);
    const left = point('mixamorigLeftHand'), right = point('mixamorigRightHand');
    rig.update(1.65, 'Boss_Flare', 0);
    const peak = point('mixamorigLeftHand');
    expect(peak.y - left.y).toBeGreaterThan(.25);
    expect(point('mixamorigRightHand').y - right.y).toBeGreaterThan(.20);
    crystals.forEach((name, i) => expect(point(name).distanceTo(start[i])).toBeGreaterThan(.01));
    rig.update(1.15, 'Boss_Flare', 0);
    const end = point('mixamorigLeftHand');
    expect(end.y).toBeLessThan(peak.y - .25);
    rig.update(1.65, 'Boss_Flare', 0);
    expect(point('mixamorigLeftHand').distanceTo(end)).toBeLessThan(1e-5);
    rig.update(.25, 'Idle', 0);
    rig.update(1.65, 'Boss_Flare', 0);
    expect(point('mixamorigLeftHand').distanceTo(peak)).toBeLessThan(1e-5);
  });

  it('interrupts a blend continuously, freezes at zero world time and resets in place', () => {
    rig.update(.06, 'Run', 0);
    const hand = point('mixamorigLeftHand');
    rig.update(.00001, 'Strafe_L', 0);
    const turning = point('mixamorigLeftHand');
    expect(turning.distanceTo(hand)).toBeLessThan(.001);
    rig.update(0, 'Idle', 1);
    expect(point('mixamorigLeftHand').distanceTo(turning)).toBe(0);
    rig.reset();
    const idle = point('mixamorigLeftHand');
    expect(idle.distanceTo(turning)).toBeGreaterThan(.01);
    rig.update(1.65, 'Boss_Flare', 0);
    rig.reset();
    expect(point('mixamorigLeftHand').distanceTo(idle)).toBeLessThan(1e-5);
    expect(rig.root.getObjectsByProperty('isSkinnedMesh', true)).toEqual([skin]);
  });
});

it.each([.85,1.35])('samples the same crystal tips and hands on the release frame at %sx', speed => {
  const joints = ['WA_Crystal_OuterL_02','WA_Crystal_InnerR_02','mixamorigLeftHand','mixamorigRightHand'];
  rig.update(1.65, 'Boss_Flare', 0);
  const reference = joints.map(point);
  rig.reset();
  for (let i = 1; i <= 60; i++) {
    rig.update(1.65 / (speed * 60), 'Boss_Flare', 0, undefined, 1.65 * i / 60);
  }
  joints.forEach((name, i) => expect(point(name).distanceTo(reference[i])).toBeLessThan(1e-5));
});
