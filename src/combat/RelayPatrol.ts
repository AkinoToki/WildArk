import RAPIER from '@dimforge/rapier3d-compat';
import { Quaternion, Vector3 } from 'three';
import { meadowHeight } from '../physics/MeadowReactions';
import type { PhysicsWorld } from '../physics/PhysicsWorld';

// North bank of the Frost Lake. The water begins at z = -18, while the
// ruined climbing pier rises at z = -25. Keep both bypasses out of aggro.
export const relayPosts = {
  slug: { x: -23, z: -21 },
  guard: { x: -30, z: -21 },
} as const;

export function inRelayLane(p: Vector3) {
  return p.x > -35 && p.x < -14 && p.z > -26 && p.z < -17.8 &&
    Math.abs(p.y - meadowHeight(p.x, p.z)) < 2.5;
}

const upright = new Quaternion();
const clearance = new RAPIER.Cuboid(.72, 1.83, .72);
const offsets = [[0,0],[2,0],[-2,0],[0,1.65],[0,-1.65],[2,1.65],[-2,1.65],[2,-1.65],[-2,-1.65]];

// Older saves may have a home here. Check the entire column, including
// ceilings, before instantiating a body. Never move the player's structures.
export function relaySpawn(physics: PhysicsWorld, origin: {x:number; z:number}, player: Vector3) {
  const point = new Vector3();
  for (const [dx,dz] of offsets) {
    const x = origin.x + dx, z = origin.z + dz;
    if (Math.hypot(player.x-x, player.z-z) < 2.35) continue;
    const y = meadowHeight(x,z);
    point.set(x, y + 1.94, z);
    if (!physics.world.intersectionWithShape(point, upright, clearance)) {
      return point.set(x, y, z);
    }
  }
}
