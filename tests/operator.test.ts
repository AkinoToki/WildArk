import { beforeEach, afterEach, describe, it, expect, vi } from 'vitest';
import * as THREE from 'three';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { PlayerController } from '../src/player/PlayerController';
import { EnergyCircuit, PHASE_CONFIGS, PHASE_ORDER } from '../src/arts/EnergyCircuit';
import { SoundSynth } from '../src/core/SoundSynth';
import type { InputSnapshot } from '../src/core/InputManager';
import { OperatorRig } from '../src/visuals/OperatorRig';

let player: PlayerController;
let rig: OperatorRig;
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
  rig = new OperatorRig(player);
});

afterEach(() => physics.world.free());

function advance(input: Partial<InputSnapshot> = {}, frames = 1) {
  const state = { moveX:0, moveZ:0, mouseDX:0, mouseDY:0, selectSlot:null, ...input } as InputSnapshot;
  for (let frame = 0; frame < frames; frame++) {
    player.update(1/60,state,false);
    rig.update(1/60);
  }
}

function silhouette() {
  // Exclude the original controller's hidden proxies. Check the actual vertices
  // since rotating a local bounding box overestimates the height of the pose.
  const bounds = new THREE.Box3(), point = new THREE.Vector3();
  player.group.updateMatrixWorld(true);
  let count = 0;
  player.group.traverseVisible(mesh => {
    if (!(mesh instanceof THREE.Mesh)) return;
    const p = mesh.geometry.attributes.position;
    count++;
    for (let i=0;i<p.count;i++) bounds.expandByPoint(point.fromBufferAttribute(p,i).applyMatrix4(mesh.matrixWorld));
  });
  return { bounds, count };
}

describe('articulated operator', () => {
  it('keeps the visor, ears, scarf and phase socket inside the service passage when tucked', () => {
    advance({},30);
    const start = silhouette();
    expect(start.count).toBeLessThanOrEqual(20);
    expect(start.bounds.min.y).toBeCloseTo(0,2);
    advance({letGoPressed:true});
    advance({},30);
    const crouch = silhouette();
    expect(crouch.count).toBe(start.count);
    expect(player.locomotion).toBe('crouching');
    expect(crouch.bounds.max.y).toBeLessThan(1.55);
    physics.addStaticBox(new THREE.Vector3(0,1.85,-2.2),new THREE.Vector3(2,.30,2.9),
      new THREE.Group(),'service passage', ['ClimbableWall']);
    physics.world.updateSceneQueries();
    advance({rollPressed:true});
    let bottom = Infinity, top = 0;
    for (let i=0;i<30;i++) {
      advance();
      const {bounds} = silhouette();
      bottom = Math.min(bottom,bounds.min.y);
      top = Math.max(top,bounds.max.y);
    }
    expect(player.position.z).toBeCloseTo(-4.2);
    expect(player.locomotion).toBe('crouching');
    expect(bottom).toBeGreaterThan(-.01);
    expect(top).toBeLessThan(1.55);
  });

  it('retains one animated crystal for every phase and one moving mesh for both scarf tails', () => {
    const scarf = player.group.getObjectByName('Wind scarf') as THREE.Mesh;
    const start = scarf.geometry.getAttribute('position').array.slice();
    for (const phase of PHASE_ORDER) {
      player.setPhase(phase);
      advance({},4);
      const sockets: THREE.Mesh[] = [];
      player.group.traverseVisible(m => {
        if (m instanceof THREE.Mesh && m.geometry instanceof THREE.OctahedronGeometry) sockets.push(m);
      });
      expect(sockets).toHaveLength(1);
      const material = sockets[0].material;
      if (!(material instanceof THREE.MeshStandardMaterial)) throw new Error('Missing crystal material');
      expect(material.emissive.getHex()).toBe(new THREE.Color(PHASE_CONFIGS[phase].colorHex).getHex());
    }
    const end = scarf.geometry.getAttribute('position').array;
    expect(end.every(Number.isFinite)).toBe(true);
    expect(end).not.toEqual(start);
  });
});
