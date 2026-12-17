import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Group, PerspectiveCamera, Scene, Vector3 } from 'three';
import { EnergyCircuit } from '../src/arts/EnergyCircuit';
import type { InputSnapshot } from '../src/core/InputManager';
import { SoundSynth } from '../src/core/SoundSynth';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { PlayerController } from '../src/player/PlayerController';

let world: PhysicsWorld;
let player: PlayerController;

beforeEach(async () => {
  const scene = new Scene();
  world = new PhysicsWorld(scene, {
    onFloatingNumber: vi.fn(), onReactionLog: vi.fn(), onSound: vi.fn(), onSpRefill: vi.fn(),
  });
  await world.init();
  world.addStaticBox(new Vector3(0,-.5,0),new Vector3(20,.5,20),new Group(),'ground');
  world.world.updateSceneQueries();
  const sound = new SoundSynth();
  sound.enabled = false;
  player = new PlayerController(scene,new PerspectiveCamera(),world,new EnergyCircuit(),sound);
  player.position.set(0,0,0);
  player.asAstra = true;
});
afterEach(() => world.world.free());

function advance(frames:number, input:Partial<InputSnapshot> = {}, rate=60) {
  const snapshot = {moveX:0, moveZ:0, mouseDX:0, mouseDY:0, selectSlot:null, sprint:true, ...input} as InputSnapshot;
  for (let i=0; i<frames; i++) player.update(1/rate,snapshot,false);
}

describe('Astra · air suspension', () => {
  it('keeps a normal jump arc through ascent and catches only Astra on descent', () => {
    player.asAstra = false;
    advance(1,{jumpPressed:true});
    advance(24);
    const height = player.position.y;
    advance(38);
    expect(player.locomotion).toBe('grounded');
    expect(player.hoverRemaining).toBe(1);
    player.asAstra = true;
    advance(1,{jumpPressed:true});
    advance(24);
    expect(player.position.y).toBeCloseTo(height,6);
    expect(player.hovering).toBe(false);
    expect(player.hoverRemaining).toBe(1);
    advance(38);
    expect(player.hovering).toBe(true);
    expect(player.locomotion).toBe('airborne');
    expect(player.position.y).toBeCloseTo(height,1);
    expect(player.velocity.y).toBeCloseTo(0,3);
  });

  it.each([30,60,120])('runs for 2.4s at %i Hz without gaining height, then refills only on landing', rate => {
    player.position.y = 6;
    player.locomotion = 'airborne';
    advance(1.2*rate,{},rate);
    expect(player.hoverRemaining).toBeCloseTo(.5,6);
    advance(1.2*rate,{},rate);
    expect(player.hoverRemaining).toBe(0);
    expect(player.hovering).toBe(false);
    expect(player.position.y).toBeCloseTo(6,9);
    advance(1,{},rate);
    expect(player.hovering).toBe(false);
    expect(player.velocity.y).toBeLessThan(0);
    advance(rate,{},rate);
    expect(player.locomotion).toBe('grounded');
    expect(player.hoverRemaining).toBe(1);
  });

  it('pauses on release, glide and rig switches while preserving the spent time', () => {
    player.position.y = 8;
    player.locomotion = 'airborne';
    advance(48);
    const remaining = player.hoverRemaining;
    advance(5,{sprint:false});
    expect(player.hovering).toBe(false);
    expect(player.velocity.y).toBeLessThan(0);
    advance(1,{jumpPressed:true});
    advance(8);
    expect(player.locomotion).toBe('gliding');
    expect(player.hovering).toBe(false);
    advance(1,{jumpPressed:true});
    player.asAstra = false;
    advance(8);
    expect(player.hovering).toBe(false);
    expect(player.hoverRemaining).toBe(remaining);
    player.asAstra = true;
    advance(8);
    expect(player.hoverRemaining).toBeLessThan(remaining);
    player.hp = 0;
    advance(1);
    expect(player.hovering).toBe(false);
    player.resetPosition();
    expect(player.hoverRemaining).toBe(1);
  });

  it('drifts against the traversal capsule and keeps normal phase charging available', () => {
    world.addStaticBox(new Vector3(3,3,0),new Vector3(.1,3,3),new Group(),'wall');
    world.world.updateSceneQueries();
    player.position.y = 2;
    player.locomotion = 'airborne';
    player.flight.configure('lake',false);
    advance(54,{moveX:1,aimHeld:true,lmbHeld:true});
    expect(player.highArtReady).toBe(true);
    expect(player.position.x).toBeGreaterThan(2.4);
    expect(player.position.x).toBeLessThan(2.53);
    expect(player.position.y).toBe(2);
    expect(player.flight.unlocked).toBe(false);
    advance(18,{moveX:-1});
    expect(player.position.x).toBeLessThan(1.4);
    advance(30);
    expect(Math.abs(player.velocity.x)).toBeLessThan(.03);
  });
});
