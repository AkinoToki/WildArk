import { beforeEach, afterEach, describe, it, expect, vi } from 'vitest';
import * as THREE from 'three';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { PlayerController } from '../src/player/PlayerController';
import { EnergyCircuit } from '../src/arts/EnergyCircuit';
import { SoundSynth } from '../src/core/SoundSynth';
import { RabbitRig } from '../src/visuals/RabbitRig';
import { loadRabbit } from './helpers/loadRabbit';

let player: PlayerController;
let rig: RabbitRig;
let physics: PhysicsWorld;

beforeEach(async () => {
  const scene = new THREE.Scene();
  physics = new PhysicsWorld(scene, {
    onFloatingNumber: vi.fn(), onReactionLog: vi.fn(), onSound: vi.fn(), onSpRefill: vi.fn(),
  });
  await physics.init();
  const sound = new SoundSynth();
  sound.enabled = false;
  player = new PlayerController(scene,new THREE.PerspectiveCamera(),physics,new EnergyCircuit(),sound);
  player.position.set(0,0,0);
  player.group.position.copy(player.position);
  rig = new RabbitRig(player,await loadRabbit());
});

afterEach(() => physics.world.free());

// Sample the final skinned mesh, independently of the sparse hull used by the rig.
function contacts(normal: THREE.Vector3) {
  player.group.updateMatrixWorld(true);
  const skin = player.group.getObjectByName('WA_Rabbit') as THREE.SkinnedMesh;
  const bind = skin.geometry.attributes.position;
  const point = new THREE.Vector3();
  const low = [Infinity,Infinity,Infinity,Infinity];
  for (let i = 0; i < bind.count; ++i) {
    if (bind.getY(i) > .03) continue;
    const slot = (bind.getX(i)>0 ? 0 : 2) + (bind.getZ(i) > .075 ? 1 : 0);
    const height = skin.getVertexPosition(i,point).applyMatrix4(skin.matrixWorld).dot(normal);
    low[slot] = Math.min(low[slot],height);
  }
  return low;
}

function ramp() {
  const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1,0,0),Math.asin(4.4/18));
  const normal = new THREE.Vector3(0,1,0).applyQuaternion(q);
  physics.addStaticBox(normal.clone().multiplyScalar(-.5),new THREE.Vector3(4,.5,4),new THREE.Group(),'ramp',[],q);
  physics.world.updateSceneQueries();
  return normal;
}

describe('Rabbit boot contacts', () => {
  it('aligns both heels and toes with the Z-03 slope in all four directions', () => {
    const normal = ramp();
    for (const yaw of [0, Math.PI/2, -Math.PI/2, Math.PI]) {
      player.group.rotation.y = player.yaw = yaw;
      for(let i=0; i<36; i++) rig.update(1/60);
      for (const h of contacts(normal)) {
        expect(h).toBeGreaterThanOrEqual(0);
        expect(h).toBeLessThan(.004);
      }
      const ferrule = player.staffGroup.localToWorld(new THREE.Vector3(0,-1.102,0));
      expect(ferrule.dot(normal)).toBeGreaterThan(.009);
    }
  });

  it.each(['grounded','crouching'] as const)('clears the slope in a %s stride without moving the controller', (state) => {
    const normal = ramp();
    player.locomotion = state;
    player.velocity.z = state === 'grounded' ? -9 : -3;
    for (let i=0; i<36; i++) {
      rig.update(1/60);
      const low = Math.min(...contacts(normal));
      expect(low).toBeGreaterThan(0);
      expect(low).toBeLessThan(.004);
    }
    expect(player.position.length()).toBe(0);
    expect(player.group.position.length()).toBe(0);
  });

  it('does not reach below a platform when only one boot has ground beneath it', () => {
    physics.addStaticBox(new THREE.Vector3(2,-.5,0),new THREE.Vector3(2,.5,4),new THREE.Group(),'ledge');
    physics.world.updateSceneQueries();
    for(let i=0; i<36; i++) rig.update(1/60);
    for (const h of contacts(new THREE.Vector3(0,1,0))) {
      expect(h).toBeGreaterThanOrEqual(0);
      expect(h).toBeLessThan(.004);
    }
  });
});
