import * as THREE from 'three';
import { canCombatUnitAct } from '../arts/ChemistryEngine';
import type { PhysicsWorld, SandboxBody } from '../physics/PhysicsWorld';
import type { PlayerController } from '../player/PlayerController';
import { AstraFlare } from '../visuals/AstraFlare';
import type { AstraRig } from '../visuals/AstraRig';
import { AstraBrain, astraHeight, flareRelease } from './AstraBrain';

const center = new THREE.Vector3(-20, 0, 24);
export const astraLanding = new THREE.Vector3(center.x, 0, center.z + 6);
const halfHeight = astraHeight / 2;
// The casting silhouette, focus and original hit shape were authored at 1.60 m.
const poseScale = astraHeight / 1.6;
const health = 900;

type Actor = Pick<PlayerController, 'position' | 'hp' | 'locomotion' | 'lockedTarget' | 'sound'>;
type Pose = Pick<AstraRig, 'root' | 'update' | 'reset'>;

/** One cached skinned model, a fresh Rapier body for each deployment. No async
 * callback touches the world: Backspace may rebuild it while the GLB decodes. */
export class AstraEncounter {
  private readonly brain = new AstraBrain(center.x, center.z);
  private readonly root = new THREE.Group();
  private readonly feet = new THREE.Group();
  private readonly next = new THREE.Vector3();
  private readonly origin = new THREE.Vector3();
  private readonly shot = new THREE.Vector3();
  private flare?: AstraFlare;
  private rig?: Pose;
  private loading?: Promise<void>;
  private requested = false;
  private lastHp = health;
  private flash = 0;
  private controlTime = 0;
  private immunity = 0;
  private altitude = .42;
  private age = 0;
  unit?: SandboxBody;
  failed = false;

  constructor(private readonly physics: PhysicsWorld, private readonly load: () => Promise<Pose>) {
    this.root.name = 'Astra encounter';
    this.feet.position.y = -halfHeight;
    this.root.add(this.feet);
  }

  get pending() { return this.requested && !this.unit; }
  get engaged() { return this.requested && !this.unit?.state.destroyed; }
  get casting() { return this.brain.flareTime > 0 && this.brain.flareTime < flareRelease; }

  summon() {
    this.requested = true;
    this.failed = false;
    if (this.rig || this.loading) return this.loading;
    return this.loading = this.load().then(rig => {
      this.flare = new AstraFlare();
      this.flare.root.scale.setScalar(poseScale);
      this.feet.add(rig.root, this.flare.root);
      this.rig = rig;
    }).catch(error => {
      console.warn('Astra could not load.', error);
      this.failed = this.requested;
      this.requested = false;
    }).finally(() => { this.loading = undefined; });
  }

  /** Called as part of the full arena reset, after old bodies have been removed. */
  reset() {
    this.unit = undefined;
    this.failed = this.requested = false;
    this.flare?.update(0, false);
    this.rig?.reset();
    this.root.rotation.set(0, 0, 0);
    this.feet.rotation.set(0, 0, 0);
    this.brain.reset();
    this.flash = this.controlTime = this.immunity = this.age = 0;
    this.altitude = .42;
    this.lastHp = health;
  }

  beforeStep(dt: number, player: Actor) {
    if (!this.requested || !this.rig || this.unit?.state.destroyed) return;
    if (!this.unit) {
      this.next.copy(center).y = halfHeight + this.altitude;
      this.unit = this.physics.addKinematicUnit(this.next, new THREE.Vector3(.48 * poseScale, halfHeight, .4 * poseScale),
        this.root, 'Astra', health);
      if (player.position.distanceToSquared(center) <= 24 ** 2) player.lockedTarget = this.unit;
    }
    const { state, body } = this.unit;
    const active = player.hp > 0 && player.locomotion !== 'defeated' &&
      player.position.distanceToSquared(center) < 18 ** 2 && player.position.z >= 16;
    const started = this.brain.clip !== 'Boss_Flare';
    this.brain.update(dt, state, player.position, active);
    if (started && this.brain.clip === 'Boss_Flare') player.sound.playReady('cryo');

    // Only the stationary poses float. Planted footsteps use the calibrated
    // GLB stride, and the collider follows the same vertical displacement.
    if (canCombatUnitAct(state)) {
      this.age += dt;
      const floating = this.brain.clip === 'Idle' || this.brain.clip === 'Boss_Flare';
      const target = floating ? .48 + .1 * Math.sin(this.age * 2.2) : 0;
      this.altitude = THREE.MathUtils.damp(this.altitude, target, 12, dt);
    }
    this.next.set(this.brain.x, halfHeight + this.altitude, this.brain.z);
    body.setNextKinematicTranslation(this.next);
    this.feet.rotation.y = this.brain.yaw;
  }

  afterStep(dt: number, player: Actor, sun: THREE.Color, highEffects: boolean) {
    if (!this.unit || !this.rig || !this.flare) return;
    const { state } = this.unit;
    if (state.destroyed) {
      if (this.lastHp > 0) {
        this.lastHp = 0;
        this.physics.spawnBurst(this.root.position, 0x338aff, highEffects ? 48 : 12);
        player.sound.playShatter();
      }
      if (player.lockedTarget === this.unit) player.lockedTarget = null;
      return;
    }

    // Contacts during this very physics tick (including a reflected pulse)
    // can still cancel a release. Never fire through an active control flag.
    const stopped = !canCombatUnitAct(state);
    if (stopped || player.hp <= 0) this.brain.update(0, state, player.position, false);
    this.flash = state.hp < this.lastHp ? 1 : Math.max(0, this.flash - dt * 6);
    this.lastHp = state.hp;
    this.flare.update(this.brain.flareTime, highEffects);
    this.rig.update(dt, this.brain.clip, this.flash, sun);
    if (this.brain.fired && !stopped && player.hp > 0) {
      this.origin.set(0, 1.12 * poseScale - halfHeight, .78 * poseScale).applyQuaternion(this.feet.quaternion).add(this.root.position);
      this.shot.copy(player.position).y += .96;
      this.shot.sub(this.origin).normalize().multiplyScalar(10);
      this.physics.spawnEnemyProjectile(this.origin, this.shot, {owner: this.unit, style: 'astra'});
      player.sound.playCast('cryo', true);
    }

    // Cap a continuous chain of hard control. A shatter can end it early.
    this.immunity = Math.max(0, this.immunity - dt);
    if (state.isBound || state.isFrozen || state.isStasis) this.controlTime += dt;
    if (this.controlTime > 0 && (this.controlTime >= 2.2 || !stopped)) {
      if (state.isFrozen) state.temperature = 0;
      state.isBound = state.isFrozen = state.isStasis = false;
      state.stasisTimer = state.boundTimer = this.controlTime = 0;
      this.immunity = 8;
    }
    state.resistsControl = this.immunity > 0;
  }
}
