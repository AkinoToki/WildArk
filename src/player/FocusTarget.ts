import * as THREE from 'three';
import type { PhysicsWorld, SandboxBody } from '../physics/PhysicsWorld';

const ACQUIRE = 24;
const RELEASE = 30;
const GRACE = .30;

function clear(physics: PhysicsWorld, from: THREE.Vector3, dest: THREE.Vector3, target: SandboxBody) {
  const line = dest.clone().sub(from);
  const distance = line.length();
  if (distance < .01) return true;
  const hit = physics.raycast(from, line.divideScalar(distance), distance);
  return !hit || hit.body === target;
}

/** Take the screen-space measurement before changing the camera. A short
 * occlusion can hide the marker, but shouldn't interrupt a dodge mid-step. */
export class FocusTarget {
  private blocked = 0;
  private readonly ndc = new THREE.Vector3();
  private readonly shoulder = new THREE.Vector3();

  reset() { this.blocked = 0; }
  get visible() { return this.blocked === 0; }

  private canSee(world: PhysicsWorld, camera: THREE.Camera, feet: THREE.Vector3,
                 center: THREE.Vector3, target: SandboxBody) {
    this.shoulder.copy(feet);
    this.shoulder.y += 1.24;
    return clear(world, camera.position, center, target) && clear(world, this.shoulder, center, target);
  }

  acquire(world: PhysicsWorld, camera: THREE.PerspectiveCamera, feet: THREE.Vector3) {
    this.reset();
    camera.updateWorldMatrix(true, false);
    let best: SandboxBody | null = null;
    let score = Infinity;
    for (const candidate of world.bodies) {
      const state = candidate.state;
      if (state.destroyed || state.hp <= 0 || !state.traits.has('CombatUnit')) continue;
      const center = world.getBodyPos(candidate);
      const distance = feet.distanceTo(center);
      if (distance > ACQUIRE) continue;
      const {x,y,z} = this.ndc.copy(center).project(camera);
      if (!(z >= -1 && z <= 1 && Math.abs(x) < .98 && Math.abs(y) < .98)) continue;
      // Use the screen height as a unit so a wide window doesn't pull the
      // focus toward a nearby target at the far side of the monitor.
      const cost = Math.hypot(x * camera.aspect, y) + .24 * distance / ACQUIRE;
      if (cost < score && this.canSee(world, camera, feet, center, candidate)) {
        score = cost;
        best = candidate;
      }
    }
    return best;
  }

  retain(world: PhysicsWorld, camera: THREE.Camera, feet: THREE.Vector3, target: SandboxBody, dt: number) {
    if (target.state.destroyed || target.state.hp <= 0) return false;
    const center = world.getBodyPos(target);
    if (feet.distanceToSquared(center) > RELEASE * RELEASE) return false;
    this.blocked = this.canSee(world, camera, feet, center, target) ? 0 : this.blocked + dt;
    return this.blocked < GRACE;
  }
}
