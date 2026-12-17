import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { EnergyCircuit } from '../src/arts/EnergyCircuit';
import type { InputSnapshot } from '../src/core/InputManager';
import { SoundSynth } from '../src/core/SoundSynth';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { PlayerController } from '../src/player/PlayerController';
import { AstraOperator } from '../src/visuals/AstraOperator';
import { RabbitRig } from '../src/visuals/RabbitRig';
import { loadRabbit } from './helpers/loadRabbit';

let player: PlayerController;
let rabbit: RabbitRig;
let astra: AstraOperator;
let world: PhysicsWorld;
let skin: THREE.SkinnedMesh;
let source: ArrayBuffer;
const light = new THREE.Color(1,1,1);
beforeAll(async () => {
  const moduleName = 'node:fs/promises';
  const fs: { readFile(path: URL): Promise<Uint8Array> } = await import(moduleName);
  const url = new URL('../src/assets/characters/wildark-astra/Web/WildArk-Astra-Web.glb', import.meta.url);
  source = new Uint8Array(await fs.readFile(url)).buffer;
});

beforeEach(async () => {
  const scene = new THREE.Scene();
  world = new PhysicsWorld(scene, {
    onFloatingNumber: vi.fn(), onReactionLog: vi.fn(), onSound: vi.fn(), onSpRefill: vi.fn(),
  });
  await world.init();
  world.addStaticBox(new THREE.Vector3(0,-.5,0),new THREE.Vector3(12,.5,12),new THREE.Group(),'ground');
  world.world.updateSceneQueries();
  const sound = new SoundSynth();
  sound.enabled = false;
  player = new PlayerController(scene,new THREE.PerspectiveCamera(),world,new EnergyCircuit(),sound);
  player.position.set(0,0,0);
  rabbit = new RabbitRig(player,await loadRabbit());
  const loader = new GLTFLoader().register(() => ({
    name:'HeadlessTexture', loadTexture:async () => new THREE.Texture(),
  }));
  const asset = await loader.parseAsync(source,'');
  skin = asset.scene.getObjectByName('WA_Astra') as THREE.SkinnedMesh;
  astra = new AstraOperator(player,asset);
});

afterEach(() => world.world.free());

function advance(input: Partial<InputSnapshot> = {}, frames=1) {
  const state = {moveX:0, moveZ:0, mouseDX:0, mouseDY:0, selectSlot:null, ...input} as InputSnapshot;
  for (let i=0; i<frames; i++) {
    player.update(1/60,state,false);
    astra.update(1/60,light);
  }
}

function visible() {
  const names:string[] = [];
  player.group.traverseVisible(part => { if (part instanceof THREE.SkinnedMesh) names.push(part.name); });
  return names;
}

function point(name:string) {
  return skin.skeleton.getBoneByName('mixamorig'+name)!.getWorldPosition(new THREE.Vector3());
}

function silhouette() {
  player.group.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(skin,true);
  if (player.staffGroup.visible) box.expandByObject(player.staffGroup,true);
  return box;
}

