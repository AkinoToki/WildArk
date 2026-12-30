import { inMine, onMineLanding } from '../physics/MineVolume';
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import type { PhysicsWorld, SandboxBody, VineLadder } from '../physics/PhysicsWorld';
import type { InputSnapshot } from '../core/InputManager';

const UP = new THREE.Vector3(0, 1, 0);
const DOWN = new THREE.Vector3(0, -1, 0);
const IDENTITY = new THREE.Quaternion();
const STEP = .28;
const RADIUS = .38;
const GRIP = .44;
const WALKABLE = .68;
const FIXED = RAPIER.QueryFilterFlags.ONLY_FIXED;

/** Query the existing Rapier scene without adding a second simulated character. */
export class Traversal {
  private upright = new RAPIER.Capsule((2.02 - STEP) / 2 - RADIUS, RADIUS);
  private tucked = new RAPIER.Capsule((1.36 - STEP) / 2 - RADIUS, RADIUS);
  private cameraProbe = new RAPIER.Ball(.15);
  private facadeProbe = new RAPIER.Ball(.93);
  private highPivot = new THREE.Vector3();
  private highReach = new THREE.Vector3();
  private center = new THREE.Vector3();
  private step = new THREE.Vector3();
  private normal = new THREE.Vector3();
  private wall?: SandboxBody;
  private ladder?: VineLadder;
  private outward = new THREE.Vector3();
  private mantleFrom = new THREE.Vector3();
  private mantleTo = new THREE.Vector3();
  mantleProgress = 0;
  private readonly landings:THREE.Vector3[] = [];
  private readonly rescueProbe = new RAPIER.Capsule(.64, RADIUS);
  rescued = false;

  clearLandings() {
    this.landings.length=0;
    this.rescued=false;
  }

  private rememberLanding(feet:THREE.Vector3, floor:RAPIER.Collider) {
    if (!onMineLanding(feet) || floor.isSensor() || !floor.parent()?.isFixed()) return;
    // Keep separated backups in case a movable prop blocks the newest spot.
    if (this.landings.length && this.landings[0].distanceToSquared(feet)<6.25) return;
    this.landings.unshift((this.landings.length===4 ? this.landings.pop()! : new THREE.Vector3()).copy(feet));
  }

  private clearLanding(point:THREE.Vector3) {
    const world=this.physics.world;
    this.center.copy(point).addScaledVector(UP,.16);
    const hit=world.castRayAndGetNormal(new RAPIER.Ray(this.center,DOWN),.24,false,
      FIXED|RAPIER.QueryFilterFlags.EXCLUDE_SENSORS,undefined,undefined,undefined,this.solid);
    if (!hit || hit.normal.y<.99 || Math.abs(hit.timeOfImpact-.16)>.05) return false;
    // Check full standing height against current geometry, including ice and crates.
    this.center.copy(point).addScaledVector(UP,1.08);
    return !world.intersectionWithShape(this.center,IDENTITY,this.rescueProbe,
      RAPIER.QueryFilterFlags.EXCLUDE_SENSORS,undefined,undefined,undefined,this.solid);
  }

  private recoverMine(feet:THREE.Vector3,velocity:THREE.Vector3) {
    const landing=this.landings.find(p=>this.clearLanding(p));
    if(landing) feet.copy(landing);
    else {
      feet.set(82,-12,-14);
      for(const x of [82,80,84,78]){
        if(this.clearLanding(this.step.set(x,-12,-14))){
          feet.copy(this.step);
          break;
        }
      }
    }
    this.rescued=true;
    velocity.set(0,0,0);
    return true;
  }

  constructor(private physics: PhysicsWorld) {}

  private solid = (collider: RAPIER.Collider) => {
    const body = this.physics.bodyByHandle.get(collider.handle);
    // Walk through grass clusters. Their box is a target for arts only.
    return !body?.state.traits.has('Regrowable');
  };

  canStand(feet: THREE.Vector3): boolean {
    this.center.copy(feet).addScaledVector(UP, this.upright.halfHeight + RADIUS + STEP);
    return !this.physics.world.intersectionWithShape(this.center, IDENTITY, this.upright, FIXED,
      undefined, undefined, undefined, this.solid);
  }

