import * as THREE from 'three';
import type { PhaseId } from '../arts/types';
import type { PhysicsWorld, SandboxBody } from '../physics/PhysicsWorld';
import { floeSite, cubeSite, vineSite } from '../physics/IcePlacement';

export const HIGH_ART_THRESHOLD = .92;

export function isFrostMachine(body?: SandboxBody | null): boolean {
  return !!body?.state.traits.has('Mechanical') && body.state.traits.has('Freezable');
}

export function takesFrostHit(body: SandboxBody): boolean {
  return isFrostMachine(body) || body.state.traits.has('CombatUnit') || body.state.traits.has('BrittleRock');
}

/** Preview and release use the same view ray, near offset and tier range. */
export function aimCast(physics: PhysicsWorld, camera: THREE.Camera, heavy: boolean, phase: PhaseId) {
  const dir = camera.getWorldDirection(new THREE.Vector3());
  const origin = camera.position.clone().addScaledVector(dir, 1.5);
  const range = heavy ? 56 : 48;
  let hit = physics.raycast(origin, dir, range);
  let water = false;
  // The lake is rendered above the Rapier bed. At grazing angles the two
  // intersections can be metres apart, even on opposite sides of the bank.
  if ((phase === 'cryo' || phase === 'thermal') && dir.y < -1e-5) {
    const distance = (physics.waterBounds.surfaceY-origin.y) / dir.y;
    const targeted = isFrostMachine(hit?.body) || hit?.body?.state.traits.has('CombatUnit');
    if (!targeted && distance >= 0 && distance <= (hit?.distance ?? range)) {
      const point = origin.clone().addScaledVector(dir,distance);
      if (physics.isInWater(point)) {
        hit = { point, normal: new THREE.Vector3(0,1,0), distance };
        water = true;
      }
    }
  }
  const floe = phase === 'cryo' && water && hit && !heavy ? floeSite(physics,hit.point) : undefined;
  const cube = phase==='cryo' && heavy && hit && !(hit.body && takesFrostHit(hit.body))
    ? cubeSite(physics,hit.point,hit.normal) : undefined;
  const traits=hit?.body?.state.traits;
  const wall=traits?.has('ClimbableWall');
  const vine = phase==='bio' && heavy && hit && Math.abs(hit.normal.y)<.35
    && (wall || (!traits?.has('MovableBody') && !traits?.has('Mechanical') && !traits?.has('CombatUnit')))
    ? vineSite(physics,hit.point,hit.normal,wall?10:8.5) : undefined;
  return { dir, hit, water, floe, cube, vine };
}
