import { beforeEach, afterEach, describe, it, expect, vi } from 'vitest';
import * as THREE from 'three';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { PlayerController } from '../src/player/PlayerController';
import { EnergyCircuit } from '../src/arts/EnergyCircuit';
import { SoundSynth } from '../src/core/SoundSynth';
import type { InputSnapshot } from '../src/core/InputManager';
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
  physics.addStaticBox(new THREE.Vector3(0,-.5,0),new THREE.Vector3(10,.5,10),new THREE.Group(),'ground');
  physics.world.updateSceneQueries();
  const sound = new SoundSynth();
  sound.enabled = false;
  player = new PlayerController(scene,new THREE.PerspectiveCamera(),physics,new EnergyCircuit(),sound);
  player.position.set(0,0,0);
  rig = new RabbitRig(player,await loadRabbit());
});

afterEach(() => physics.world.free());

function advance(input: Partial<InputSnapshot> = {}, frames = 1) {
  const state = { moveX:0, moveZ:0, mouseDX:0, mouseDY:0, selectSlot:null, ...input } as InputSnapshot;
  for (let frame = 0; frame < frames; frame++) {
    player.update(1/60,state,false);
    rig.update(1/60);
  }
}

function bone(name: string) {
  const skin = player.group.getObjectByName('WA_Rabbit') as THREE.SkinnedMesh;
  return skin.skeleton.getBoneByName('mixamorig'+name)!;
}

function height(name: string) {
  return bone(name).getWorldPosition(new THREE.Vector3()).y - player.position.y;
}

describe('Rabbit movement transitions on the Web rig', () => {
  it('follows a nearby camera heading, then relaxes when the view orbits behind', () => {
    advance({},24);
    const head = () => bone('Head').getWorldQuaternion(new THREE.Quaternion());
    const rest = head();
    advance({mouseDX:-18},20);
    expect(head().angleTo(rest)).toBeGreaterThan(.35);
    advance({mouseDX:-19},48);
    advance({},30);
    expect(head().angleTo(rest)).toBeLessThan(.2);
    expect(player.group.rotation.y).toBe(0);
    expect(player.position.length()).toBeLessThan(.001);
  });

  it('loads the stance on a sprint stop and straightens once momentum dissipates', () => {
    advance({moveZ:-1,sprint:true},25);
    advance({},5);
    const compression = height('Hips');
    advance({},30);
    expect(height('Hips')-compression).toBeGreaterThan(.025);
  });

  it('absorbs a gliding touchdown more softly than a free fall', () => {
    const landing = (glide: boolean) => {
      advance({},30);
      advance({jumpPressed:true});
      advance({},28);
      if (glide) advance({jumpPressed:true});
      expect(player.locomotion).toBe(glide ? 'gliding' : 'airborne');
      for(let i=0;i<120 && player.locomotion!=='grounded';i++) advance();
      expect(player.locomotion).toBe('grounded');
      const touch = height('Hips');
      advance({},4);
      const compression = height('Hips');
      if (glide) expect(touch-compression).toBeLessThan(.04);
      advance({},28);
      return height('Hips')-compression;
    };
    const soft = landing(true);
    expect(soft).toBeGreaterThan(.01);
    expect(landing(false)).toBeGreaterThan(soft+.008);
  });

  it('reaches the wall with both hands and pushes down while cresting the edge', () => {
    physics.addStaticBox(new THREE.Vector3(0,3,-2),new THREE.Vector3(2,3,1),new THREE.Group(),'wall',['ClimbableWall']);
    physics.world.updateSceneQueries();
    advance({moveZ:-1},26);
    const fingers = ['LeftHandMiddle3','RightHandMiddle3'];
    for (let i=0;i<35;i++) {
      advance({moveZ:-1});
      expect(player.locomotion).toBe('climbing');
      for(const hand of fingers) {
        const z = bone(hand).getWorldPosition(new THREE.Vector3()).z;
        expect(Math.abs(z+1)).toBeLessThan(.09);
      }
    }
    for(let i=0;i<80 && !player.mantleProgress;i++) advance({moveZ:-1});
    expect(player.mantleProgress).toBeGreaterThan(0);
    const start = fingers.map(height);
    advance({moveZ:-1},8);
    fingers.forEach((hand,i) => expect(start[i]-height(hand)).toBeGreaterThan(.15));
  });
});
