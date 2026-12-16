import RAPIER from '@dimforge/rapier3d-compat';
import { MathUtils, Quaternion, Vector3 } from 'three';
import type { PhysicsWorld } from './PhysicsWorld';

// Tops must stay below the controller's 28 cm step, including contact slop.
export const FLOE_HALF = 1.45;
export const FLOE_DEPTH = .25;
const rotation = new Quaternion();
const clearance = new RAPIER.Cuboid(FLOE_HALF, FLOE_DEPTH * .4, FLOE_HALF);

/** Find an open square on the shallow water. A slight overlap may slide
 * flush beside another platform, but the aim point must stay on this one. */
export function floeSite(physics: PhysicsWorld, point: Vector3): Vector3 | null {
  if (!physics.isInWater(point)) return null;
  const w = physics.waterBounds, r = FLOE_HALF;
  const site = new Vector3(
    MathUtils.clamp(point.x, w.minX+r, w.maxX-r), FLOE_DEPTH/2,
    MathUtils.clamp(point.z, w.minZ+r, w.maxZ-r)
  );
  const obstruction = () => physics.world.intersectionWithShape(site,rotation,clearance);
  const hit = obstruction();
  if (!hit) return site;
  // Prefer the axis with the least overlap. Avoid spawning a dynamic box
  // inside the island or another piece of ice and ejecting both violently.
  if (hit.shapeType() !== RAPIER.ShapeType.Cuboid) return null;
  const box = hit.halfExtents(), center = hit.translation();
  const dx = site.x-center.x, dz = site.z-center.z;
  const axis = Math.abs(dx)-box.x > Math.abs(dz)-box.z ? 'x' : 'z';
  site[axis] = center[axis] + Math.sign(site[axis]-center[axis]) * (box[axis]+r+.003);
  if (Math.abs(site[axis]-point[axis]) > r || site.x < w.minX+r || site.x > w.maxX-r ||
      site.z < w.minZ+r || site.z > w.maxZ-r || obstruction()) return null;
  return site;
}
