import RAPIER from '@dimforge/rapier3d-compat';
import { Quaternion, Vector3 } from 'three';
import type { PlayerController } from '../player/PlayerController';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import type { WorldState } from './WorldState';
import { beacons } from './HighlandTrials';
import { eastStart } from '../east/Letters';
import { LAKE } from './LakePlan';

const upright = new RAPIER.Capsule(.63,.38);
const identity = new Quaternion();
const down = { x:0, y:-1, z:0 };
const sites = {
  east: { ...eastStart, name:'树庭南路' },
  lake: { ...LAKE.hub, name:'寒湖信标' },
  tower: { ...beacons.tower, name:'观测信标' },
  rift: { ...beacons.rift, name:'裂谷信标' },
  start: { x:0, y:0, z:22, name:'起降坪' },
  shore: { x:-22.6, y:0, z:16.7, name:'寒湖南岸' },
};
const offsets = [[0,1.9],[0,-1.9],[-1.8,0],[1.8,0],[-1.5,1.5],[1.5,1.5]];
const origin = [[0,0],[1,0],[-1,0],[0,-1.2],[2,0],[-2,0],[0,-2.4]];

/** A deployment's most recently lit beacon is the preferred rally point.
 * Query fixed support separately from clearance so an ice cube or a sliding
 * crate cannot become the recovery floor. Never remove a player's props. */
function safeFeet(physics:PhysicsWorld, x:number, y:number, z:number) {
  const ray = new RAPIER.Ray({x,y:y+.35,z},down);
  const floor = physics.world.castRayAndGetNormal(ray,.7,true,RAPIER.QueryFilterFlags.ONLY_FIXED);
  if (!floor || floor.normal.y<.85) return;
  const feet = new Vector3(x,y+.35-floor.timeOfImpact+.025,z);
  const center = feet.clone().setY(feet.y+1.01);
  if (physics.world.intersectionWithShape(center,identity,upright)) return;
  if (physics.patches.some(p => p.kind!=='ice_slide' && p.position.distanceToSquared(feet)<(p.radius+.6)**2)) return;
  if (physics.bodies.some(b=>!b.state.destroyed && (b.state.volatileArmed || b.selfPropelled) &&
      b.mesh.position.distanceToSquared(feet)<3.5**2)) return;
  return feet;
}

/** Only the player is reset. A preview, a living player and a boss rematch
 * cannot use this path as a source of healing or a teleport. */
export function recoverField(player:PlayerController,world:WorldState,fromLake:boolean,fromEast=false) {
  if (player.hp>0) return;
  const physics = player.physics;
  const candidates: (keyof typeof sites)[] = [...world.beacons].reverse();
  if (fromEast) candidates.push('east');
  if (fromLake) candidates.push('shore');
  candidates.push('start');
  let feet:Vector3|undefined;
  let label=sites.start.name;
  for (const id of candidates) {
    const site=sites[id];
    physics.frame?.enter(id==='east'?'whitecove':id==='tower'||id==='rift'?'highlands':'frostlake',site);
    for (const [dx,dz] of id==='start'||id==='shore'||id==='east' ? origin : offsets) {
      feet=safeFeet(physics,site.x+dx,site.y,site.z+dz);
      if (feet) break;
    }
    if (feet) {
      label=site.name;
      break;
    }
  }
  physics.pendingTetherTarget=null;
  player.resetPosition();
  if (feet) player.position.copy(feet);
  // A fully blocked rally point uses the original airborne arrival.
  player.group.position.copy(player.position);
  player.damage.immunity=.6;
  return label;
}
