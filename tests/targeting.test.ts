import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { Traversal } from '../src/player/Traversal';
import { FocusTarget } from '../src/player/FocusTarget';
import { readLandmark } from '../src/ui/Compass';

const V = THREE.Vector3;

describe('screen-space target acquisition', () => {
  let world: PhysicsWorld;
  const feet = new V();
  const camera = new THREE.PerspectiveCamera(60, 16/9, .1, 320);
  const focus = new FocusTarget();

  beforeEach(async () => {
    world = new PhysicsWorld(new THREE.Scene(), {
      onFloatingNumber: vi.fn(), onReactionLog: vi.fn(), onSound: vi.fn(), onSpRefill: vi.fn(),
    });
    await world.init();
    camera.position.set(0, 1.25, 6);
    camera.lookAt(0, 1.25, -10);
    focus.reset();
  });

  afterEach(() => world.world.free());

  function target(x: number, z: number) {
    const item = world.addStaticBox(new V(x, 1.25, z), new V(.45,.6,.45),
      new THREE.Group(), 'station', ['CombatUnit']);
    world.world.updateSceneQueries();
    return item;
  }

  function barrier(x: number, z: number) {
    world.addStaticBox(new V(x,1.5,z), new V(.58,1.5,.15), new THREE.Group(), 'wall');
    world.world.updateSceneQueries();
  }

  it('ignores the off-screen training dummies left of spawn and units outside acquisition range', () => {
    target(-12, 4);
    target(-14, -1);
    target(0, 10);
    target(0,-25);
    expect(focus.acquire(world,camera,feet)).toBeNull();
  });

  it('chooses a centered visible unit over a closer peripheral one and rejects defeated targets', () => {
    const side = target(-5,-3), centered = target(.6,-18);
    expect(focus.acquire(world,camera,feet)).toBe(centered);
    centered.state.hp = 0;
    expect(focus.retain(world,camera,feet,centered,.01)).toBe(false);
    expect(focus.acquire(world,camera,feet)).toBe(side);
  });

  it('requires a clear view from both the camera and the character', () => {
    const post = target(0,-12);
    camera.position.x = 5;
    camera.lookAt(0,1.25,-12);
    expect(focus.acquire(world,camera,feet)).toBe(post);
    barrier(0,-4);
    expect(focus.acquire(world,camera,feet)).toBeNull();
  });

  it('moves the third-person view in front of a moving obstruction without changing movement', () => {
    const motion = new Traversal(world);
    const crate = world.addDynamicBox(new V(0,1.5,4),new V(.7,1,.7),new THREE.Group(),
      'cargo',['MovableBody'],2,1);
    world.world.updateSceneQueries();
    const view = new V(0,2,8);
    motion.constrainCamera(feet,view,false);
    expect(view.z).toBeGreaterThan(2);
    expect(view.z).toBeLessThan(3.3);
    expect(world.getBodyPos(crate).z).toBeCloseTo(4);
    expect(feet.length()).toBe(0);
  });

  it('hides a blocked marker at once but lets a brief obstruction pass', () => {
    const post = target(0,-12);
    barrier(0,-5);
    expect(focus.acquire(world,camera,feet)).toBeNull();
    expect(focus.retain(world,camera,feet,post,.08)).toBe(true);
    expect(focus.visible).toBe(false);
    for (let i=0;i<4;i++) focus.retain(world,camera,feet,post,.05);
    expect(focus.retain(world,camera,feet,post,.05)).toBe(false);
  });
});

describe('PRTS navigation', () => {
  const sky = { id:'sky', label:'谐振核心', shortCode:'SKY', color:'#a78bfa', position:new V(0,15.2,-6) };
  it('points up from directly beneath the floating deck and down from above', () => {
    expect(readLandmark(sky,new V(0,0,-6),240,false)).toEqual({bearing:240, label:'SKY ↑15m'});
    expect(readLandmark(sky,new V(0,24,-6),95,false)).toEqual({bearing:95, label:'SKY ↓9m'});
    expect(readLandmark(sky,new V(0,0,22),0,false)?.label).toBe('SKY ↑32m');
  });

  it('hides collected cores, without changing the horizontal distances of ground stations', () => {
    const start = new V(0,0,22);
    expect(readLandmark(sky,start,0,true)).toBeNull();
    expect(readLandmark({...sky, id:'tower',shortCode:'Z-04'},start,0,true)?.label).toBe('Z-04 28m');
    expect(readLandmark(sky,start,0,false)).not.toBeNull();
  });
});
