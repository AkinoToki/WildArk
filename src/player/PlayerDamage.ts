import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import type { PulseTarget } from '../physics/PhysicsWorld';
import type { LocomotionState, PlayerController } from './PlayerController';

const rotation = new THREE.Quaternion();
const evasive = (pose: LocomotionState) => pose === 'rolling' || pose === 'dodging';
const immunitySeconds = .85;
const flashSeconds = .2;
// Match the traversal capsule, expanded by the solid core of the incoming pulse.
// Exclude the glow and the ribbon behind it so a near miss stays a near miss.
const bodyRadius = .38;
const coreRadius = .22;
const upright = new RAPIER.Capsule(2.02/2 - bodyRadius, bodyRadius + coreRadius);
const tucked = new RAPIER.Capsule(1.36/2 - bodyRadius, bodyRadius + coreRadius);

// Only evasive pulse checks get an extra 18 cm of clearance. The hurtbox and
// all melee, ground-wave and helix contacts keep their original radii.
const graze = .18;
const uprightGraze = new RAPIER.Capsule(upright.halfHeight, upright.radius + graze);
const tuckedGraze = new RAPIER.Capsule(tucked.halfHeight, tucked.radius + graze);

/** Capture the start of a controller tick, then resolve contacts in the
 * physics pass, after the pad has had its chance to turn the pulse around. */
export class PlayerDamage implements PulseTarget {
  private readonly start = new THREE.Vector3();
  private readonly center = new THREE.Vector3();
  private readonly relative = new THREE.Vector3();
  private readonly ray = new RAPIER.Ray(this.start, this.relative);
  private initialPose: LocomotionState = 'defeated';
  private readonly point = new THREE.Vector3();
  public readonly direction = new THREE.Vector3();
  immunity = 0;
  get flash(): number {
    return THREE.MathUtils.smoothstep(this.immunity, immunitySeconds - flashSeconds, immunitySeconds);
  }
  onHit?: (point: THREE.Vector3, direction: THREE.Vector3) => void;

  constructor(private readonly player: PlayerController) {}

  reset(): void {
    this.immunity = 0;
    this.direction.set(0,0,0);
    this.initialPose = 'defeated';
  }

  beginFrame(dt: number): void {
    this.immunity = Math.max(0, this.immunity - dt);
    this.initialPose = this.player.locomotion;
    this.start.copy(this.player.position);

    // A stationary pulse already touching the dodger has no flight to sweep.
    // Resolve just that overlap before motion can separate the two bodies.
    if (!evasive(this.initialPose) || this.player.tacticalReflexTimer > 0) return;
    const physics = this.player.physics;
    for (const shot of physics.enemyProjectiles) {
      if (shot.velocity.lengthSq() || shot.reflected || shot.life <= 0 || shot.owner?.state.destroyed) continue;
      if (!physics.pulsePadAt(shot.position)) this.contact(shot.position, shot.position);
    }
  }

  // Rapier reports time zero for a ray starting inside the expanded capsule.
  // A departing pulse must not earn reflex, even if the player chases it.
  private approaching(from: THREE.Vector3, to: THREE.Vector3, halfHeight: number): boolean {
    const offset = this.point.subVectors(from,this.center);
    offset.y -= THREE.MathUtils.clamp(offset.y,-halfHeight,halfHeight);
    return offset.dot(this.relative) < 0 && offset.dot(to) < offset.dot(from);
  }

  // Block side grazes through thin cover. Stop just short of the contact
  // point, so touching the ground at the player's feet isn't occlusion.
  private screened(from: THREE.Vector3, to: THREE.Vector3, time: number, halfHeight: number): boolean {
    const { physics, position } = this.player;
    this.point.lerpVectors(from,to,time);
    this.center.lerpVectors(this.start,position,time);
    this.center.y = THREE.MathUtils.clamp(this.point.y, this.center.y + bodyRadius,
      this.center.y + bodyRadius + 2 * halfHeight);
    this.relative.subVectors(this.point,this.center);
    this.ray.origin = this.center;
    return this.relative.lengthSq() > 1e-10 && !!physics.world.castRay(
      this.ray,1 - 1e-4,true,undefined,undefined,undefined,undefined,physics.isCover);
  }

  contact(from: THREE.Vector3, to: THREE.Vector3, melee = false): boolean {
    const p = this.player;
    if (!p.group.visible || p.hp <= 0 || p.locomotion === 'defeated' || this.initialPose === 'defeated') return false;
    const evaded = evasive(this.initialPose) || evasive(p.locomotion);
    const pulseDodge = !melee && evaded;
    if (pulseDodge && p.tacticalReflexTimer > 0) return false;

    // Cast in the moving player's frame, including fast crossings between ticks.
    const low = p.locomotion === 'crouching' || p.locomotion === 'rolling' || this.initialPose === 'rolling';
    const incoming = pulseDodge && !from.equals(to);
    const shape = incoming ? (low ? tuckedGraze : uprightGraze) : (low ? tucked : upright);
    this.center.copy(this.start);
    this.center.y += shape.halfHeight + bodyRadius;
    this.relative.subVectors(to, from).sub(p.position).add(this.start);
    if (incoming && !this.approaching(from,to,shape.halfHeight)) return false;
    this.ray.origin = from;
    const time = this.relative.lengthSq() < 1e-10
      ? (shape.containsPoint(this.center, rotation, from) ? 0 : -1)
      : shape.castRay(this.ray, this.center, rotation, 1, true);
    if (time < 0) return false;
    if ((melee || pulseDodge) && this.screened(from,to,time,shape.halfHeight)) return false;
    if (evaded) {
      p.triggerTacticalReflex();
      // Melee marks the swing resolved. An evaded shot keeps travelling.
      return melee;
    }
    if (this.immunity > 0) return true;

    this.immunity = immunitySeconds;
    this.point.lerpVectors(from, to, time);
    this.direction.subVectors(to, from).normalize();
    p.hp = Math.max(0, p.hp - 1);
    if (p.hp === 0) p.locomotion = 'defeated';
    else {
      // Let the normal movement solver resolve this small impulse against walls.
      p.velocity.x += 4 * this.direction.x;
      p.velocity.z += 4 * this.direction.z;
    }
    this.onHit?.(this.point, this.direction);
    return true;
  }
}
