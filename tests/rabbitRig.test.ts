import { beforeEach, afterEach, describe, it, expect, vi } from 'vitest';
import * as THREE from 'three';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { PlayerController } from '../src/player/PlayerController';
import { EnergyCircuit, PHASE_CONFIGS, PHASE_ORDER } from '../src/arts/EnergyCircuit';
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

function skin() {
  return player.group.getObjectByName('WA_Rabbit') as THREE.SkinnedMesh;
}

function silhouette() {
  player.group.updateMatrixWorld(true);
  // Precise mode evaluates the actual skin, including ear tips and hair.
  const box = new THREE.Box3().setFromObject(skin(),true);
  if (player.staffGroup.visible) box.expandByObject(player.staffGroup,true);
  return box;
}

describe('Rabbit rig with controller input', () => {
  it('grounds one visible skin, breathes at rest and walks in the controller frame', () => {
    advance({},24);
    const visible: THREE.Mesh[] = [];
    player.group.traverseVisible(part => { if (part instanceof THREE.Mesh) visible.push(part); });
    expect(visible.filter(m=>m instanceof THREE.SkinnedMesh)).toEqual([skin()]);
    expect(visible).toHaveLength(4); // body, staff shaft, phase crystal, staff trim
    const box = silhouette();
    expect(box.min.y).toBeCloseTo(0,2);
    expect(box.max.y).toBeLessThan(2.06);
    const head = skin().skeleton.getBoneByName('mixamorigHead')!;
    const from = head.quaternion.clone();
    advance({},23);
    expect(head.quaternion.angleTo(from)).toBeGreaterThan(.01);
    const bone = skin().skeleton.getBoneByName('mixamorigRightUpLeg')!;
    const start = bone.quaternion.clone();
    advance({moveZ:-1},15);
    expect(bone.quaternion.angleTo(start)).toBeGreaterThan(.1);
    expect(player.position.z).toBeLessThan(-1);
    expect(player.group.position.equals(player.position)).toBe(true);
    const toe = skin().skeleton.getBoneByName('mixamorigRightToeBase')!;
    const ankle = skin().skeleton.getBoneByName('mixamorigRightFoot')!;
    advance({},40);
    expect(toe.getWorldPosition(new THREE.Vector3()).z).toBeLessThan(ankle.getWorldPosition(new THREE.Vector3()).z);
  });

  it('tucks the ears and keeps the full roll clear of the 1.55 m service ceiling', () => {
    advance({},25);
    advance({letGoPressed:true});
    advance({},30);
    physics.addStaticBox(new THREE.Vector3(0,1.85,-2.2),new THREE.Vector3(2,.30,2.9),
      new THREE.Group(),'service passage', ['ClimbableWall']);
    physics.world.updateSceneQueries();
    for (let i=0;i<34;i++) {
      const box = silhouette();
      expect(box.min.y).toBeGreaterThan(-.012);
      expect(box.max.y).toBeLessThan(1.55);
      advance({rollPressed:i===0});
    }
    expect(player.locomotion).toBe('crouching');
    expect(player.position.z).toBeCloseTo(-4.2,2);
  });

  it('extends the legs on descent, then absorbs contact without moving the controller', () => {
    const bone = (name: string) => skin().skeleton.getBoneByName('mixamorig'+name)!
      .getWorldPosition(new THREE.Vector3());
    const extension = () => bone('LeftFoot').distanceTo(bone('LeftUpLeg'));
    const pose = (frames: number) => {
      for (let i=0;i<frames;i++) rig.update(1/60);
    };
    player.locomotion = 'airborne';
    player.velocity.y = 10;
    pose(16);
    const rising = extension();
    player.velocity.y = -12;
    pose(30);
    expect(extension()).toBeGreaterThan(rising+.025);
    player.locomotion = 'grounded';
    player.velocity.y = 0;
    advance({});
    const contact = bone('Hips').y;
    advance({},3);
    const compressed = bone('Hips').y;
    expect(compressed).toBeLessThan(contact-.03);
    expect(silhouette().min.y).toBeCloseTo(0,2);
    advance({},20);
    expect(bone('Hips').y).toBeGreaterThan(compressed+.03);
    expect(player.position.length()).toBeCloseTo(0,5);
  });

  it('banks the sails together through a wrapped heading and levels them on a straight glide', () => {
    player.locomotion = 'gliding';
    player.velocity.z = -8;
    const wings = player.group.children.filter(m=>m.name==='Rabbit glider');
    const bank = () => (wings[0].rotation.z+wings[1].rotation.z)*.5;
    for (let i=0;i<45;i++) rig.update(1/60);
    expect(bank()).toBeCloseTo(0,3);
    for (let i=1;i<=36;i++) {
      const a = .092*i;
      player.group.rotation.y = a > Math.PI ? a-2*Math.PI : a;
      rig.update(1/60);
    }
    expect(bank()).toBeGreaterThan(.24);
    for (let i=0;i<30;i++) rig.update(1/60);
    expect(Math.abs(bank())).toBeLessThan(.01);
  });

  it('keeps the wake anchored through a turn, discarding trails on teleport and landing', () => {
    const wake = player.group.getObjectByName('Flight wake') as THREE.Mesh;
    const left = player.group.getObjectByName('Rabbit glider')!;
    const center = (step: number) => {
      const pos = wake.geometry.getAttribute('position');
      const a = new THREE.Vector3().fromBufferAttribute(pos,4*step);
      const b = new THREE.Vector3().fromBufferAttribute(pos,4*step+1);
      return wake.localToWorld(a.lerp(b,.5));
    };
    expect(wake.visible).toBe(false);
    player.locomotion = 'gliding';
    player.velocity.z = -8;
    for (let i=0;i<40;i++) {
      player.group.position.z -= 8/60;
      rig.update(1/60);
    }
    expect(wake.visible).toBe(true);
    const tip = left.localToWorld(new THREE.Vector3(-1.77,0,.2));
    expect(center(0).distanceTo(tip)).toBeLessThan(.001);
    player.group.rotation.y = .34;
    player.group.position.z -= 8/60;
    rig.update(1/60);
    expect(center(1).distanceTo(tip)).toBeLessThan(.002);
    player.group.position.z += 10;
    rig.update(1/60);
    expect(wake.visible).toBe(false);
    rig.update(1/60);
    expect(wake.visible).toBe(true);
    player.locomotion = 'grounded';
    rig.update(1/60);
    expect(wake.visible).toBe(false);
  });

  it('retains the hand grip and the four-phase socket, unfolds the wings and rides the staff', () => {
    advance({},24);
    const palm = skin().skeleton.getBoneByName('mixamorigRightHand')!;
    const staff = player.staffGroup;
    for (const phase of PHASE_ORDER) {
      player.setPhase(phase);
      advance({moveZ:-1},4);
      const grip = staff.worldToLocal(palm.getWorldPosition(new THREE.Vector3()));
      expect(Math.hypot(grip.x,grip.z)*staff.scale.x).toBeLessThan(.13);
      expect(staff.children).toContain(player.castSocket);
      expect(player.staffCrystalMat.emissive.getHex()).toBe(new THREE.Color(PHASE_CONFIGS[phase].colorHex).getHex());
    }
    advance({jumpPressed:true});
    expect(player.locomotion).toBe('airborne');
    advance({},12);
    advance({jumpPressed:true});
    advance({},12);
    expect(player.locomotion).toBe('gliding');
    const wings = player.group.children.filter(m=>m.name==='Rabbit glider' && m.visible);
    expect(wings).toHaveLength(2);
    advance({ridePressed:true});
    advance({},26);
    expect(player.locomotion).toBe('riding');
    expect(wings.some(w=>w.visible)).toBe(false);
    expect(Math.abs(new THREE.Vector3(0,1,0).applyQuaternion(staff.quaternion).y)).toBeLessThan(.01);
  });

  it('alternates hands while climbing and clears the lip without changing the controller height', () => {
    physics.addStaticBox(new THREE.Vector3(0,2,-2),new THREE.Vector3(2,2,1),
      new THREE.Group(),'pier',['ClimbableWall']);
    physics.world.updateSceneQueries();
    advance({moveZ:-1},17);
    expect(player.locomotion).toBe('climbing');
    const left = skin().skeleton.getBoneByName('mixamorigLeftHand')!;
    const right = skin().skeleton.getBoneByName('mixamorigRightHand')!;
    const handDiff = () => left.getWorldPosition(new THREE.Vector3()).y - right.getWorldPosition(new THREE.Vector3()).y;
    const offsets: number[] = [];
    for (let i=0;i<33;i++) {
      offsets.push(handDiff());
      advance({moveZ:-1});
    }
    expect(Math.min(...offsets)).toBeLessThan(-.05);
    expect(Math.max(...offsets)).toBeGreaterThan(.05);
    for (let i=0;i<60 && player.locomotion === 'climbing';i++) advance({moveZ:-1});
    expect(player.locomotion).toBe('grounded');
    expect(player.position.y).toBeCloseTo(4,2);
  });

  it.each([false,true])('casts from the existing crystal with charged=%s', charged => {
    player.pitch = .52;
    const hit = vi.fn();
    player.onCastHit = hit;
    advance({aimHeld:true},36);
    advance({aimHeld:true,lmbHeld:true},charged ? 42 : 3);
    advance({aimHeld:true,lmbReleased:true});
    expect(hit).toHaveBeenCalledOnce();
    expect(hit).toHaveBeenCalledWith(expect.any(THREE.Vector3),'thermal',charged);
    const origin = player.castSocket.getWorldPosition(new THREE.Vector3());
    expect(origin.y).toBeGreaterThan(1);
    expect(origin.distanceTo(player.position)).toBeLessThan(2.5);
  });

  it('plays the imported tracks once, releases previews, and holds zero HP until reset', () => {
    advance({},20);
    const head = skin().skeleton.getBoneByName('mixamorigHead')!;
    const start = head.getWorldPosition(new THREE.Vector3());
    player.toggleDefeatPreview();
    advance({moveZ:-1,ridePressed:true,lmbHeld:true,aimHeld:true},90);
    expect(player.staffGroup.visible).toBe(false);
    expect(player.position.z).toBe(0);
    expect(player.chargeRatio).toBe(0);
    expect(head.getWorldPosition(new THREE.Vector3()).distanceTo(start)).toBeGreaterThan(.05);
    advance({},320);
    expect(player.locomotion).toBe('grounded');
    expect(player.hp).toBe(player.maxHp);
    expect(player.staffGroup.visible).toBe(true);
    player.hp = 0;
    advance({},410);
    player.toggleDefeatPreview();
    expect(player.locomotion).toBe('defeated');
    expect(player.staffGroup.visible).toBe(false);
    player.resetPosition();
    advance({},2);
    expect(player.hp).toBe(player.maxHp);
    expect(player.staffGroup.visible).toBe(true);
    expect(player.group.getObjectsByProperty('isSkinnedMesh',true)).toHaveLength(1);
  });
});
