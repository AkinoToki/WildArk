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

function protectedPose(state: LocomotionState): boolean {
  return evasive(state) || state === 'defeated';
}

/** Capture the start of a controller tick, then resolve contacts in the
 * physics pass, after the pad has had its chance to turn the pulse around. */
export class PlayerDamage implements PulseTarget {
  private readonly start = new THREE.Vector3();
  private readonly center = new THREE.Vector3();
  private readonly relative = new THREE.Vector3();
  private readonly ray = new RAPIER.Ray(this.start, this.relative);
  private protectedAtStart = true;
  private evadingAtStart = false;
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
    this.protectedAtStart = true;
    this.evadingAtStart = false;
  }

  beginFrame(dt: number): void {
    this.immunity = Math.max(0, this.immunity - dt);
    // Protect both boundary frames of a dodge. Never consume the pulse here,
    // since the controller checks those near misses for tactical reflex.
    this.protectedAtStart = protectedPose(this.player.locomotion);
    this.evadingAtStart = evasive(this.player.locomotion);
    this.start.copy(this.player.position);
  }

  contact(from: THREE.Vector3, to: THREE.Vector3, melee = false): boolean {
    const p = this.player;
    if (!p.group.visible || p.hp <= 0 || p.locomotion === 'defeated') return false;
    const evaded = melee && (this.evadingAtStart || evasive(p.locomotion));
    if (!evaded && (this.protectedAtStart || protectedPose(p.locomotion))) return false;

    // Cast in the moving player's frame, including fast crossings between ticks.
    const shape = p.locomotion === 'crouching' || p.locomotion === 'rolling' ? tucked : upright;
    this.center.copy(this.start);
    this.center.y += shape.halfHeight + bodyRadius;
    this.relative.subVectors(to, from).sub(p.position).add(this.start);
    this.ray.origin = from;
    const time = this.relative.lengthSq() < 1e-10
      ? (shape.containsPoint(this.center, rotation, from) ? 0 : -1)
      : shape.castRay(this.ray, this.center, rotation, 1, true);
    if (time < 0) return false;
    if (evaded) {
      p.triggerTacticalReflex();
      return true;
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
