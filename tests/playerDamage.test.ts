import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { EnergyCircuit } from '../src/arts/EnergyCircuit';
import type { InputSnapshot } from '../src/core/InputManager';
import { SoundSynth } from '../src/core/SoundSynth';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { PlayerController } from '../src/player/PlayerController';

const V = THREE.Vector3;
let world: PhysicsWorld;
let player: PlayerController;

beforeEach(async () => {
  const scene = new THREE.Scene();
  world = new PhysicsWorld(scene, {
    onFloatingNumber: vi.fn(), onReactionLog: vi.fn(), onSound: vi.fn(), onSpRefill: vi.fn(),
  });
  await world.init();
  world.addStaticBox(new V(0,-1,0), new V(15,1,15), new THREE.Group(),'ground');
  world.world.updateSceneQueries();
  const sound = new SoundSynth();
  sound.enabled = false;
  player = new PlayerController(scene, new THREE.PerspectiveCamera(), world, new EnergyCircuit(), sound);
  player.position.set(0,0,0);
});

afterEach(() => world.world.free());

function tick(input: Partial<InputSnapshot> = {}, count = 1, dt = 1/60) {
  const state = { moveX:0, moveZ:0, mouseDX:0, mouseDY:0, selectSlot:null, ...input } as InputSnapshot;
  for (let i=0; i<count; i++) {
    player.update(dt,state,false);
    world.step(dt * player.getTimeScale(), player.damage);
  }
}

function pulse(y=1) {
  world.spawnEnemyProjectile(player.position.clone().add(new V(-.72,y,0)), new V(11.5,0,0));
}

describe('field operator pulse contacts', () => {
  it('takes a single pip, recoils against the ground and recovers from immunity', () => {
    const hit = vi.fn();
    player.damage.onHit = hit;
    pulse();
    pulse();
    tick();
    expect(player.hp).toBe(4);
    expect(world.enemyProjectiles).toHaveLength(0);
    expect(hit).toHaveBeenCalledTimes(1);
    expect(hit.mock.calls[0][1].x).toBeCloseTo(1);
    expect(player.damage.flash).toBeCloseTo(1);
    tick({},16);
    expect(player.position.x).toBeGreaterThan(.05);
    expect(player.position.x).toBeLessThan(.5);
    expect(player.damage.flash).toBe(0);
    pulse();
    tick();
    expect(player.hp).toBe(4);
    tick({},44);
    pulse();
    tick();
    expect(player.hp).toBe(3);
    player.resetPosition();
    expect(player.damage.immunity).toBe(0);
    expect(player.damage.flash).toBe(0);
  });

  it('sweeps relative to both moving bodies, using the shorter capsule when crouched', () => {
    pulse(1.78);
    tick({ letGoPressed:true });
    tick({},9);
    expect(player.hp).toBe(5);
    tick({ letGoPressed:true });
    player.damage.beginFrame(.05);
    player.position.z += 1;
    // Both endpoints are outside, but the two paths cross during the tick.
    expect(player.damage.contact(new V(-1,1.78,.5),new V(1,1.78,.5))).toBe(true);
    expect(player.hp).toBe(4);
  });

  it('retains locked-dodge near misses for Tactical Reflex and protects a roll', () => {
    player.lockedTarget = world.addStaticBox(new V(0,1,-6),new V(1,1,1),new THREE.Group(),'dummy',['CombatUnit']);
    world.world.updateSceneQueries();
    pulse();
    tick({ jumpPressed:true });
    expect(world.enemyProjectiles).toHaveLength(1);
    tick();
    expect(player.getTimeScale()).toBe(.25);
    tick({},30);
    expect(player.hp).toBe(5);
    pulse();
    tick({ rollPressed:true });
    expect(player.locomotion).toBe('rolling');
    expect(player.hp).toBe(5);
  });

  it('honours same-frame pad reflection and returned pulses', () => {
    pulse();
    world.spawnSurfacePatch('repulsion_pad',new V(-1,1,0),new V(-1,0,0),1);
    player.damage.beginFrame(.02);
    world.step(.02,player.damage);
    expect(world.enemyProjectiles[0].reflected).toBe(true);
    expect(player.hp).toBe(5);
    world.enemyProjectiles[0].velocity.set(10,0,0);
    world.step(.02,player.damage);
    expect(player.hp).toBe(5);
  });

  it('lets a wall absorb the pulse before it gets to the player', () => {
    world.addStaticBox(new V(0,1,-2),new V(1,1,.1),new THREE.Group(),'wall');
    world.world.updateSceneQueries();
    world.spawnEnemyProjectile(new V(0,1,-3),new V(0,0,11.5));
    tick({},20);
    expect(world.enemyProjectiles).toHaveLength(0);
    expect(player.hp).toBe(5);
  });

  it('protects the title and preview, holds actual defeat and resets for a new round', () => {
    player.group.visible = false;
    pulse();
    tick({},12);
    player.group.visible = true;
    player.toggleDefeatPreview();
    pulse();
    tick({},12);
    expect(player.hp).toBe(5);
    player.toggleDefeatPreview();
    player.hp = 1;
    pulse();
    tick();
    expect(player.hp).toBe(0);
    expect(player.locomotion).toBe('defeated');
    player.toggleDefeatPreview();
    tick({},60);
    pulse();
    tick();
    expect(player.locomotion).toBe('defeated');
    expect(player.hp).toBe(0);
    player.resetPosition();
    expect(player.hp).toBe(player.maxHp);
    expect(player.locomotion).toBe('grounded');
  });
});