describe('playable Astra', () => {
  it('swaps only the visible rig, retaining the phase crystal, equipment, health and world state', () => {
    const socket = player.castSocket, count = player.group.children.length;
    player.hp = 3;
    player.setPhase('cryo');
    player.position.set(3,0,1);
    player.group.position.copy(player.position);
    expect(visible()).toEqual(['WA_Rabbit']);
    for (let i=0; i<3; i++) {
      astra.activate();
      astra.activate();
      astra.update(.2,light);
      expect(visible()).toEqual(['WA_Astra']);
      expect(player.group.children.length).toBe(count+1);
      expect(player.castSocket).toBe(socket);
      expect(player.castSocket.parent).toBe(player.staffGroup);
      expect(player.staffGroup.getWorldPosition(new THREE.Vector3()).distanceTo(point('RightHand'))).toBeLessThan(.26);
      expect(point('RightToeBase').z).toBeLessThan(point('RightFoot').z);
      expect(silhouette().min.y).toBeCloseTo(0,2);
      astra.deactivate();
      astra.deactivate();
      rabbit.update(.2,light);
      expect(visible()).toEqual(['WA_Rabbit']);
      expect(player.group.children.length).toBe(count);
      expect(player.castSocket).toBe(socket);
      expect(player.position.toArray()).toEqual([3,0,1]);
      expect(player.activePhase).toBe('cryo');
      expect(player.hp).toBe(3);
    }
  });

  it('matches the rabbit stance and keeps the right elbow bent around the staff', () => {
    const base = player.group.getObjectByName('WA_Rabbit') as THREE.SkinnedMesh;
    const bone = (name:string) => base.skeleton.getBoneByName('mixamorig'+name)!.getWorldPosition(new THREE.Vector3());
    const span = bone('RightFoot').distanceTo(bone('LeftFoot'));
    const hand = bone('RightHand'), chin = bone('Head');
    astra.activate();
    advance({},24);
    const stance = point('RightFoot').distanceTo(point('LeftFoot'));
    expect(Math.abs(stance-span)).toBeLessThan(.055);
    expect(point('RightHand').distanceTo(hand)).toBeLessThan(.17);
    expect(Math.abs(point('Head').y-chin.y)).toBeLessThan(.09);
    const forearm = point('RightHand').sub(point('RightForeArm'));
    const upper = point('RightForeArm').sub(point('RightArm'));
    expect(upper.angleTo(forearm)).toBeGreaterThan(.65);
    const shaft = new THREE.Vector3(0,1,0).applyQuaternion(player.staffGroup.quaternion);
    expect(shaft.y).toBeGreaterThan(.92);
  });

  it('leads a stride with alternating knees and keeps the crystal hand near the grip', () => {
    astra.activate();
    let early = Infinity, late = -Infinity;
    const grip = new THREE.Vector3(), axis = new THREE.Vector3();
    for (let i=0;i<42;i++) {
      advance({moveZ:-1});
      const step = point('RightFoot').z-point('LeftFoot').z;
      early = Math.min(early,step);
      late = Math.max(late,step);
      const staff = player.staffGroup;
      staff.getWorldPosition(grip);
      axis.set(0,1,0).applyQuaternion(staff.getWorldQuaternion(new THREE.Quaternion()));
      expect(point('RightHand').sub(grip).cross(axis).length()).toBeLessThan(.065);
    }
    expect(early).toBeLessThan(-.18);
    expect(late).toBeGreaterThan(.18);
  });

  it('moves with the real controller and articulates both hands on charge, release and recovery', () => {
    astra.activate();
    advance({moveZ:-1},24);
    expect(player.position.z).toBeLessThan(-1);
    expect(player.group.position.equals(player.position)).toBe(true);
    advance({},30);
    const hand = point('LeftHand');
    const flare = player.group.getObjectByName('Astra · Flare')!;
    advance({aimHeld:true,lmbHeld:true},36);
    expect(player.highArtReady).toBe(true);
    expect(point('LeftHand').y).toBeGreaterThan(hand.y+.22);
    expect(flare.visible).toBe(true);
    const socket = player.castSocket.getWorldPosition(new THREE.Vector3());
    expect(socket.z).toBeLessThan(player.position.z-.6);
    advance({aimHeld:true,lmbReleased:true});
    expect(player.heavyCast).toBe(true);
    expect(player.castTimer).toBeGreaterThan(0);
    advance({},30);
    expect(flare.visible).toBe(false);
    expect(point('LeftHand').y).toBeLessThan(hand.y+.06);
  });

  it('clears the service passage through the crouch and the full 4.2 m roll', () => {
    astra.activate();
    advance({},25);
    advance({letGoPressed:true});
    advance({},30);
    world.addStaticBox(new THREE.Vector3(0,1.85,-2.2),new THREE.Vector3(2,.30,2.9),
      new THREE.Group(),'service passage',['ClimbableWall']);
    world.world.updateSceneQueries();
    for (let i=0; i<34; i++) {
      const box = silhouette();
      expect(box.min.y).toBeGreaterThan(-.012);
      expect(box.max.y).toBeLessThan(1.55);
      advance({rollPressed:i===0});
    }
    expect(player.position.z).toBeCloseTo(-4.2,2);
    expect(player.locomotion).toBe('crouching');
  });

  it('opens the suspension sigil under the airborne rig and keeps the staff in hand while casting', () => {
    player.asAstra = true;
    astra.activate();
    const sigil = player.group.getObjectByName('Astra · Suspension')!;
    expect(sigil.visible).toBe(false);
    advance({jumpPressed:true});
    advance({sprint:true},58);
    expect(player.hovering).toBe(true);
    expect(point('RightLeg').y).toBeGreaterThan(point('LeftLeg').y+.055);
    expect(point('RightFoot').y).toBeGreaterThan(point('LeftFoot').y+.04);
    expect(sigil.visible).toBe(true);
    const center = sigil.getWorldPosition(new THREE.Vector3());
    expect(center.y).toBeLessThan(point('LeftFoot').y);
    expect(center.y).toBeLessThan(point('RightFoot').y);
    const turn = sigil.rotation.y;
    advance({sprint:true,aimHeld:true,lmbHeld:true},34);
    expect(sigil.rotation.y).toBeGreaterThan(turn);
    expect(player.group.getObjectByName('Astra · Flare')!.visible).toBe(true);
    expect(player.staffGroup.getWorldPosition(new THREE.Vector3()).distanceTo(point('RightHand'))).toBeLessThan(.26);
    advance({sprint:true,jumpPressed:true});
    expect(sigil.visible).toBe(false);
  });

  it('keeps the skimmer below the boots and alternates handholds when climbing', () => {
    astra.activate();
    player.locomotion = 'riding';
    player.velocity.z = -12;
    for (let i=0;i<30;i++) astra.update(1/60,light);
    expect(player.staffGroup.position.y).toBeLessThan(point('LeftFoot').y);
    expect(player.staffGroup.position.y).toBeLessThan(point('RightFoot').y);
    expect(player.castSocket.getWorldPosition(new THREE.Vector3()).z).toBeLessThan(-1);
    player.locomotion = 'climbing';
    player.velocity.set(0,2,0);
    let low = Infinity, high = -Infinity;
    for (let i=0;i<70;i++) {
      astra.update(1/60,light);
      const gap = point('LeftHand').y-point('RightHand').y;
      low = Math.min(low,gap);
      high = Math.max(high,gap);
    }
    expect(low).toBeLessThan(-.12);
    expect(high).toBeGreaterThan(.12);
    expect(player.group.position.length()).toBe(0);
  });

  it('freezes a sampled pose through hit stop, folds after defeat, and clears the staff on return', () => {
    astra.activate();
    const feet = point('LeftFoot');
    player.locomotion = 'gliding';
    for (let i=0;i<40;i++) astra.update(1/60,light);
    const glide = point('LeftFoot');
    expect(glide.distanceTo(feet)).toBeGreaterThan(.1);
    for (let i=0;i<60;i++) astra.update(0,light);
    expect(point('LeftFoot').distanceTo(glide)).toBeLessThan(1e-5);
    player.hp = 0;
    advance({},60);
    expect(player.staffGroup.visible).toBe(false);
    expect(silhouette().max.y).toBeLessThan(1.38);
    astra.deactivate();
    player.resetPosition();
    rabbit.update(1/60,light);
    expect(visible()).toEqual(['WA_Rabbit']);
    expect(player.staffGroup.visible).toBe(true);
  });
});
