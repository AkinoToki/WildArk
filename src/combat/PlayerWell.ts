import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import type { PhysicsWorld, SandboxBody } from '../physics/PhysicsWorld';
import { SingularityVfx } from '../visuals/SingularityVfx';
import type { WellGlow } from '../visuals/FieldLights';
import { canOverload, crossesCore, pullDelta } from './Singularity';

export const playerWellDuration = 3;
const pullRange = 8, coreRadius = .64, burstRadius = 4.8;
const { smoothstep } = THREE.MathUtils;

// Four inward-facing ice-blue pointers distinguish a friendly well from the
// boss's ground danger rings. One unlit draw, following the floating disk.
function intakeRing() {
  const points: number[] = [];
  const at = (angle: number, radius: number) =>
    points.push(Math.cos(angle) * radius, 0, Math.sin(angle) * radius);
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2;
    at(a, .79); at(a - .078, 1); at(a, .95);
    at(a, .79); at(a + .078, 1); at(a, .95);
    for (let j = 0; j < 20; j++) {
      const b = a + .124 + j * .066, c = b + .066;
      at(b, .987); at(c, .987); at(c, 1);
      at(b, .987); at(b, 1); at(c, 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
    color: 0xa4f6ff, side: THREE.DoubleSide, depthWrite: false, transparent: true,
    toneMapped: false, forceSinglePass: true,
  }));
  mesh.renderOrder = 3;
  return mesh;
}

/** The operator owns a single field. No player capsule or scripted boss
 * movement is redirected. All fuel must actually enter the event horizon. */
export class PlayerWell {
  private readonly view = new SingularityVfx();
  private readonly ring = intakeRing();
  private readonly glow: WellGlow = { center: this.view.root.position, radius: coreRadius, age: 0, collapse: 0 };
  private starts = new WeakMap<SandboxBody, { from: THREE.Vector3; lifted: boolean }>();
  private readonly impulse = new THREE.Vector3();
  private readonly offset = new THREE.Vector3();
  private readonly ray = new RAPIER.Ray(this.glow.center, this.offset);
  onOverload?: (position: THREE.Vector3) => void;

  constructor(private readonly scene: THREE.Scene, private readonly physics: PhysicsWorld) {
    this.view.root.name = 'Astra · Operator well';
    this.view.root.add(this.ring);
  }

  get active() { return !!this.view.root.parent && !this.glow.collapse; }
  get remaining() { return this.active ? playerWellDuration - this.glow.age : 0; }
  get lightSource() { return this.view.root.parent ? this.glow : undefined; }

  cast(center: THREE.Vector3) {
    this.clear();
    this.starts = new WeakMap();
    this.glow.center.copy(center);
    this.scene.add(this.view.root);
    this.show(false);
  }

  clear() {
    this.view.root.removeFromParent();
    this.glow.age = this.glow.collapse = 0;
  }

  // Restrict the field to the same side of solid terrain. Ignore other
  // suspended objects and fighters, which otherwise shade one another.
  private blocked(point: THREE.Vector3) {
    this.offset.subVectors(point, this.glow.center);
    return this.offset.lengthSq() > 1e-8 && !!this.physics.world.castRay(this.ray, 1, true,
      RAPIER.QueryFilterFlags.ONLY_FIXED, undefined, undefined, undefined, this.physics.isCover);
  }

  beforeStep(dt: number) {
    if (!this.active || dt <= 0) return;
    const { center } = this.glow;
    for (const sb of this.physics.bodies) {
      if (!sb.isDynamic || sb.state.destroyed || !sb.state.traits.has('MovableBody')) continue;
      // Keep even distant and stasis starts. A fully charged release can
      // traverse the core within the very tick Rapier changes body type.
      let sample = this.starts.get(sb);
      if (!sample) {
        sample = {from: new THREE.Vector3(), lifted: false};
        this.starts.set(sb, sample);
      }
      const from = sample.from.copy(sb.body.translation());
      if (sb.state.isStasis || from.distanceToSquared(center) >= pullRange ** 2 || this.blocked(from)) continue;
      pullDelta(center, from, pullRange, 36, Math.min(dt, this.remaining), this.impulse);
      // One small lift unplants walking feet so their grounded AI steering
      // won't overwrite the physical drift on each subsequent frame.
      if (sb.selfPropelled && from.distanceToSquared(center) < 5.5 ** 2 && !sample.lifted) {
        this.impulse.y += 3.2;
        sample.lifted = true;
      }
      if (this.impulse.lengthSq()) sb.body.applyImpulse(this.impulse.multiplyScalar(sb.body.mass()), true);
    }
  }

