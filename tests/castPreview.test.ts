import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { EnergyCircuit, PHASE_CONFIGS } from '../src/arts/EnergyCircuit';
import type { InputSnapshot } from '../src/core/InputManager';
import { SoundSynth } from '../src/core/SoundSynth';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { PlayerController } from '../src/player/PlayerController';
import { CastPreview } from '../src/visuals/CastPreview';

const V = THREE.Vector3, dt = 1/60;
let physics: PhysicsWorld, player: PlayerController, preview: CastPreview, mesh: THREE.Mesh;

beforeEach(async () => {
  const scene = new THREE.Scene();
  physics = new PhysicsWorld(scene, {
    onFloatingNumber:vi.fn(), onReactionLog:vi.fn(), onSound:vi.fn(), onSpRefill:vi.fn(),
  });
  await physics.init();
  physics.addStaticBox(new V(0,-.5,0),new V(48,.5,48),new THREE.Group(),'ground');
  physics.world.updateSceneQueries();
  const sound = new SoundSynth();
  sound.enabled = false;
  player = new PlayerController(scene,new THREE.PerspectiveCamera(),physics,new EnergyCircuit(),sound);
  preview = new CastPreview(scene,physics);
  mesh = scene.getObjectByName('Cast preview') as THREE.Mesh;
});

afterEach(() => physics.world.free());

function aim(from: THREE.Vector3, to: THREE.Vector3) {
  physics.world.updateSceneQueries();
  player.camera.position.copy(from);
  player.camera.lookAt(to);
  preview.update(player,player.camera,true,dt);
  expect(mesh.visible).toBe(true);
  const geo = mesh.geometry;
  const pos = geo.getAttribute('position');
  const box = new THREE.Box3();
  for (let i=0;i<geo.drawRange.count;i++) {
    const vertex = new V().fromBufferAttribute(pos,geo.index!.getX(i));
    expect(Number.isFinite(vertex.lengthSq())).toBe(true);
    box.expandByPoint(vertex);
  }
  return box;
}

function release() {
  player.update(dt,{moveX:0,moveZ:0,mouseDX:0,mouseDY:0,selectSlot:null,
    aimHeld:true,lmbReleased:true} as InputSnapshot,false);
  preview.update(player,player.camera,true,dt);
  expect(mesh.visible).toBe(false);
}

describe('In-world cast previews', () => {
  it('matches the released lake cube without spending SP or changing physics while aiming', () => {
    player.setPhase('cryo');
    const box = aim(new V(-20,3,9),new V(-20,0,0));
    expect(preview.label).toBe('浮冰');
    expect(player.energy.getSp('cryo')).toBe(100);
    expect(physics.bodies.some(body => body.isIceConstruct)).toBe(false);
    release();
    const ice = physics.bodies.find(body => body.isIceConstruct)!;
    expect(box.getCenter(new V()).distanceTo(physics.getBodyPos(ice))).toBeLessThan(.03);
    expect(Math.abs(box.getSize(new V()).x-2*ice.collider.halfExtents().x)).toBeLessThan(.09);
  });

  it.each([0,1])('freezes the wheel itself at charge %i even at the waterline', charge => {
    const pump = physics.addStaticBox(new V(-17,2,-8),new V(1.8,2,.78),new THREE.Group(),
      'pump',['Mechanical','Freezable']);
    player.setPhase('cryo');
    player.chargeRatio = charge;
    aim(new V(-17,.35,6),new V(-17,.1,-7.22));
    expect(preview.label).toBe('冻停');
    expect(pump.state.temperature).toBe(0);
    release();
    expect(pump.state.temperature).toBeLessThanOrEqual(-30);
    expect(physics.bodies.some(body => body.isIceConstruct)).toBe(false);
  });

  it('shows the wall normal for repulsion, then switches to a wall ladder on the same surface', () => {
    physics.addStaticBox(new V(0,5,-10),new V(5,5,.5),new THREE.Group(),'wall',['ClimbableWall']);
    player.setPhase('kinetic');
    const from = new V(4,3,-1), to = new V(0,3,-9.5);
    const pad = aim(from,to);
    expect(preview.label).toBe('斥力板');
    expect(pad.max.z).toBeGreaterThan(-8);
    expect(pad.min.z).toBeGreaterThan(-9.5);
    expect(physics.patches).toHaveLength(0);
    player.setPhase('bio');
    player.chargeRatio = 1;
    const ladder = aim(from,to);
    expect(preview.label).toBe('藤梯');
    release();
    expect(ladder.min.y).toBeCloseTo(physics.ladders[0].basePos.y,1);
    expect(ladder.getSize(new V()).y).toBeCloseTo(physics.ladders[0].height,1);
  });

  it('keeps the first anchor pending until the second cast is released', () => {
    const a = physics.addDynamicSphere(new V(-4,1,0),1,new THREE.Group(),'a',['MovableBody'],2,1);
    const b = physics.addDynamicBox(new V(4,1,0),new V(1,1,1),new THREE.Group(),'b',['MovableBody'],2,1);
    physics.tryLinkBioTether(a);
    player.setPhase('bio');
    player.chargeRatio = 1;
    const box = aim(new V(4,1,8),new V(4,1,0));
    expect(preview.label).toBe('连接');
    expect(box.min.x).toBeLessThan(-4);
    expect(box.max.x).toBeGreaterThan(4);
    expect(physics.pendingTetherTarget === a).toBe(true);
    expect(physics.tethers).toHaveLength(0);
    release();
    expect(physics.tethers[0].b === b).toBe(true);
  });

  it('shows the charged blast radius, then clears it on a miss or leaving aim', () => {
    player.chargeRatio = 1;
    const box = aim(new V(0,3,10),new V());
    expect(preview.label).toBe('炎爆');
    expect(box.max.x).toBeCloseTo(PHASE_CONFIGS.thermal.t2.explosionRadius!,1);
    player.camera.lookAt(0,8,0);
    preview.update(player,player.camera,true,dt);
    expect(preview.label).toBe('');
    expect(mesh.visible).toBe(false);
    aim(new V(0,3,10),new V());
    preview.update(player,player.camera,false,dt);
    expect(preview.label).toBe('');
    expect(mesh.visible).toBe(false);
  });

  it('clears an unaffordable charged prediction without falling back to the cheap tier', () => {
    for (let i=0; i<8; i++) player.energy.trySpend('thermal','t2');
    aim(new V(0,3,10),new V());
    expect(preview.label).toBe('引燃');
    player.chargeRatio = 1;
    preview.update(player,player.camera,true,dt);
    expect(preview.label).toBe('');
    expect(mesh.visible).toBe(false);
  });
});