  // Moving crates and training units can hide the operator just like a wall.
  // Allow a prop overlapping the player's feet to pass through the orbit origin
  // instead of collapsing the whole camera onto the character's head.
  private cameraBlocker = (collider: RAPIER.Collider) => {
    if (!this.solid(collider)) return false;
    const body = this.physics.bodyByHandle.get(collider.handle);
    if (!body?.isDynamic) return true;
    const c = collider.translation();
    return Math.hypot(c.x-this.center.x, c.y-this.center.y, c.z-this.center.z) > 1.9;
  };

  private facade = (collider: RAPIER.Collider) =>
    this.physics.bodyByHandle.get(collider.handle)?.state.traits.has('Facade') === true;

  constrainCamera(feet: THREE.Vector3, camera: THREE.Vector3, low: boolean): void {
    this.center.copy(feet).addScaledVector(UP, low ? .95 : 1.5);
    this.step.subVectors(camera, this.center);
    const hit = this.physics.world.castShape(this.center, IDENTITY, this.step, this.cameraProbe,
      .02, 1, false, undefined, undefined, undefined, undefined, this.cameraBlocker);
    // Sills, glass and drain pipes extend beyond the climbable building core.
    // Leave their clearance out of the small camera sweep for indoor rooms.
    const facade = this.physics.world.castShape(this.center, IDENTITY, this.step, this.facadeProbe,
      .02, hit?.time_of_impact ?? 1, false, FIXED, undefined, undefined, undefined, this.facade);
    const first = facade ?? hit;
    if (!first) return;
    // At arm's length a low slab can force the eye *into* the operator's
    // head. Try a higher pivot only if both legs of the new boom are clear.
    // Never pass through a ceiling or treat a tall wall as transparent.
    if (!facade && this.step.length()*first.time_of_impact<2.35 &&
        camera.y>feet.y+1.7 && this.overCover(feet,camera)) return;
    camera.copy(this.center).addScaledVector(this.step, first.time_of_impact);
    // Backs against a tall wall need headroom too. Keep the original
    // depth constraint, then test the short vertical segment for beams.
    const span=Math.hypot(camera.x-feet.x,camera.z-feet.z);
    const lift=(feet.y+(low ? 2.56 : 3.24)-camera.y)*(1-THREE.MathUtils.smoothstep(span,.38,1.7));
    if (lift>.001) {
      // Leave the wall clearance from the first sweep intact. Reusing
      // its skin width here would count the tangent wall as a ceiling.
      const roof=this.physics.world.castShape(camera,IDENTITY,UP,this.cameraProbe,.005,lift,true,
        undefined,undefined,undefined,undefined,this.cameraBlocker);
      camera.y+=roof?.time_of_impact ?? lift;
    }
  }

  private overCover(feet:THREE.Vector3, camera:THREE.Vector3) {
    const world=this.physics.world, pivot=this.highPivot.copy(feet).addScaledVector(UP,2.44);
    const reach=this.highReach.subVectors(pivot,this.center);
    if (world.castShape(this.center,IDENTITY,reach,this.cameraProbe,.02,1,true,
      undefined,undefined,undefined,undefined,this.cameraBlocker)) return false;
    reach.subVectors(camera,pivot);
    reach.y=Math.max(1.15,reach.y);
    const hit=world.castShape(pivot,IDENTITY,reach,this.cameraProbe,.02,1,true,
      undefined,undefined,undefined,undefined,this.cameraBlocker);
    const t=hit?.time_of_impact ?? 1;
    if (reach.length()*t<2.55 || world.castShape(pivot,IDENTITY,reach,this.facadeProbe,
      .02,t,true,FIXED,undefined,undefined,undefined,this.facade)) return false;
    camera.copy(pivot).addScaledVector(reach,t);
    return true;
  }

  /** A long sprint step may rise farther than the foot probe starts above
   * the previous support. Keep its origin above every walkable incline.
   * Raising STEP instead would let us step straight through low obstacles. */
  move(feet: THREE.Vector3, velocity: THREE.Vector3, dt: number, low: boolean): boolean {
    this.rescued=false;
    if(this.landings.length && !inMine(feet)) this.clearLandings();
    const travel = Math.hypot(velocity.x,velocity.z)*dt;
    if (travel <= .24 || velocity.y > 0) return this.sweep(feet,velocity,dt,low);
    const count = Math.ceil(travel/.24);
    let supported = false;
    for (let i=0; i<count && !this.rescued; i++) supported = this.sweep(feet,velocity,dt/count,low);
    return supported;
  }

