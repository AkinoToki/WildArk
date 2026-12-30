import * as THREE from 'three';
import { PHASE_CONFIGS } from '../arts/EnergyCircuit';
import type { ImpactEvent } from '../core/ImpactEvent';
import type { PlayerController } from '../player/PlayerController';
import { FieldLights } from './FieldLights';

const { smoothstep, damp } = THREE.MathUtils;
const beats = {
  // Camera impulse, pose hold (seconds), peak light power, light lifetime.
  hurt:      [.67, .028,  5, .14],
  melee:     [.24, .050,  5, .13],
  cast:      [.18, .025,  8, .19],
  explosion: [.95, .055, 22, .35],
  charge:    [.30, .044,  7, .15],
  release:   [.88, .072, 15, .24],
  shatter:   [.56, .048, 13, .19],
  reflect:   [.64, .055, 12, .15],
  returnHit: [.56, .035, 10, .22],
  land:      [.83,    0,  0,   0],
  reflex:    [.28,    0,  6, .14],
} satisfies Record<ImpactEvent['kind'], number[]>;

/** The controller sees the unmodified camera. Only the rendered frame and
 * floating labels see a kick. The real-time clock bounds flash and pose hold
 * even when the world is at 0.25x. Never pause Rapier or queue input. */
export class ImpactFeedback {
  readonly lights: FieldLights;
  readonly light = new THREE.PointLight(0xffffff, 0, 9, 2);
  motion = 1;
  private hold = 0;
  private lead = 0;
  private cooldown = 0;
  private kick = 0;
  private side = 0;
  private clock = 0;
  private zoom = 0;
  private aiming = false;
  private steady = false;

  /** Shared by the direct-render overlay and the GI+ compositor. */
  get speedFeel() {
    return this.aiming ? 0 : this.motion * this.zoom / 11;
  }
  private power = 0;
  private duration = 0;
  private remaining = 0;
  private readonly baseRotation = new THREE.Quaternion();
  private baseFov = 60;
  private readonly wash = new THREE.Color();

  constructor(scene: THREE.Scene) {
    this.lights = new FieldLights(scene);
    // The light count stays fixed. No shader recompilation on the first cast.
    this.light.name = 'Arts bounce';
    scene.add(this.light);
  }

  reset(): void {
    this.hold = this.lead = this.cooldown = this.kick = this.clock = this.zoom = 0;
    this.aiming = this.steady = false;
    this.light.intensity = this.remaining = this.power = 0;
    this.lights.reset();
  }

  emit(e: ImpactEvent, player: THREE.Vector3): void {
    const distance = player.distanceTo(e.position);
    const [kick, hold, power, lifetime] = beats[e.kind];
    const level = e.strength * (1 - smoothstep(distance, 4, 24));
    // Weight the contact flash toward nearby contacts in a chain.
    const priority = .35 + .65 * (1 - smoothstep(distance, 4, 36));
    const oldPriority = .35 + .65 * (1 - smoothstep(player.distanceTo(this.light.position), 4, 36));
    if (power && power * e.strength * priority >= this.light.intensity * oldPriority) {
      this.light.position.copy(e.position);
      this.light.position.y += e.kind === 'explosion' ? 1.4 : .55;
      this.light.color.set(e.kind === 'reflect' ? 0x58faff : PHASE_CONFIGS[e.phase].colorHex);
      this.light.distance = 5 + e.radius;
      this.light.intensity = this.power = power * e.strength;
      this.remaining = this.duration = lifetime;
    }
    if (kick * level > this.kick) {
      this.clock = 0;
      this.kick = kick * level;
      this.side = Math.sin(e.position.x * 2.1 + e.position.z * .4 + .9);
    }
    if (level > .24 && hold && this.cooldown <= 0) {
      // Let the leading edge of the swing appear before holding its pose.
      if (!this.hold && (e.kind === 'charge' || e.kind === 'melee')) this.lead = .045;
      this.hold = Math.max(this.hold, hold * level);
    }
  }

  // Brief mechanical contact. No hit stop, damage flash or combat rewards.
  relayClick() {
    if(this.kick>.23)return;
    this.clock=0;
    this.kick=.23;
    this.side=.5;
  }

  beginFrame(realDt: number, slow: boolean): number {
    this.cooldown = Math.max(0, this.cooldown - realDt);
    this.clock += realDt;
    this.kick = this.kick < .0005 ? 0 : this.kick * Math.exp(-13 * realDt);
    if (this.remaining > 0) {
      this.remaining = Math.max(0, this.remaining - realDt);
      this.light.intensity = this.power * (this.remaining / this.duration) ** 2;
    }
    if (slow || this.motion === 0) this.lead = this.hold = 0;
    const lead = Math.min(realDt, this.lead);
    this.lead -= lead;
    const paused = Math.min(realDt - lead, this.hold);
    this.hold -= paused;
    if (paused) this.cooldown = .09;
    return realDt - paused;
  }

  // The supplied GLB uses an unlit atlas. Add a subdued spill instead of
  // changing its material or baking lighting into the texture.
  operatorLight(sun: THREE.Color, position: THREE.Vector3): THREE.Color {
    const d2 = position.distanceToSquared(this.light.position);
    const k = this.light.intensity * .12 * Math.max(0, 1 - d2 / this.light.distance ** 2) / (2 + d2);
    return this.wash.copy(this.light.color).multiplyScalar(k).add(sun);
  }

  update(dt: number, realDt: number, player: PlayerController, pull = 0): void {
    this.steady = player.steadyCam;
    if (!this.motion || player.locomotion === 'defeated') {
      this.zoom = 0;
      return;
    }
    const { x, y, z } = player.velocity;
    const speed = Math.hypot(x,z);
    let travel = 0;
    switch (player.locomotion) {
      case 'riding':
        travel = 10 * smoothstep(speed, 10, 21);
        break;
      case 'gliding':
        // The glider levels out at -2.6 m/s. Wind can add 4 m/s of forward speed.
        travel = 8 * smoothstep(-y, 0, 2.6) * smoothstep(speed, 4, 15);
        break;
      case 'rolling':
      case 'dodging':
        travel = 7 * smoothstep(speed, 3, 13);
        break;
    }
    const reflex = 6 * smoothstep(player.tacticalReflexTimer, 0, .4);
    // Use the dominant cue so a perfect dodge in a well cannot stack FOV kicks.
    const target = Math.max(travel,reflex,11 * THREE.MathUtils.clamp(pull,0,1));
    this.zoom = damp(this.zoom,target,target > this.zoom ? 16 : 6,realDt);
    if (this.zoom < .01) this.zoom = 0;
  }

  applyCamera(camera: THREE.PerspectiveCamera, aiming: boolean): void {
    this.baseRotation.copy(camera.quaternion);
    this.baseFov = camera.fov;
    this.aiming = aiming;
    // Aimed shots keep the exact projection used by CastPreview.
    const k = aiming ? 0 : this.kick * this.motion * (this.steady ? .35 : 1);
    camera.rotateX(.019 * k * Math.cos(this.clock * 69));
    camera.rotateY(.011 * k * this.side * Math.cos(this.clock * 44));
    camera.fov += Math.min(11,11 * this.speedFeel + k * 1.4);
    if (camera.fov !== this.baseFov) camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }

  restoreCamera(camera: THREE.PerspectiveCamera): void {
    camera.quaternion.copy(this.baseRotation);
    if (camera.fov !== this.baseFov) {
      camera.fov = this.baseFov;
      camera.updateProjectionMatrix();
    }
    camera.updateMatrixWorld();
  }
}
