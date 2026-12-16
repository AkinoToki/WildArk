import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { EnergyCircuit } from '../src/arts/EnergyCircuit';
import type { ImpactEvent } from '../src/core/ImpactEvent';
import type { InputSnapshot } from '../src/core/InputManager';
import { SoundSynth } from '../src/core/SoundSynth';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { PlayerController } from '../src/player/PlayerController';
import { ImpactFeedback } from '../src/visuals/ImpactFeedback';
import { ArtsVfx } from '../src/visuals/ArtsVfx';

const V = THREE.Vector3;
const event: ImpactEvent = { position: new V(0, 1, 0), kind: 'explosion', phase: 'thermal', radius: 5, strength: 1 };
async function fixture() {
  const scene = new THREE.Scene();
  const events: ImpactEvent[] = [];
  const physics = new PhysicsWorld(scene, {
    onImpact: e => events.push({ ...e, position: e.position.clone(), direction: e.direction?.clone() }),
    onReactionLog: vi.fn(), onFloatingNumber: vi.fn(), onSpRefill: vi.fn(), onSound: vi.fn(),
  });
  await physics.init();
  physics.addStaticBox(new V(0,-.25,0), new V(15,.25,15), new THREE.Group(), 'floor');
  return { events, physics, scene };
}

describe('real-time feedback', () => {
  it('restores the exact aim transform and bounds pose holds independently of slow motion', () => {
    const f = new ImpactFeedback(new THREE.Scene());
    const camera = new THREE.PerspectiveCamera(61, 1.8, .1, 320);
    camera.position.set(4,3,2);
    camera.lookAt(-4,1,0);
    const rotation = camera.quaternion.clone();
    const projection = camera.projectionMatrix.clone();
    f.emit(event, new V());
    f.applyCamera(camera, false);
    expect(camera.quaternion.equals(rotation)).toBe(false);
    f.restoreCamera(camera);
    expect(camera.quaternion.equals(rotation)).toBe(true);
    expect(camera.projectionMatrix.equals(projection)).toBe(true);
    const tick = 1 / 60;
    expect(f.beginFrame(tick, false)).toBe(0);
    expect(f.beginFrame(tick, true)).toBe(tick);
    for (let i=0;i<30;i++) f.beginFrame(tick, true);
    expect(f.light.intensity).toBe(0);
    f.motion = 0;
    f.emit(event, new V());
    expect(f.beginFrame(tick, false)).toBe(tick);
    f.applyCamera(camera, false);
    expect(camera.quaternion.equals(rotation)).toBe(true);
    f.reset();
    expect(f.light.intensity).toBe(0);
  });

  it('signals the T2 threshold once, debits on release and ignores empty swings', async () => {
    const { scene, physics, events } = await fixture();
    try {
      physics.world.updateSceneQueries();
      const sound = new SoundSynth();
      sound.enabled = false;
      const ready = vi.spyOn(sound, 'playReady');
      const player = new PlayerController(scene, new THREE.PerspectiveCamera(), physics, new EnergyCircuit(), sound);
      player.position.set(0,0,0);
      player.pitch = .35;
      const tick = (input: Partial<InputSnapshot>) => player.update(1/60, {
        moveX:0, moveZ:0, mouseDX:0, mouseDY:0, selectSlot:null, ...input,
      } as InputSnapshot, false);
      tick({ lmbReleased:true, lmbHoldDuration:.2 });
      expect(events).toHaveLength(0);
      for (let i=0;i<30;i++) tick({ aimHeld:true, lmbHeld:true });
      expect(ready).not.toHaveBeenCalled();
      for (let i=0;i<20;i++) tick({ aimHeld:true, lmbHeld:true });
      expect(ready).toHaveBeenCalledTimes(1);
      expect(player.energy.getSp('thermal')).toBe(100);
      tick({ aimHeld:true, lmbReleased:true });
      expect(player.energy.getSp('thermal')).toBe(88);
      expect(events.map(e => e.kind)).toEqual(['explosion']);
      player.resetPosition();
      expect(player.castTimer).toBe(0);
    } finally { physics.world.free(); }
  });

  it('reports each stored impulse and a single directional release on the original simulation clock', async () => {
    const { events, physics } = await fixture();
    try {
      const stone = physics.addDynamicSphere(new V(0,1,0), 1, new THREE.Group(), 'stone', ['MovableBody'], 5, 3);
      const lock = { phase:'kinetic', tier:'t2', thermalDelta:0, kineticImpulse:0, baseDamage:0 } as const;
      physics.applyStimulusToBody(stone, lock, new V(0,0,-1));
      for (let i=0;i<4;i++) physics.applyStimulusToBody(stone, { ...lock, tier:'t0' }, new V(1,0,0));
      expect(events.map(e => Math.round(48 * e.strength))).toEqual([20,32,44,48]);
      for (let i=0;i<298;i++) physics.step(1/60);
      expect(stone.state.isStasis).toBe(true);
      for (let i=0;i<6;i++) physics.step(1/60);
      expect(stone.state.isStasis).toBe(false);
      expect(events.filter(e => e.kind === 'release')).toHaveLength(1);
      expect(events.at(-1)?.direction?.x).toBeGreaterThan(.9);
      expect(stone.body.linvel().x).toBeGreaterThan(0);
    } finally { physics.world.free(); }
  });

  it('separates reflection and return contact, and recycles a bounded particle budget', async () => {
    const { events, physics, scene } = await fixture();
    try {
      const origin = new V(0,1,0);
      physics.spawnEnemyProjectile(origin, new V(2,0,0));
      physics.spawnSurfacePatch('repulsion_pad', origin, new V(-1,0,0));
      physics.addStaticBox(new V(-1.2,1,0), new V(.2,.2,.2), new THREE.Group(), 'test', ['CombatUnit']);
      physics.step(1/60);
      expect(events.map(e=>e.kind)).toEqual(['reflect']);
      physics.step(1/60);
      expect(events.map(e=>e.kind)).toEqual(['reflect','returnHit']);
      const art = new ArtsVfx(physics);
      const count = scene.children.length;
      physics.particleLimit = 32;
      physics.spawnBurst(origin,0xffaa00,300);
      expect(physics.particles.length).toBe(32);
      art.update(1/60);
      expect(scene.children.length).toBe(count);
      for(let i=0;i<60;i++) physics.step(1/60);
      expect(physics.particles).toHaveLength(0);
      physics.spawnBurst(origin,0xffaa00,5);
      expect(physics.particles.every(pt=>pt.fresh)).toBe(true);
      physics.clearDynamicWorld();
      expect(physics.particles).toHaveLength(0);
    } finally { physics.world.free(); }
  });
});