  private sweep(feet: THREE.Vector3, velocity: THREE.Vector3, dt: number, low: boolean): boolean {
    const shape = low ? this.tucked : this.upright;
    const half = shape.halfHeight + RADIUS;
    const world = this.physics.world;
    this.step.set(velocity.x * dt, 0, velocity.z * dt);
    for (let pass = 0; pass < 2 && this.step.lengthSq() > 1e-9; pass++) {
      this.center.copy(feet).addScaledVector(UP, half + STEP);
      const hit = world.castShape(this.center, IDENTITY, this.step, shape, .016, 1, false,
        FIXED, undefined, undefined, undefined, this.solid);
      // The foot probe handles walkable inclines, including the Z-03 ramp.
      if (!hit || hit.normal1.y >= WALKABLE) {
        feet.add(this.step);
        break;
      }
      feet.addScaledVector(this.step, hit.time_of_impact);
      this.normal.copy(hit.normal1).setY(0).normalize();
      this.step.multiplyScalar(1 - hit.time_of_impact).projectOnPlane(this.normal);
      velocity.projectOnPlane(this.normal);
    }
    if (velocity.y > 0) {
      this.center.copy(feet).addScaledVector(UP, half + STEP);
      const head = world.castShape(this.center, IDENTITY, UP, shape, .01, velocity.y * dt, false,
        FIXED, undefined, undefined, undefined, this.solid);
      feet.y += head?.time_of_impact ?? velocity.y * dt;
      if (head) velocity.y = 0;
      return false;
    }

    // Include the whole downward step so fast falls cannot tunnel through a deck.
    const drop = -velocity.y * dt;
    this.center.copy(feet).addScaledVector(UP, STEP);
    const support = world.castRayAndGetNormal(new RAPIER.Ray(this.center, DOWN),
      STEP + drop + .18, false, undefined, undefined, undefined, undefined, this.solid);
    if (support && support.normal.y >= WALKABLE) {
      feet.y = this.center.y - support.timeOfImpact;
      if(feet.y<=-36.6 && inMine(feet))return this.recoverMine(feet,velocity);
      if(feet.y< -11) this.rememberLanding(feet,support.collider);
      velocity.y = 0;
      return true;
    }
    feet.y -= drop;
    if (feet.y > 0) return false;
    if (inMine(feet)) {
      // Keep falling across decks. The sump returns the player to dry ground.
      if (feet.y > -36.6) return false;
      return this.recoverMine(feet,velocity);
    }
    // A streamed riverbed can be below zero. Its real triangles are
    // authoritative, including when a fall lasts several frames.
    if (this.physics.frame) return false;
    // Allow genuine gravity/jumps in underground spaces that have a real static floor beneath.
    const undergroundFloor = world.castRayAndGetNormal(
      new RAPIER.Ray({ x: feet.x, y: feet.y + STEP, z: feet.z }, DOWN),
      18,
      false,
      FIXED,
      undefined,
      undefined,
      undefined,
      this.solid
    );
    if (undergroundFloor && undergroundFloor.normal.y >= WALKABLE) return false;
    feet.y = velocity.y = 0;
    return true;
  }

  reset(): void {
    this.wall = undefined;
    this.ladder = undefined;
    this.mantleProgress = 0;
  }

  private climbable(body?: SandboxBody): boolean {
    if (!body || body.isDynamic || body.state.destroyed) return false;
    const traits = body.state.traits;
    return traits.has('ClimbableWall') || traits.size === 0;
  }

  grab(feet: THREE.Vector3, direction: THREE.Vector3, model: THREE.Group, grounded=false): boolean {
    // A vine offers a faster route and its own handholds on slick surfaces.
    for (const ladder of this.physics.ladders) {
      const { basePos, normal, height } = ladder;
      if (normal.dot(direction) > -.35 || feet.y < basePos.y - .5 || feet.y > basePos.y + height - .4 ||
          Math.hypot(feet.x - basePos.x, feet.z - basePos.z) >= 1.35) continue;
      const grip = this.step.copy(basePos).setY(feet.y).addScaledVector(normal, .62);
      if (!this.canStand(grip)) continue;
      this.ladder = ladder;
      this.outward.copy(normal);
      this.wall = this.physics.raycast(this.center.copy(grip).setY(basePos.y + 1.2),
        this.normal.copy(normal).negate(), .85)?.body;
      feet.copy(grip);
      model.rotation.y = Math.atan2(normal.x, normal.z);
      return true;
    }

    const hit = this.physics.raycast(this.center.copy(feet).addScaledVector(UP, .96), direction, .79);
    if (grounded && hit?.body?.noGroundGrab) return false;
    if (!hit || !this.climbable(hit.body) || Math.abs(hit.normal.y) > .26 || hit.normal.dot(direction) > -.56) return false;
    this.outward.copy(hit.normal).setY(0).normalize();
    const grip = this.step.copy(hit.point).setY(feet.y).addScaledVector(this.outward, GRIP);
    if (!this.canStand(grip)) return false;
    this.wall = hit.body;
    feet.copy(grip);
    model.rotation.y = Math.atan2(this.outward.x, this.outward.z);
    return true;
  }

