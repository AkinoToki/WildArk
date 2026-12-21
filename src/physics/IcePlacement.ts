import RAPIER from '@dimforge/rapier3d-compat';
import { MathUtils, Quaternion, Vector3 } from 'three';
import { ICE_SIZE } from '../visuals/IceCube';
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

const half = ICE_SIZE/2;
const cube = new RAPIER.Cuboid(half-.002, half-.002, half-.002);

export function raisedCenter(point:Vector3) {
  return point.clone().addScaledVector(up,ICE_SIZE*.55);
}

const up = new Vector3(0,1,0);
/** Offset by the support radius of the axis-aligned cube on an inclined
 * surface. Reject a blocked site before spending SP or retiring old ice. */
export function cubeSite(physics: PhysicsWorld, point: Vector3, normal:Vector3) {
  if (normal.y<-.35 || normal.lengthSq()<.9) return null;
  const radius=half*(Math.abs(normal.x)+Math.abs(normal.y)+Math.abs(normal.z));
  const site=point.clone().addScaledVector(normal,radius+.08);
  return physics.world.intersectionWithShape(site,rotation,cube,undefined,undefined,undefined,undefined,
    physics.isCover) ? null : site;
}

/** Probe the exposed side of the wall, not the top of the whole terrain. */
export function vineSite(physics:PhysicsWorld, point:Vector3, normal:Vector3, reach:number) {
  const n=normal.clone().setY(0).normalize();
  if (n.lengthSq()<.9) return null;
  const probe=point.clone().addScaledVector(n,.22);
  const trace=(dy:number)=>physics.world.castRay(new RAPIER.Ray(probe,{x:0,y:dy,z:0}),
    reach+2,true,RAPIER.QueryFilterFlags.ONLY_FIXED,undefined,undefined,undefined,physics.isCover)?.timeOfImpact;
  const down=trace(-1), top=trace(1);
  const floor=down===undefined ? (point.y>=0 ? 0 : point.y-1.2) : point.y-down;
  const base=point.clone();
  base.y=Math.max(floor+.1,point.y-(point.y<0?reach*.65:1.2));
  const height=Math.min(reach,point.y+(top??Infinity)-.12-base.y);
  if (height<1.25 || (top!==undefined && top+(down??1.2)<2.05)) return null;
  return {base,height};
}
