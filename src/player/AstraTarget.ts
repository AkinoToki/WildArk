import RAPIER from '@dimforge/rapier3d-compat';
import { Vector3 } from 'three';
import type { PlayerController } from './PlayerController';
import { STAR_BOLT_RANGE } from '../combat/StarBolt';

type Caster = Pick<PlayerController,'camera'|'position'|'physics'|'lockedTarget'|'locomotion'>;
const down = new Vector3(0,-1,0);
const staticCover = RAPIER.QueryFilterFlags.EXCLUDE_DYNAMIC;
export const WELL_HEIGHT = .9;
export const WELL_REACH = 18;

function shoulder(player: Caster) {
  const origin = player.position.clone();
  origin.y += player.locomotion === 'crouching' ? .76 : 1.18;
  return origin;
}

// A locked target guides the shot. RMB always allows a manual shot, e.g.
// past the guard into a geode. Neither mode skips the projectile sweep.
function bearing(player: Caster, manual: boolean) {
  const { lockedTarget, physics, camera } = player;
  if (!manual && lockedTarget && !lockedTarget.state.destroyed) {
    return { point: physics.getBodyPos(lockedTarget) };
  }
  const dir = camera.getWorldDirection(new Vector3());
  const start = camera.position.clone().addScaledVector(dir,1.5);
  const hit = physics.raycast(start,dir,STAR_BOLT_RANGE + 10);
  return { point:hit?.point, normal:hit?.normal, dir };
}

export function starAim(player: Caster, manual: boolean, socket: Vector3) {
  const aim = bearing(player,manual);
  const from = shoulder(player);
  const target = aim.point ?? player.camera.position.clone().addScaledVector(aim.dir!,STAR_BOLT_RANGE + 10);
  // The animated crystal can protrude through a wall, or beyond a close target.
  // In either case launch from inside the capsule on the player's side.
  const line = socket.clone().sub(from);
  const length = line.length();
  const blocked = from.distanceTo(target) < length + .18 ||
    (length > .001 && player.physics.raycast(from,line.divideScalar(length),length));
  return { origin:blocked ? from : socket, target };
}

export function wellSite(player: Caster, manual: boolean) {
  const { physics, position } = player;
  const { point, normal, dir } = bearing(player,manual);
  const offset = point ? point.clone().sub(position) : dir!.clone().setY(0).normalize().multiplyScalar(12);
  // Slide clear of a wall face before probing the floor.
  if (normal && normal.y < .45) offset.addScaledVector(normal,.86);
  offset.y = 0;
  offset.clampLength(0,WELL_REACH);
  if (offset.lengthSq() < 1.4**2) return;
  const probe = offset.add(position);
  probe.y = Math.max(position.y + 1.2, Math.min(point?.y ?? position.y, position.y + 5) + .4);
  const hit = physics.world.castRayAndGetNormal(new RAPIER.Ray(probe,down),WELL_REACH + 2,
    true,staticCover,undefined,undefined,undefined,physics.isCover);
  if (!hit || hit.normal.y < .55 || hit.timeOfImpact <= .01) return;
  probe.y -= hit.timeOfImpact;
  if (physics.isInWater(probe)) probe.y = Math.max(physics.waterBounds.surfaceY,probe.y);
  const from = shoulder(player);
  const center = probe.clone();
  center.y += WELL_HEIGHT;
  const line = center.clone().sub(from);
  const reach = line.length();
  if (reach > WELL_REACH + 2) return;
  if (physics.world.castRay(new RAPIER.Ray(from,line.normalize()),reach,
    true,staticCover,undefined,undefined,undefined,physics.isCover)) return;
  return {center, floor:probe, normal:new Vector3().copy(hit.normal)};
}
