import * as THREE from 'three';
import type { PhysicsWorld, SandboxBody } from '../physics/PhysicsWorld';

export const HIGH_ART_THRESHOLD = .92;

export function isFrostMachine(body?: SandboxBody | null): boolean {
  return !!body?.state.traits.has('Mechanical') && body.state.traits.has('Freezable');
}

/** Preview and release use the same view ray, near offset and tier range. */
export function aimCast(physics: PhysicsWorld, camera: THREE.Camera, heavy: boolean) {
  const dir = camera.getWorldDirection(new THREE.Vector3());
  const origin = camera.position.clone().addScaledVector(dir, 1.5);
  return { dir, hit: physics.raycast(origin, dir, heavy ? 56 : 48) };
}