  private consumeFuel() {
    const { center } = this.glow;
    // Dominant wells, respawns, or a full world reset can retire a body
    // between the two phases. Walk the live list before dereferencing Rapier.
    for (const sb of this.physics.bodies) {
      const from = this.starts.get(sb)?.from;
      if (!from || !canOverload(sb.state, this.physics.isChargedLaunch(sb)) ||
          from.distanceToSquared(center) <= coreRadius ** 2 ||
          !crossesCore(center, coreRadius, from, sb.body.translation()) || this.blocked(from)) continue;

      if (sb.state.traits.has('VolatileOriginium')) {
        this.physics.destroyBody(sb, true);
      } else {
        // Spend the charge/fire but keep the actual puzzle cargo in play.
        sb.fullyChargedUntil = undefined;
        if (sb.state.isBurning) {
          sb.state.isBurning = false;
          sb.burnRemaining = undefined;
          sb.state.temperature = 0;
        }
      }
      return true;
    }
    return false;
  }

  private overload() {
    const { center } = this.glow;
    this.glow.collapse = Number.EPSILON;
    for (const sb of this.physics.bodies) {
      if (sb.state.destroyed || !sb.state.traits.has('CombatUnit')) continue;
      const pos = this.physics.getBodyPos(sb);
      if (pos.distanceToSquared(center) > burstRadius ** 2 || this.blocked(pos)) continue;
      // Kinetic T2 would also apply stasis. This burst should shatter ice
      // and respect armour, immunity and stagger via the usual resolver.
      this.physics.applyStimulusToBody(sb, {
        phase: 'kinetic', tier: 't1', thermalDelta: 0, kineticImpulse: 6,
        baseDamage: 120, isExplosion: true,
      }, this.offset.normalize());
    }
    this.physics.callbacks.onReactionLog('微型引力井过载！奇点冲击扩散', 'kinetic');
    this.onOverload?.(center);
  }

  afterStep(dt: number, highEffects = true) {
    if (!this.view.root.parent || dt <= 0) return;
    if (this.active) {
      this.glow.age += dt;
      if (this.consumeFuel()) this.overload();
      else if (this.glow.age >= playerWellDuration - 1e-6) {
        this.physics.spawnBurst(this.glow.center, 0x5be8ff, highEffects ? 13 : 5);
        this.clear();
        return;
      }
    }
    if (this.glow.collapse) {
      this.glow.collapse += dt / .65;
      if (this.glow.collapse >= 1) { this.clear(); return; }
    }
    this.show(highEffects);
  }

  private show(highEffects: boolean) {
    const { age, collapse } = this.glow;
    const t = (age * 1.25) % 1;
    this.view.update(age, playerWellDuration, coreRadius, highEffects, collapse);
    const closing = collapse ? 0 : smoothstep(age, playerWellDuration - .25, playerWellDuration);
    this.view.root.scale.multiplyScalar(1 - .87 * closing);
    this.ring.position.y = -.55;
    this.ring.rotation.y = age * .82;
    this.ring.scale.setScalar(collapse ? 1 + (burstRadius / coreRadius - 1) * smoothstep(collapse, .24, .76)
      : 3.65 - 1.58 * t);
    this.ring.material.opacity = collapse ? 1 - smoothstep(collapse, .36, .8) : .95 * Math.sin(Math.PI * t);
  }
}
