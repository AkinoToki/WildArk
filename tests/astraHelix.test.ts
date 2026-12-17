import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EnergyCircuit } from '../src/arts/EnergyCircuit';
import { AstraHelix } from '../src/combat/AstraHelix';
import { SoundSynth } from '../src/core/SoundSynth';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { PlayerController } from '../src/player/PlayerController';

const origin = new THREE.Vector3(-20,6,24);
let physics: PhysicsWorld;
let player: PlayerController;
let helix: AstraHelix;

beforeEach(async () => {
  const scene = new THREE.Scene();
  physics = new PhysicsWorld(scene,{
    onFloatingNumber:vi.fn(), onReactionLog:vi.fn(), onSound:vi.fn(), onSpRefill:vi.fn(),
  });
  await physics.init();
  const sound = new SoundSynth();
  sound.enabled = false;
  player = new PlayerController(scene,new THREE.PerspectiveCamera(),physics,new EnergyCircuit(),sound);
  player.position.set(-20,0,30);
  helix = new AstraHelix(physics);
  helix.start(origin,player.position);
});

afterEach(() => physics.world.free());

function step(dt: number, high = false) {
  player.damage.beginFrame(dt);
  helix.update(dt,player,high);
}

describe('Astra twin spiral', () => {
  it.each([20,60,144])('telegraphs, crosses the target once and detaches at %i Hz', fps => {
    const group = physics.scene.getObjectByName('Astra · Helix')!;
    expect(group.children[1].visible).toBe(false);
    const aim = group.rotation.y;
    step(.8,true);
    expect(group.rotation.y).toBe(aim);
    expect(player.hp).toBe(5);
    step(1/fps,true);
    expect(group.children[1].visible).toBe(true);
    expect(player.hp).toBe(5); // inside the radius but not yet on the curve
    for (let i=1;i<fps;i++) step(1/fps);
    expect(group.children[1].visible).toBe(false);
    expect(player.hp).toBe(4);
    // Move into the opposite arm once the .85 s immunity has worn off.
    player.position.set(-14,0,24);
    for (let i=0;i<fps;i++) step(1/fps);
    expect(player.damage.immunity).toBe(0);
    expect(player.hp).toBe(4);
    expect(helix.active).toBe(false);
    expect(group.parent).toBeNull();
  });

  it('locks the launch bearing and hits the opposite side even on a skipped tick', () => {
    const warning = physics.scene.getObjectByName('Astra · Helix')!;
    const yaw = warning.rotation.y;
    player.position.set(-20,0,18);
    step(.75);
    expect(warning.rotation.y).toBe(yaw);
    expect(player.hp).toBe(5);
    step(.72); // Both endpoints miss the player, the arc between them connects.
    expect(player.hp).toBe(4);
  });

  it.each(['rolling','dodging'] as const)('awards a single tactical evasion on %s', pose => {
    player.locomotion = pose;
    step(.8);
    expect(player.tacticalReflexTimer).toBe(0);
    for (let i=0;i<10;i++) step(.05);
    expect(player.getTimeScale()).toBe(.25);
    player.locomotion = 'grounded';
    step(1.5);
    expect(player.hp).toBe(5);
  });

  it('allows a jump over the ridge and never hits beyond the tips', () => {
    player.position.y = 1;
    player.locomotion = 'airborne';
    step(1.6,true);
    expect(player.hp).toBe(5);
    player.position.set(-4,0,24);
    player.locomotion = 'grounded';
    step(1.2,true);
    expect(player.hp).toBe(5);
  });

  it('clears an interrupted slash and can reuse it without a stale warning or contact', () => {
    step(.88,true);
    helix.clear();
    helix.clear();
    step(1);
    expect(player.hp).toBe(5);
    expect(physics.scene.getObjectByName('Astra · Helix')).toBeUndefined();
    helix.start(origin,player.position);
    helix.start(origin,player.position);
    expect(physics.scene.children.filter(c=>c.name === 'Astra · Helix')).toHaveLength(1);
    step(.8);
    expect(player.hp).toBe(5);
    step(.55);
    expect(player.hp).toBe(4);
  });
});
