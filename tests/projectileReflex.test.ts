import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Group, PerspectiveCamera, Scene, Vector3 as V } from 'three';
import { EnergyCircuit } from '../src/arts/EnergyCircuit';
import type { InputSnapshot } from '../src/core/InputManager';
import { SoundSynth } from '../src/core/SoundSynth';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { PlayerController } from '../src/player/PlayerController';

let world: PhysicsWorld;
let player: PlayerController;
const dt = .05;
const idle = {moveX:0, moveZ:0, mouseDX:0, mouseDY:0, selectSlot:null} as InputSnapshot;

beforeEach(async () => {
  const scene = new Scene();
  world = new PhysicsWorld(scene, {
    onReactionLog:vi.fn(), onSpRefill:vi.fn(), onFloatingNumber:vi.fn(), onSound:vi.fn(),
  });
  await world.init();
  world.addStaticBox(new V(0,-1,0),new V(10,1,10),new Group(),'floor');
  const sound = new SoundSynth();
  sound.enabled = false;
  player = new PlayerController(scene,new PerspectiveCamera(),world,new EnergyCircuit(),sound);
  player.position.set(0,0,0);
  player.lockedTarget = world.addStaticBox(new V(0,1,-6),new V(1,1,1),new Group(),'target',['CombatUnit']);
  world.world.updateSceneQueries();
});

afterEach(() => world.world.free());

describe('Tactical reflex on resolved pulse paths', () => {
  it('checks a locked dodge after physics, keeps the shot and fires reflex just once', () => {
    const sound = vi.spyOn(player.sound,'playTacticalReflex');
    world.spawnEnemyProjectile(new V(-1,1,0),new V(11.5,0,0));
    player.update(dt,{...idle,jumpPressed:true},false);
    expect(player.locomotion).toBe('dodging');
    expect(player.tacticalReflexTimer).toBe(0);
    world.step(dt,player.damage);
    expect(player.getTimeScale()).toBe(.25);
    expect(player.damage.immunity).toBe(0);
    expect(player.hp).toBe(5);
    expect(world.enemyProjectiles).toHaveLength(1);
    player.update(dt,idle,false);
    world.step(dt * player.getTimeScale(),player.damage);
    expect(sound).toHaveBeenCalledOnce();
  });

  it.each([20,60,144])('sweeps a close roll graze at %i Hz without widening ordinary damage', hz => {
    player.locomotion = 'rolling';
    world.spawnEnemyProjectile(new V(-1, .8,.72),new V(2*hz,0,0));
    player.damage.beginFrame(1/hz);
    world.step(1/hz,player.damage);
    expect(player.getTimeScale()).toBe(.25);
    expect(world.enemyProjectiles).toHaveLength(1);
    player.locomotion = 'grounded';
    player.damage.beginFrame(1/hz);
    expect(player.damage.contact(new V(-1,.8,.72),new V(1,.8,.72))).toBe(false);
    expect(player.hp).toBe(5);
  });

  it('accepts a crossing between endpoints on the final dodge frame', () => {
    player.locomotion = 'dodging';
    player.damage.beginFrame(dt);
    player.position.x = .76;
    player.locomotion = 'grounded';
    world.spawnEnemyProjectile(new V(.38,1,-1),new V(0,0,40));
    world.step(dt,player.damage);
    expect(player.getTimeScale()).toBe(.25);
    expect(player.hp).toBe(5);
    expect(world.enemyProjectiles).toHaveLength(1);
  });

  it.each([
    ['receding',new V(.65,1,0),new V(6,0,0)],
    ['still approaching from outside',new V(2.4,1,0),new V(-10,0,0)],
    ['wide',new V(-1,1,.9),new V(40,0,0)],
    ['overhead',new V(-1,2.65,0),new V(40,0,0)],
  ] as const)('rejects a %s shot inside the former proximity trigger', (_,from,velocity) => {
    player.update(dt,{...idle,jumpPressed:true},false);
    world.step(dt,player.damage);
    world.spawnEnemyProjectile(from,velocity);
    player.update(dt,idle,false);
    world.step(dt,player.damage);
    expect(player.getTimeScale()).toBe(1);
    expect(player.hp).toBe(5);
  });

  it.each(['clear', 'cover', 'reflected', 'pad', 'outside'] as const)(
    'requires unobstructed physical overlap for a stationary pulse (%s)', condition => {
      const sound = vi.spyOn(player.sound,'playTacticalReflex');
      if (condition === 'cover') {
        world.addStaticBox(new V(0,1,.46),new V(2,1,.02),new Group(),'cover');
        world.world.updateSceneQueries();
      }
      if (condition === 'pad') world.spawnSurfacePatch('repulsion_pad',new V(0,1,.5),new V(0,0,1),1);
      world.spawnEnemyProjectile(new V(0,1,condition === 'outside' ? .66 : .55),new V());
      world.enemyProjectiles[0].reflected = condition === 'reflected';
      player.locomotion = 'dodging';
      player.damage.beginFrame(dt);
      world.step(dt,player.damage);
      expect(sound).toHaveBeenCalledTimes(condition === 'clear' ? 1 : 0);
      expect(player.hp).toBe(5);
    },
  );

  it('resolves a pad before checking reflex', () => {
    world.spawnSurfacePatch('repulsion_pad',new V(-.3,1,0),new V(-1,0,0),1);
    world.spawnEnemyProjectile(new V(-1,1,0),new V(15,0,0));
    player.update(dt,{...idle,jumpPressed:true},false);
    world.step(dt,player.damage);
    expect(world.enemyProjectiles[0].reflected).toBe(true);
    expect(player.getTimeScale()).toBe(1);
  });

  it('blocks a graze across a thin wall, even when the shot travels parallel to it', () => {
    world.addStaticBox(new V(0,1,.5),new V(2,1,.02),new Group(),'cover');
    world.world.updateSceneQueries();
    player.locomotion = 'dodging';
    player.damage.beginFrame(dt);
    world.spawnEnemyProjectile(new V(-1,1,.72),new V(40,0,0));
    world.step(dt,player.damage);
    expect(player.tacticalReflexTimer).toBe(0);
    expect(world.enemyProjectiles).toHaveLength(1);
  });
});