  private ledge(feet: THREE.Vector3): boolean {
    const above = this.step.copy(feet).addScaledVector(this.outward, -.99).addScaledVector(UP, 1.18);
    const top = this.physics.raycast(above, DOWN, 1.35);
    if (!top || top.body !== this.wall || top.normal.y < WALKABLE || !this.canStand(top.point)) return false;
    const high = this.step.copy(feet).setY(top.point.y);
    if (!this.canStand(high)) return false;
    this.mantleFrom.copy(feet);
    this.mantleTo.copy(top.point);
    return true;
  }

  climb(feet: THREE.Vector3, velocity: THREE.Vector3, input: InputSnapshot, dt: number):
      'climbing' | 'airborne' | 'grounded' {
    velocity.set(0, 0, 0);
    if (this.wall?.state.destroyed || (this.ladder && !this.physics.ladders.includes(this.ladder)) ||
        input.letGoPressed || input.jumpPressed) {
      velocity.copy(this.outward).multiplyScalar(input.jumpPressed ? 7.5 : 2.2);
      velocity.y = input.jumpPressed ? 9.5 : -1.8;
      this.reset();
      return 'airborne';
    }
    if (this.mantleProgress > 0 || (input.moveZ < 0 && this.ledge(feet))) {
      const t = this.mantleProgress = Math.min(1, this.mantleProgress + dt / .34);
      feet.lerpVectors(this.mantleFrom, this.mantleTo, THREE.MathUtils.smoothstep(t, .48, 1));
      feet.y = THREE.MathUtils.lerp(this.mantleFrom.y, this.mantleTo.y, THREE.MathUtils.smoothstep(t, 0, .55));
      if (t < 1) return 'climbing';
      this.reset();
      return 'grounded';
    }

    const speed = this.ladder && !input.moveX ? 6.5 : 3.5 / Math.max(1, Math.hypot(input.moveX, input.moveZ));
    const n = this.outward;
    velocity.set(n.z * input.moveX, -input.moveZ, -n.x * input.moveX).multiplyScalar(speed);
    const next = this.step.copy(feet).addScaledVector(velocity, dt);
    if (velocity.y < 0) {
      const ground = this.physics.raycast(this.center.copy(next).addScaledVector(UP, STEP), DOWN, STEP + .04);
      if (ground && ground.normal.y >= WALKABLE) {
        feet.y = ground.point.y;
        velocity.set(0, 0, 0);
        this.reset();
        return 'grounded';
      }
    }
    if (!velocity.lengthSq()) return 'climbing';
    if (this.ladder && !input.moveX && next.y >= this.ladder.basePos.y - .5 &&
        next.y < this.ladder.basePos.y + this.ladder.height) {
      if (this.canStand(next)) feet.copy(next);
      else velocity.set(0, 0, 0);
      return 'climbing';
    }
    // Move off the vine onto a reachable wall at its end, or on lateral input.
    // Probe low enough to retain a handhold while the shoulders clear the lip.
    const face = this.physics.raycast(this.center.copy(next).addScaledVector(UP, .44), this.normal.copy(n).negate(), .81);
    if (face && this.climbable(face.body) && face.normal.dot(n) > .96) {
      next.addScaledVector(n, GRIP - face.distance);
      if (this.canStand(next)) {
        this.ladder = undefined;
        this.wall = face.body;
        feet.copy(next);
        return 'climbing';
      }
    }
    if (this.ladder && !input.moveX) {
      velocity.set(0, 0, 0);
      this.reset();
      return 'airborne';
    }
    velocity.set(0, 0, 0);
    return 'climbing';
  }
}
