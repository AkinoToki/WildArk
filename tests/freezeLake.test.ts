import { beforeEach, afterEach, describe, it, expect, vi } from 'vitest';
import { PerspectiveCamera, Scene, Group, Vector3 as V } from 'three';
import { EnergyCircuit } from '../src/arts/EnergyCircuit';
import { SoundSynth } from '../src/core/SoundSynth';
import type { InputSnapshot } from '../src/core/InputManager';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { FLOE_DEPTH, FLOE_HALF, floeSite } from '../src/physics/IcePlacement';
import { PlayerController } from '../src/player/PlayerController';
import { aimCast } from '../src/player/CastTarget';

let world: PhysicsWorld, player: PlayerController;
const dt = 1/60;
function tick(buttons: Partial<InputSnapshot> = {}, n = 1) {
  for (let i=0;i<n;i++) {
    player.update(dt,{ moveX:0, moveZ:0, mouseDX:0, mouseDY:0, selectSlot:null,
      ...buttons } as InputSnapshot,false);
    world.step(dt);
  }
}
function point(from: V, to: V) {
  player.camera.position.copy(from);
  player.camera.lookAt(to);
}
const ice = () => world.bodies.filter(b => b.isIceConstruct && !b.state.destroyed);
const flick = { aimHeld:true, lmbReleased:true };

beforeEach(async () => {
  const scene = new Scene();
  world = new PhysicsWorld(scene,{onReactionLog:vi.fn(),onSpRefill:vi.fn(),onSound:vi.fn(),onFloatingNumber:vi.fn()});
  await world.init();
  world.addStaticBox(new V(0,-.5,0), new V(50,.5,50),new Group(),'ground');
  world.world.updateSceneQueries();
  const sound = new SoundSynth();
  sound.enabled = false;
  player = new PlayerController(scene,new PerspectiveCamera(),world,new EnergyCircuit(),sound);
  player.position.set(-21,0,16.7);
  player.setPhase('cryo');
});
afterEach(() => world.world.free());

describe('凝霜 · 寒湖', () => {
  it('places ice on visible water even when the ray reaches the bed beyond the far shore', () => {
    point(new V(-21,2,16),new V(-21,.15,-16.4));
    const ground = aimCast(world,player.camera,false,'kinetic');
    expect(ground.hit!.point.z).toBeLessThan(-18);
    const target = aimCast(world,player.camera,false,'cryo');
    expect(target.water).toBe(true);
    expect(target.hit!.point.y).toBeCloseTo(.15);
    tick(flick);
    expect(ice()[0].body.translation().z).toBeCloseTo(-16.4);
    expect(world.patches).toHaveLength(0);
  });
  it('keeps solid land in front of the lake and the dry side of the bank unfrozen', () => {
    const wall = world.addStaticBox(new V(-21,.8,12),new V(2,.8,.2),new Group(),'pier');
    world.world.updateSceneQueries();
    point(new V(-21,2,16),new V(-21,.15,8));
    expect(aimCast(world,player.camera,false,'cryo').hit?.body).toBe(wall);
    // The surface plane is outside the lake but the bed hit is inside.
    point(new V(-16,2,20),new V(-16,.15,14.1));
    tick(flick);
    expect(world.patches[0].kind).toBe('ice_slide');
    expect(ice()).toHaveLength(0);
  });
  it('lets a shore swing lay free, walkable stepping stones and keeps the first one in place', () => {
    tick({lmbReleased:true});
    tick({},20);
    expect(ice()).toHaveLength(1);
    const first = ice()[0].body.translation();
    expect(first.z+FLOE_HALF).toBeCloseTo(14,2);
    tick({moveZ:-1},30);
    tick({},20);
    expect(player.position.y).toBeCloseTo(FLOE_DEPTH,2);
    tick({lmbReleased:true});
    tick({moveZ:-1},22);
    tick({},30);
    expect(ice()).toHaveLength(2);
    expect(ice()[0].body.translation().z).toBeCloseTo(first.z,2);
    expect(player.position.y).toBeCloseTo(FLOE_DEPTH,2);
    expect(player.energy.getSp('cryo')).toBe(100);
  });
  it('allows melting and re-freezing while keeping repeat taps free and charged cubes tall', () => {
    const target = () => point(new V(-21,4,16),new V(-21,.15,8));
    target(); tick(flick); tick({},35);
    expect(ice()[0].isIceFloe).toBe(true);
    target(); tick(flick);
    expect(ice()).toHaveLength(1);
    expect(player.energy.getSp('cryo')).toBe(96);
    player.setPhase('thermal');
    target(); tick(flick);
    expect(ice()).toHaveLength(0);
    player.setPhase('cryo');
    target(); tick(flick);
    expect(ice()).toHaveLength(1);
    point(new V(-28,4,16),new V(-28,.15,8));
    player.chargeRatio = 1;
    tick(flick);
    expect(ice()[1].collider.halfExtents().y).toBeCloseTo(.825);
    expect(player.energy.getSp('cryo')).toBe(80);
  });
  it('aligns a neighbouring tile and evicts the oldest surviving ice, ignoring freed slots', () => {
    const add = (x:number) => {
      const platform = world.spawnIceFloe(floeSite(world,new V(x,.15,10))!);
      world.step(dt);
      return platform;
    };
    const a = add(-19), b = add(-21), c = add(-26);
    expect(a.body.translation().x-b.body.translation().x).toBeCloseTo(FLOE_HALF*2,2);
    world.destroyBody(b);
    add(-31);
    expect(a.state.destroyed).toBe(false);
    world.spawnIceCube(new V(-36,.15,10));
    expect(a.state.destroyed).toBe(true);
    expect(c.state.destroyed).toBe(false);
    expect(ice()).toHaveLength(3);
  });
});
