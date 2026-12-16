import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { LAKE } from '../src/sandbox/LakePlan';
import { LakeMachinery } from '../src/visuals/LakeMachinery';

async function setup() {
  const scene = new THREE.Scene();
  const physics = new PhysicsWorld(scene, {
    onFloatingNumber: vi.fn(), onReactionLog: vi.fn(), onSpRefill: vi.fn(), onSound: vi.fn(),
  });
  await physics.init();
  const machines = new LakeMachinery(scene);
  const pump = machines.mount(physics);
  physics.world.updateSceneQueries();
  return { scene, physics, machines, pump };
}

describe('lake machinery', () => {
  it('leaves the buoy open and matches landing, climbing and casting surfaces', async () => {
    const { physics, pump } = await setup();
    const { ring, wheel, tower } = LAKE;
    const down = new THREE.Vector3(0,-1,0), north = new THREE.Vector3(0,0,-1);
    const fromAbove = (x: number, z: number) => physics.raycast(new THREE.Vector3(x,8,z),down,10);
    try {
      expect(physics.bodies).toHaveLength(2);
      expect(fromAbove(ring.x,ring.z)).toBeNull();
      expect(physics.raycast(new THREE.Vector3(ring.x,ring.y,ring.z+4),north,8)).toBeNull();
      const axle = physics.raycast(new THREE.Vector3(wheel.x,wheel.y,wheel.z+4),north,8);
      expect(axle?.body).toBe(pump);
      expect(pump.state.traits.has('Mechanical')).toBe(true);
      expect(pump.body.isFixed()).toBe(true);
      expect(fromAbove(wheel.x,wheel.z)?.point.y).toBeCloseTo(wheel.y+wheel.radius);
      const face = physics.raycast(new THREE.Vector3(tower.x,1,tower.z+4),north,8);
      expect(face?.body?.state.traits.has('ClimbableWall')).toBe(true);
      expect(face?.point.z).toBeCloseTo(tower.z+tower.width/2);
      expect(fromAbove(tower.x,tower.z)?.point.y).toBeCloseTo(tower.y);
      expect(fromAbove(tower.x+tower.width/2-.05,tower.z)?.point.y).toBeCloseTo(tower.y);
      expect(fromAbove(tower.x+tower.width/2+.05,tower.z)).toBeNull();
    } finally {
      physics.world.free();
    }
  });

  it('brakes only the rotor, lights each station independently and reuses the seven render batches', async () => {
    const { scene, physics, machines, pump } = await setup();
    try {
      const rotor = scene.getObjectByName('Waterwheel rotor')!;
      const meshes: THREE.Mesh[] = [];
      scene.traverse(obj => { if (obj instanceof THREE.Mesh) meshes.push(obj); });
      expect(meshes.length).toBeLessThanOrEqual(7);
      expect(meshes.every(mesh => mesh.layers.isEnabled(3))).toBe(true);
      const lights = meshes.map(m => m.material).filter(m => m instanceof THREE.MeshBasicMaterial);
      const lit = () => lights.filter(m => m.color.b > m.color.r).length;
      expect(lights).toHaveLength(3);
      expect(lit()).toBe(0);
      machines.update(.1,[1,0,0]);
      const moving = rotor.rotation.z;
      expect(lit()).toBe(1);
      expect(moving).not.toBe(0);
      machines.update(.2,[1,1,0]);
      expect(rotor.rotation.z).toBe(moving);
      expect(lit()).toBe(2);
      expect(pump.mesh.rotation.z).toBe(0);
      machines.update(.3,[1,1,1]);
      expect(lit()).toBe(3);
      physics.clearDynamicWorld();
      const reset = machines.mount(physics);
      expect(reset.mesh).toBe(pump.mesh);
      expect(scene.children).toHaveLength(3);
      expect(physics.bodies).toHaveLength(2);
      expect(rotor.rotation.z).toBe(0);
      expect(lit()).toBe(0);
    } finally {
      physics.world.free();
    }
  });
});
