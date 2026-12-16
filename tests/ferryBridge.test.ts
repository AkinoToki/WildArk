import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { Traversal } from '../src/player/Traversal';
import { FerryBridge } from '../src/sandbox/FerryBridge';

const scene = new THREE.Scene();
const down = new THREE.Vector3(0,-1,0);
let physics: PhysicsWorld;
let bridge: FerryBridge;

function setupLake() {
  physics.addStaticBox(new THREE.Vector3(0,-.5,0),new THREE.Vector3(50,.5,50),new THREE.Group(),'land');
  physics.addStaticBox(new THREE.Vector3(-26,.8,-2),new THREE.Vector3(3.5,.8,3.5),new THREE.Group(),'island');
  physics.world.updateSceneQueries();
  bridge.reset();
}

beforeEach(async () => {
  scene.clear();
  physics = new PhysicsWorld(scene, {
    onFloatingNumber:vi.fn(), onReactionLog:vi.fn(), onSound:vi.fn(), onSpRefill:vi.fn(), onWaterRipple:vi.fn(),
  });
  await physics.init();
  bridge = new FerryBridge(scene);
  setupLake();
});

afterEach(() => physics.world.free());

describe('lake reward crossing', () => {
  it('lifts a wading player, emits one wave per emerging section and seats a single collider', () => {
    const feet = new THREE.Vector3(-26,0,7);
    bridge.update(physics,0,feet);
    expect(bridge.group.visible).toBe(false);
    expect(physics.world.colliders.len()).toBe(2);
    for (let i=1; i<=180; i++) {
      const y = feet.y;
      physics.step(1/60);
      bridge.update(physics,i/180,feet);
      expect(feet.y).toBeGreaterThanOrEqual(y);
    }
    expect(feet.y).toBeCloseTo(1.6*(14.6-feet.z)/13.1,3);
    expect(physics.callbacks.onWaterRipple).toHaveBeenCalledTimes(6);
    expect(physics.world.colliders.len()).toBe(3);
    scene.updateMatrixWorld();
    for (const z of [1.51,3.4,7.1,10,14.5]) {
      const from = new THREE.Vector3(-26,8,z);
      const visual = new THREE.Raycaster(from,down).intersectObject(bridge.group,true)[0].point;
      const surface = physics.raycast(from,down,10)!.point;
      expect(surface.y).toBeCloseTo(1.6*(14.6-z)/13.1,4);
      expect(visual.distanceTo(surface)).toBeLessThan(.02);
    }
  });

  it('carries floating cargo up on the moving supports without pulling an airborne player down', () => {
    const cargo = physics.addDynamicBox(new THREE.Vector3(-26,.75,7),new THREE.Vector3(.75,.75,.75),
      new THREE.Group(),'crate',['MovableBody','Buoyant'],2.2,1);
    const glider = new THREE.Vector3(-26,5,7);
    for (let i=1; i<=240; i++) {
      physics.step(1/60);
      bridge.update(physics,Math.min(1,i/180),glider);
    }
    expect(glider.y).toBe(5);
    const { y, z } = cargo.body.translation();
    expect(z).toBeGreaterThan(1.5);
    expect(z).toBeLessThan(14.6);
    expect(y - 1.6*(14.6-z)/13.1).toBeCloseTo(.75,1);
  });

  it('reuses its mesh after mid-lift and completed resets, remaining walkable in both directions', () => {
    for (const progress of [.5,1,1]) {
      bridge.update(physics,progress);
      physics.clearDynamicWorld();
      setupLake();
      expect(physics.world.colliders.len()).toBe(2);
      expect(scene.children.filter(obj => obj.name===bridge.group.name)).toHaveLength(1);
    }
    bridge.update(physics,1);
    const walker = new Traversal(physics);
    const feet = new THREE.Vector3(-26,0,15.5);
    for (const sign of [-1,1]) {
      const velocity = new THREE.Vector3(0,0,sign*6);
      for (let i=0; i<148; i++) {
        velocity.y = -.4;
        expect(walker.move(feet,velocity,1/60,false)).toBe(true);
      }
      expect(feet.y).toBeCloseTo(sign < 0 ? 1.6 : 0,3);
      expect(feet.z).toBeCloseTo(sign < 0 ? .7 : 15.5,3);
    }
  });
});
