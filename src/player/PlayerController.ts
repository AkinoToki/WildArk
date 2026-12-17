import * as THREE from 'three';
import chemistryRulesData from '../../data/chemistry_rules.json';
import { EnergyCircuit, PHASE_CONFIGS, PHASE_ORDER } from '../arts/EnergyCircuit';
import type { PhaseId } from '../arts/types';
import type { InputSnapshot } from '../core/InputManager';
import type { SoundSynth } from '../core/SoundSynth';
import type { PhysicsWorld, SandboxBody } from '../physics/PhysicsWorld';
import { FlightDrive } from './FlightDrive';
import { PlayerDamage } from './PlayerDamage';
import { FocusTarget } from './FocusTarget';
import { floeSite } from '../physics/IcePlacement';
import { aimCast, HIGH_ART_THRESHOLD, takesFrostHit } from './CastTarget';
import { Traversal } from './Traversal';

const RULES = chemistryRulesData;
const FLIGHT_CEILING = 34;

export type LocomotionState = 'grounded' | 'airborne' | 'gliding' | 'climbing' | 'riding' | 'dodging'
  | 'crouching' | 'rolling' | 'defeated';

export interface PlayerHudState {
  phase: PhaseId;
  sp: Record<PhaseId, number>;
  hp: number;
  maxHp: number;
  locomotion: LocomotionState;
  aiming: boolean;
  highArtReady: boolean;
  chargeRatio: number; // 0..1 for T2 Brush/Arts Charge Ring
  lockedTargetLabel: string | null;
  lockPoint: THREE.Vector3 | null;
  targetHealth: number;
  hasCore: boolean;
  t2Cost: number;
  castCost: number;
  castLabel: string;
  hitFlash: number;
  yawDeg: number;
  position: THREE.Vector3;
  tacticalReflexTimer: number;
  pendingTetherLabel: string | null;
}

export class PlayerController {
  public readonly group = new THREE.Group();
  public readonly camera: THREE.PerspectiveCamera;
  public readonly energy: EnergyCircuit;
  public readonly sound: SoundSynth;
  public readonly physics: PhysicsWorld;

  public position = new THREE.Vector3(0, 1.5, 22);
  public velocity = new THREE.Vector3();
  public yaw = 0; // radians (0 faces -Z North)
  public pitch = 0.08;
  public activePhase: PhaseId = 'thermal';
  public locomotion: LocomotionState = 'grounded';
  public rollProgress = 0;
  public get mantleProgress(): number { return this.traversal.mantleProgress; }
  public hp = 5;
  public readonly maxHp = 5;

  public readonly flight = new FlightDrive();
  public readonly damage = new PlayerDamage(this);
  private readonly focus = new FocusTarget();
  public lockedTarget: SandboxBody | null = null;
  public tacticalReflexTimer = 0;
  public chargeRatio = 0;
  public get highArtReady(): boolean {
    return this.chargeRatio >= HIGH_ART_THRESHOLD && this.energy.canAfford(this.activePhase, 't2');
  }

  public readonly staffGroup = new THREE.Group();
  public staffCrystalMat!: THREE.MeshStandardMaterial;
  public readonly gliderMesh = new THREE.Group();
  public get swinging(): boolean { return this.swingTimer > 0; }
  public swingTimer = 0;
  public swingDuration = 0;
  public castTimer = 0;
  public heavyCast = false;
  private dodgeTimer = 0;
  private dodgeDir = new THREE.Vector3();
  private readonly traversal: Traversal;
  private rollReadyAt = 0;
  private nextGrabAt = 0;
  private cameraDrop = 0;
  private coyoteTimer = 0;
  private lastPadBounce = -10;
  private elapsed = 0;
  private sensitivity = 0.0024;

  // Any replacement rig can provide the point where the visual trail begins.
  public castSocket!: THREE.Object3D;
  public onCastHit?: (point: THREE.Vector3, phase: PhaseId, charged: boolean) => void;
  public onCastEffect?: (msg: string, phase?: PhaseId, comboId?: string) => void;

  constructor(
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    physics: PhysicsWorld,
    energy: EnergyCircuit,
    sound: SoundSynth
  ) {
    this.camera = camera;
    this.physics = physics;
    this.traversal = new Traversal(physics);
    this.energy = energy;
    this.sound = sound;
    this.buildOperatorMesh();
    scene.add(this.group);
    this.resetPosition();
  }

  public resetPosition(): void {
    this.position.set(0, 1.4, 22);
    this.velocity.set(0, 0, 0);
    this.yaw = 0;
    this.pitch = 0.08;
    this.locomotion = 'grounded';
    this.traversal.reset();
    this.group.rotation.y = 0;
    this.rollProgress = this.nextGrabAt = this.rollReadyAt = this.cameraDrop = 0;
    this.coyoteTimer = this.dodgeTimer = this.swingTimer = this.swingDuration = this.castTimer = 0;
    this.heavyCast = false;
    this.hp = this.maxHp;
    this.focus.reset();
    this.damage.reset();
    this.flight.refill();
    this.lockedTarget = null;
    this.tacticalReflexTimer = 0;
    this.chargeRatio = 0;
    this.energy.resetAll();
  }

  /**
   * Stylized Rhodes Island Field Operator inspired by Amonitto (@rT8ChfHbFiesRdN):
   * crisp pop-industrial charcoal jacket, off-white tactical collar/scarf,
   * Rhodes cyan visor accent, chunky silhouette, and Quad-Phase Originium Staff.
   */
  private buildOperatorMesh(): void {
    const charcoal = new THREE.MeshStandardMaterial({ color: 0x22262e, roughness: 0.6 });
    const offWhite = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.45 });
    const rhodesCyan = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0ea5e9,
      emissiveIntensity: 0.55,
    });
    const skin = new THREE.MeshStandardMaterial({ color: 0xfde2c8, roughness: 0.65 });
    const darkHair = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.7 });

    // Torso / Tactical Jacket
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.88, 0.42), charcoal);
    torso.position.y = 1.05;
    torso.castShadow = true;
    this.group.add(torso);

    // Crisp off-white Rhodes Island tactical scarf/collar & shoulder stripe
    const collar = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.22, 0.48), offWhite);
    collar.position.y = 1.44;
    this.group.add(collar);

    const badge = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.24, 0.44), rhodesCyan);
    badge.position.set(0.32, 1.15, 0);
    this.group.add(badge);

    // Tactical Backpack
    const pack = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.56, 0.26), offWhite);
    pack.position.set(0, 1.12, 0.3);
    pack.castShadow = true;
    this.group.add(pack);

    // Head + stylized hood/visor
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.5, 0.48), skin);
    head.position.y = 1.82;
    head.castShadow = true;
    this.group.add(head);

    const hairCap = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.34, 0.54), darkHair);
    hairCap.position.set(0, 1.98, 0.04);
    this.group.add(hairCap);

    // Expressive tactical cat/fox ear silhouette (Arknights staple!)
    for (const sx of [-0.2, 0.2]) {
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.26, 4), darkHair);
      ear.position.set(sx, 2.26, 0.02);
      ear.rotation.z = sx > 0 ? -0.18 : 0.18;
      this.group.add(ear);
    }

    // Legs / chunky tactical boots (Dripknights nod!)
    for (const sx of [-0.18, 0.18]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.62, 0.26), charcoal);
      leg.position.set(sx, 0.36, 0);
      leg.castShadow = true;
      this.group.add(leg);
      const boot = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.18, 0.36), offWhite);
      boot.position.set(sx, 0.1, -0.04);
      this.group.add(boot);
    }

    // Quad-Phase Originium Arts Staff
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 2.2, 8), charcoal);
    pole.position.y = 0.85;
    this.staffGroup.add(pole);

    this.staffCrystalMat = new THREE.MeshStandardMaterial({
      color: 0xff5b3a,
      emissive: 0xff5b3a,
      emissiveIntensity: 0.9,
      roughness: 0.15,
    });
    const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.26, 0), this.staffCrystalMat);
    crystal.position.y = 2.02;
    this.staffGroup.add(crystal);
    this.castSocket = crystal;

    const halo = new THREE.Mesh(
      new THREE.TorusGeometry(0.38, 0.04, 6, 16),
      new THREE.MeshBasicMaterial({ color: 0xf8fafc })
    );
    halo.position.y = 2.02;
    this.staffGroup.add(halo);

    this.staffGroup.position.set(0.55, 0.25, -0.15);
    this.group.add(this.staffGroup);

    // Deployable Rhodes Cyan Originium Glider Wings
    const wingMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.7,
      side: THREE.DoubleSide,
    });
    for (const sx of [-1, 1]) {
      const wing = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.05, 0.65), wingMat);
      wing.position.set(sx * 0.95, 1.85, 0.25);
      wing.rotation.z = sx * -0.14;
      this.gliderMesh.add(wing);
    }
    this.gliderMesh.visible = false;
    this.group.add(this.gliderMesh);
  }

  public setPhase(phase: PhaseId): void {
    if (this.activePhase === phase) return;
    this.activePhase = phase;
    const cfg = PHASE_CONFIGS[phase];
    this.staffCrystalMat.color.set(cfg.colorHex);
    this.staffCrystalMat.emissive.set(cfg.colorHex);
    this.sound.playUiSwitch(phase);
  }

  public triggerTacticalReflex(): void {
    if (this.tacticalReflexTimer > 0 || this.hp <= 0) return;
    this.tacticalReflexTimer = 1.75;
    this.sound.playTacticalReflex();
    this.physics.callbacks.onImpact?.({ kind: 'reflex', phase: 'cryo', position: this.position,
      direction: this.dodgeDir, radius: 1.8, strength: .78 });
    this.onCastEffect?.('战术神经加速触发！（Tactical Reflex · 慢动作反击窗口）', 'cryo', 'tactical_reflex_dodge');
  }

  public getTimeScale(): number {
    if (this.tacticalReflexTimer > 0) return 0.25;
    return 1.0;
  }

  // Only preview from a standing surface. Never use a preview to revive a player.
  public toggleDefeatPreview(): void {
    if (this.hp <= 0) return;
    if (this.locomotion === 'grounded') this.locomotion = 'defeated';
    else if (this.locomotion === 'defeated') this.locomotion = 'grounded';
  }

  public update(rawDt: number, input: InputSnapshot, wheelOpen: boolean, poseDt = rawDt): void {
    this.elapsed += rawDt;
    const dt = Math.min(rawDt, 0.05);
    this.damage.beginFrame(dt);

    // Only the pose clock can pause on contact. Casting, travel and input use dt.
    this.swingTimer = Math.max(0, this.swingTimer - poseDt);
    this.castTimer = Math.max(0, this.castTimer - poseDt);

    // 1. Camera look, also available during the clip preview.
    if (!wheelOpen) {
      this.yaw -= input.mouseDX * this.sensitivity;
      this.pitch = THREE.MathUtils.clamp(this.pitch + input.mouseDY * this.sensitivity, -.55, 1.05);
    }

    if (this.hp <= 0 || this.locomotion === 'defeated') {
      this.locomotion = 'defeated';
      this.traversal.reset();
      this.lockedTarget = null;
      this.chargeRatio = this.tacticalReflexTimer = this.swingTimer = this.castTimer = this.rollProgress = 0;
      this.velocity.set(0, Math.min(0,this.velocity.y) - 24 * dt, 0);
      this.traversal.move(this.position, this.velocity, dt, false);
      this.updateVisuals(dt,input);
      this.updateCamera(false,dt);
      return;
    }

    if (this.tacticalReflexTimer > 0) {
      this.tacticalReflexTimer = Math.max(0, this.tacticalReflexTimer - dt);
    }

    // 2. Phase switching
    if (input.selectSlot !== null) {
      this.setPhase(PHASE_ORDER[input.selectSlot - 1]);
    } else if (input.cyclePhasePressed) {
      const idx = (PHASE_ORDER.indexOf(this.activePhase) + 1) % PHASE_ORDER.length;
      this.setPhase(PHASE_ORDER[idx]);
    }

    // 3. Lock-on toggle
    if (input.lockOnPressed) {
      if (this.lockedTarget) {
        this.lockedTarget = null;
      } else {
        this.lockedTarget = this.focus.acquire(this.physics, this.camera, this.position);
        if (!this.lockedTarget) this.onCastEffect?.('视野内没有可锁定的目标');
      }
      this.sound.playUiSwitch();
    }
    if (this.lockedTarget && !this.focus.retain(this.physics, this.camera, this.position, this.lockedTarget, dt)) {
      this.lockedTarget = null;
    }

    // 4. Toggle R-Key Anti-Gravity Arts Skimmer (御杖飞行)
    if (input.ridePressed && !this.flight.unlocked) {
      this.onCastEffect?.('重启寒湖信标后解锁反重力御杖飞行');
    } else if (input.ridePressed && this.locomotion !== 'rolling' &&
        (this.locomotion !== 'crouching' || this.traversal.canStand(this.position))) {
      this.traversal.reset();
      this.coyoteTimer = 0;
      if (this.locomotion === 'riding') {
        this.locomotion = 'airborne';
      } else {
        // A mid-air remount can brake a fall but cannot supply free lift.
        const takeoff = !this.flight.limited || this.locomotion === 'grounded' || this.locomotion === 'crouching';
        this.velocity.y = Math.max(this.velocity.y, takeoff ? 4.5 : 0);
        this.locomotion = 'riding';
        this.sound.playCast(this.activePhase, true);
        this.onCastEffect?.('御杖飞行 · Space 爬升 / C 下降 / Shift 加速 / R 降落', this.activePhase, 'arts_skimmer_flight');
      }
    }

    // 5. Update locomotion state machine
    this.updateLocomotion(dt, input);
    if (this.locomotion === 'grounded' || this.locomotion === 'crouching' || this.locomotion === 'gliding') {
      this.flight.refill();
    }

    // 6. Combat & Originium Arts casting
    if (this.locomotion === 'rolling') {
      this.chargeRatio = 0;
    } else if (!wheelOpen) {
      this.updateCasting(dt, input);
    }

    // 7. SP floor regen & visual updates
    this.energy.tick(dt);
    this.updateVisuals(dt, input);
    this.updateCamera(input.aimHeld, dt);
  }

  private updateLocomotion(dt: number, input: InputSnapshot): void {
    const forward = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    const moveDir = new THREE.Vector3()
      .addScaledVector(forward, -input.moveZ)
      .addScaledVector(right, input.moveX);
    if (moveDir.lengthSq() > 0.01) moveDir.normalize();

    // Check near-miss projectile for Tactical Reflex during dodge!
    if (this.locomotion === 'dodging') {
      this.velocity.copy(this.dodgeDir).multiplyScalar(15.5);
      const supported = this.traversal.move(this.position, this.velocity, Math.min(dt, this.dodgeTimer), false);
      this.clampArenaBounds();
      this.dodgeTimer -= dt;
      for (const ep of this.physics.enemyProjectiles) {
        if (!ep.reflected && ep.position.distanceTo(this.position) < 3.6 && this.tacticalReflexTimer <= 0) {
          this.triggerTacticalReflex();
        }
      }
      if (this.dodgeTimer <= 0) {
        this.locomotion = supported ? 'grounded' : 'airborne';
        this.velocity.set(0, 0, 0);
      }
      return;
    }

    // Check Surface Patches under player (ice slide / repulsion pad / thermal updraft)
    let onIce = false;
    let inUpdraft = this.physics.meadow.hasUpdraft(this.position) || this.physics.climate.hasSteam(this.position);
    for (const patch of this.physics.patches) {
      const horiz = Math.hypot(this.position.x - patch.position.x, this.position.z - patch.position.z);
      const dy = this.position.y - patch.position.y;
      if (patch.hasUpdraft && horiz <= RULES.sandbox.updraftRadius && dy >= -.5 && dy <= RULES.sandbox.updraftHeight) {
        inUpdraft = true;
      }
      if (this.locomotion === 'riding') continue;
      if (patch.kind === 'ice_slide' && horiz <= patch.radius + 0.5 && Math.abs(dy) < 1.6) {
        onIce = true;
      } else if (
        patch.kind === 'repulsion_pad' &&
        this.position.distanceTo(patch.position) <= patch.radius + 0.85 &&
        this.elapsed - this.lastPadBounce > 0.32
      ) {
        this.lastPadBounce = this.elapsed;
        this.traversal.reset();
        this.coyoteTimer = 0;
        this.rollProgress = 0;
        this.nextGrabAt = this.elapsed + .45;
        this.velocity.copy(patch.normal).multiplyScalar(RULES.sandbox.repulsionLaunchSpeed * this.physics.climate.padScale);
        if (patch.normal.y < 0.4) {
          // Wall bounce gives upward boost for canyon wall-jumping!
          this.velocity.y = Math.max(this.velocity.y, 12.0);
        }
        this.locomotion = 'airborne';
        this.sound.playBounce();
        this.physics.spawnBurst(this.position, 0xfacc15, 12);
        this.onCastEffect?.(this.physics.climate.state.wind > .65 ? '强风助推　空中按 Space 展翼顺风滑翔' : '斥力弹板跃迁！空中按 Space 可展开源石滑翔翼', 'kinetic', 'player_repulsion_jump');
      }
    }

    // R-Key Anti-Gravity Arts Skimmer flight
    const ascending = this.locomotion === 'riding' && input.jumpHeld && !input.descendHeld && this.position.y < FLIGHT_CEILING;
    const lift = this.flight.advance(dt, ascending, inUpdraft, this.physics.climate.state.wind);
    if (this.locomotion === 'riding') {
      const speed = input.sprint ? 21 : 13.5;
      const targetVx = moveDir.x * speed;
      const targetVz = moveDir.z * speed;
      this.velocity.x = THREE.MathUtils.lerp(this.velocity.x, targetVx, 6 * dt);
      this.velocity.z = THREE.MathUtils.lerp(this.velocity.z, targetVz, 6 * dt);
      const climb = input.descendHeld && !input.jumpHeld ? -1 : lift;
      const targetVy = climb !== 0 ? climb * 9.5 : Math.sin(this.elapsed * 3) * 0.4;
      this.velocity.y = THREE.MathUtils.lerp(this.velocity.y, targetVy, 5 * dt);

      if (this.traversal.move(this.position, this.velocity, dt, false)) this.flight.refill();
      this.position.y = Math.max(1.2, Math.min(FLIGHT_CEILING, this.position.y));
      if (Math.random() < 0.35) {
        const cfg = PHASE_CONFIGS[this.activePhase];
        this.physics.spawnBurst(
          this.position.clone().add(new THREE.Vector3(0, 0.3, 0)),
          new THREE.Color(cfg.colorHex).getHex(),
          1
        );
      }
      this.clampArenaBounds();
      return;
    }

    if (this.locomotion === 'climbing') {
      this.locomotion = this.traversal.climb(this.position, this.velocity, input, dt);
      if (this.locomotion !== 'climbing') this.nextGrabAt = this.elapsed + .45;
      return;
    }

    if (input.letGoPressed) {
      if (this.locomotion === 'grounded') this.locomotion = 'crouching';
      else if (this.locomotion === 'crouching' && this.traversal.canStand(this.position)) this.locomotion = 'grounded';
    }
    const crouching = this.locomotion === 'crouching';
    const grounded = crouching || this.locomotion === 'grounded';
    if (input.rollPressed && grounded && this.elapsed >= this.rollReadyAt) {
      this.locomotion = 'rolling';
      this.dodgeDir.copy(moveDir.lengthSq() > 0 ? moveDir : forward);
      this.group.rotation.y = Math.atan2(-this.dodgeDir.x, -this.dodgeDir.z);
      this.coyoteTimer = 0;
      this.velocity.set(0, 0, 0);
      this.sound.playUiSwitch();
    }
    if (this.locomotion === 'rolling') {
      // Integrate a front-loaded ease curve for the same 4.2 m travel at every frame rate.
      const start = this.rollProgress;
      const end = this.rollProgress = Math.min(1, start + dt / .48);
      const distance = (end - start) + .6 * (Math.sin(end * Math.PI) - Math.sin(start * Math.PI)) / Math.PI;
      const fall = this.velocity.y - 24 * dt;
      this.velocity.copy(this.dodgeDir).multiplyScalar(4.2 * distance / Math.max(dt, 1e-6)).setY(fall);
      const supported = this.traversal.move(this.position, this.velocity, dt, true);
      this.clampArenaBounds();
      if (end >= 1) {
        this.velocity.x = this.velocity.z = this.rollProgress = 0;
        this.rollReadyAt = this.elapsed + .18;
        this.locomotion = !supported ? 'airborne' : this.traversal.canStand(this.position) ? 'grounded' : 'crouching';
      }
      return;
    }

    // Locked-on Dodge (Space)
    if (input.jumpPressed && this.lockedTarget && this.locomotion === 'grounded') {
      this.locomotion = 'dodging';
      this.coyoteTimer = 0;
      this.dodgeTimer = 0.26;
      this.dodgeDir.copy(moveDir.lengthSq() > 0.01 ? moveDir : right);
      this.sound.playUiSwitch();
      return;
    }

    if (!crouching && input.moveZ < 0 && !input.jumpPressed && !input.aimHeld &&
        this.elapsed >= this.nextGrabAt && this.traversal.grab(this.position, moveDir, this.group)) {
      this.locomotion = 'climbing';
      this.velocity.set(0, 0, 0);
      this.coyoteTimer = 0;
      return;
    }

    // Horizontal movement (smooth friction vs slippery ice slide!)
    // Tailwind helps an actively steered glide. Never drift when the player
    // releases the keys or change the trajectory of a puzzle object in flight.
    const tailwind = this.locomotion === 'gliding'
      ? Math.max(0,.8*moveDir.x-.6*moveDir.z)*this.physics.climate.state.wind : 0;
    const maxSpeed = (crouching ? 3.1 : input.sprint ? 12.2 : 8.2) + 4*tailwind;
    const accel = onIce ? 2.8 : grounded ? 18.0 : 7.5;
    const targetVx = moveDir.x * (onIce ? maxSpeed * 1.45 : maxSpeed);
    const targetVz = moveDir.z * (onIce ? maxSpeed * 1.45 : maxSpeed);

    if (moveDir.lengthSq() > 0.01) {
      this.velocity.x = THREE.MathUtils.lerp(this.velocity.x, targetVx, Math.min(1, accel * dt));
      this.velocity.z = THREE.MathUtils.lerp(this.velocity.z, targetVz, Math.min(1, accel * dt));
    } else if (!onIce) {
      const damp = grounded ? 14.0 : 1.5;
      this.velocity.x = THREE.MathUtils.lerp(this.velocity.x, 0, Math.min(1, damp * dt));
      this.velocity.z = THREE.MathUtils.lerp(this.velocity.z, 0, Math.min(1, damp * dt));
    } else {
      // Slide smoothly on ice!
      this.velocity.x *= Math.pow(0.75, dt);
      this.velocity.z *= Math.pow(0.75, dt);
    }

    // Jump & Mid-air Glide
    if (grounded) {
      this.coyoteTimer = 0.14;
    } else {
      this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
    }

    if (input.jumpPressed && (!crouching || this.traversal.canStand(this.position))) {
      if (this.coyoteTimer > 0) {
        this.velocity.y = 10.6;
        this.locomotion = 'airborne';
        this.coyoteTimer = 0;
        this.sound.playUiSwitch();
      } else if (this.locomotion === 'airborne') {
        this.locomotion = 'gliding';
      } else if (this.locomotion === 'gliding') {
        this.locomotion = 'airborne';
      }
    }

    // Gravity & Updraft lift
    if (this.locomotion === 'gliding') {
      if (inUpdraft) {
        this.velocity.y = Math.min(11.5, this.velocity.y + RULES.sandbox.updraftLiftAccel * dt);
      } else {
        this.velocity.y = Math.max(-2.6, this.velocity.y - 6.5 * dt);
      }
    } else {
      this.velocity.y -= 24.0 * dt;
    }

    // Integrate & resolve collisions against ground/platforms/walls
    const fallSpeed = -this.velocity.y;
    const supported = this.traversal.move(this.position, this.velocity, dt, this.locomotion === 'crouching');
    if (supported && !grounded && fallSpeed > 7) {
      const strength = THREE.MathUtils.clamp((fallSpeed - 6) / 16, .16, 1);
      this.physics.callbacks.onImpact?.({ kind: 'land', phase: 'kinetic', position: this.position,
        strength, radius: 1.35 + 4.1 * strength });
    }
    if (supported && !crouching) this.locomotion = 'grounded';
    else if (!supported && grounded) this.locomotion = 'airborne';
    this.clampArenaBounds();

    // Update character facing
    if (this.lockedTarget) {
      const toT = this.physics.getBodyPos(this.lockedTarget).sub(this.position);
      this.group.rotation.y = Math.atan2(-toT.x, -toT.z);
    } else if (input.aimHeld) {
      this.group.rotation.y = this.yaw;
    } else if (moveDir.lengthSq() > 0.02) {
      const targetYaw = Math.atan2(-moveDir.x, -moveDir.z);
      let diff = targetYaw - this.group.rotation.y;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.group.rotation.y += diff * Math.min(1, 12 * dt);
    }
  }

  private clampArenaBounds(): void {
    this.position.x = Math.max(-47, Math.min(47, this.position.x));
    this.position.z = Math.max(-47, Math.min(47, this.position.z));
  }

  private updateCasting(dt: number, input: InputSnapshot): void {
    const cfg = PHASE_CONFIGS[this.activePhase];

    if (input.aimHeld) {
      // Holding RMB: tap LMB -> T1 flick, hold LMB -> fill charge ring -> T2 High Arts!
      if (input.lmbHeld) {
        const before = this.chargeRatio;
        this.chargeRatio = Math.min(1, before + dt / 0.55);
        if (before < HIGH_ART_THRESHOLD && this.highArtReady) {
          this.sound.playReady(this.activePhase);
        }
      }
      if (input.lmbReleased) {
        if (this.chargeRatio >= HIGH_ART_THRESHOLD) {
          this.castTier2();
        } else {
          this.castTier1();
        }
        this.chargeRatio = 0;
      }
    } else {
      this.chargeRatio = Math.max(0, this.chargeRatio - dt * 4);
      // Not aiming: tap LMB -> T0 melee strike, hold >= 0.42s -> 360 Spin Attack!
      if (input.lmbReleased) {
        const isSpin = input.lmbHoldDuration >= 0.42;
        this.performMelee(isSpin, cfg.t0.baseDamage);
      }
    }
  }

  private performMelee(isSpin: boolean, baseDamage: number): void {
    this.swingTimer = this.swingDuration = isSpin ? 0.45 : 0.25;
    this.castTimer = 0;
    this.sound.playMelee(this.activePhase);
    const cfg = PHASE_CONFIGS[this.activePhase];
    const radius = isSpin ? 4.4 : 3.4;
    const forward = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    const center = this.position.clone().add(new THREE.Vector3(0, 1.0, 0));

    const brush = this.position.clone().addScaledVector(forward, isSpin ? 0 : 1.75);
    const brushRadius = this.activePhase === 'cryo' || this.activePhase === 'bio' ? 2.7 : 1.65;
    this.physics.reactMeadow(this.activePhase, brush, isSpin ? 3.8 : brushRadius);
    this.physics.spawnBurst(
      center.clone().addScaledVector(forward, isSpin ? 0 : 1.6),
      new THREE.Color(cfg.colorHex).getHex(),
      isSpin ? 18 : 8
    );

    let nearest: THREE.Vector3 | undefined;
    for (const sb of [...this.physics.bodies]) {
      if (sb.state.destroyed || (this.activePhase === 'cryo' && sb.isIceFloe)) continue;
      const bPos = this.physics.getBodyPos(sb);
      const toB = bPos.clone().sub(center);
      const dist = toB.length();
      if (dist > radius) continue;
      if (!isSpin && dist > 1.2 && toB.clone().normalize().dot(forward) < 0.15) continue;

      // Terrain slabs can be close to the player by origin. Only give contact
      // feedback for a real interactive target, once per sweep.
      if (!sb.state.isStasis && (sb.isDynamic || sb.state.traits.has('CombatUnit') ||
          sb.state.traits.has('BrittleRock') || sb.state.traits.has('Flammable')) &&
          (!nearest || dist < nearest.distanceTo(center))) nearest = bPos;
      this.physics.applyStimulusToBody(
        sb,
        {
          phase: this.activePhase,
          tier: 't0',
          thermalDelta: cfg.t0.thermalDelta * (isSpin ? 1.4 : 1.0),
          kineticImpulse: cfg.t0.kineticImpulse * (isSpin ? 1.5 : 1.0),
          baseDamage: Math.round(baseDamage * (isSpin ? 1.45 : 1.0)),
          isPhysicalImpact: true,
        },
        forward
      );
    }
    // A shore strike freezes the water in reach. Place it after the sweep
    // so this strike cannot also launch the player's new footing.
    if (this.activePhase === 'cryo' && this.position.y <= this.physics.waterBounds.surfaceY + .32) {
      const target = this.position.clone().addScaledVector(forward,3.1);
      const site = floeSite(this.physics,target);
      if (site && !this.physics.raycast(center,forward,3.1)) this.physics.spawnIceFloe(site);
    }
    if (nearest) this.physics.callbacks.onImpact?.({ kind: 'melee', phase: this.activePhase,
      position: nearest, direction: forward, strength: isSpin ? 1 : .5, radius: isSpin ? 1.8 : .95 });
  }

  private castTier1(): void {
    const { dir, hit, floe } = aimCast(this.physics, this.camera, false, this.activePhase);
    if (this.activePhase === 'cryo' && (floe === null || hit?.body?.isIceFloe)) {
      this.onCastEffect?.(hit?.body?.isIceFloe ? '这里已结冰，瞄准冰台外的水面继续铺冰' : '水面空间不足，换一处开阔水面', 'cryo');
      return;
    }
    if (!this.energy.trySpend(this.activePhase, 't1')) {
      this.onCastEffect?.('该相位技力（SP）不足！请切换相位或采集源石簇', this.activePhase);
      return;
    }
    this.heavyCast = false;
    this.castTimer = .24;
    this.swingTimer = 0;
    this.sound.playCast(this.activePhase, false);
    const cfg = PHASE_CONFIGS[this.activePhase];

    if (!hit) return;
    this.onCastHit?.(hit.point, this.activePhase, false);
    this.physics.reactMeadow(this.activePhase, hit.point, this.activePhase === 'thermal' ? 1.65 : 3);
    this.physics.spawnBurst(hit.point, new THREE.Color(cfg.colorHex).getHex(), 10);

    if (this.activePhase === 'thermal') {
      if (hit.body) {
        this.physics.applyStimulusToBody(
          hit.body,
          {
            phase: 'thermal',
            tier: 't1',
            thermalDelta: cfg.t1.thermalDelta,
            kineticImpulse: cfg.t1.kineticImpulse,
            baseDamage: cfg.t1.baseDamage,
          },
          dir
        );
      }
    } else if (this.activePhase === 'cryo') {
      if (floe) {
        this.physics.spawnIceFloe(floe);
      } else if (hit.body && takesFrostHit(hit.body)) {
        this.physics.applyStimulusToBody(
          hit.body,
          {
            phase: 'cryo',
            tier: 't1',
            thermalDelta: cfg.t1.thermalDelta,
            kineticImpulse: cfg.t1.kineticImpulse,
            baseDamage: cfg.t1.baseDamage,
          },
          dir
        );
      } else {
        const radius = 3*this.physics.climate.frostScale;
        this.physics.spawnSurfacePatch('ice_slide', hit.point, hit.normal, radius, false);
        this.onCastEffect?.(radius > 3.1 ? `湿地结霜　冰道半径扩大到 ${radius.toFixed(1)} 米` :
          '凝霜滑道铺设完成，可以滑行或推箱', 'cryo', 'cryo_ice_slide');
      }
    } else if (this.activePhase === 'kinetic') {
      this.physics.spawnSurfacePatch('repulsion_pad', hit.point, hit.normal, 2.4, false);
      this.onCastEffect?.('斥力弹跳场已部署！（可弹飞玩家、重物与敌方炮弹）', 'kinetic', 'kinetic_repulsion_pad');
    } else if (this.activePhase === 'bio') {
      if (hit.body) {
        this.physics.applyStimulusToBody(
          hit.body,
          {
            phase: 'bio',
            tier: 't1',
            thermalDelta: 0,
            kineticImpulse: cfg.t1.kineticImpulse,
            baseDamage: cfg.t1.baseDamage,
          },
          dir
        );
      }
    }
  }

  private castTier2(): void {
    if (!this.energy.trySpend(this.activePhase, 't2')) {
      this.onCastEffect?.('高阶重构技力（12 SP）不足！', this.activePhase);
      return;
    }
    this.heavyCast = true;
    this.castTimer = .24;
    this.swingTimer = 0;
    this.sound.playCast(this.activePhase, true);
    const { dir, hit } = aimCast(this.physics, this.camera, true, this.activePhase);
    const cfg = PHASE_CONFIGS[this.activePhase];
    if (!hit) return;
    this.onCastHit?.(hit.point, this.activePhase, true);

    // The explosion handles its own footprint, including secondary blasts.
    if (this.activePhase !== 'thermal') this.physics.reactMeadow(this.activePhase, hit.point, 4.8);
    if (this.activePhase === 'thermal') {
      this.physics.triggerExplosion(hit.point, cfg.t2.explosionRadius ?? 5.5, cfg.t2.kineticImpulse, 'thermal');
    } else if (this.activePhase === 'cryo') {
      if (hit.body && takesFrostHit(hit.body)) {
        this.physics.applyStimulusToBody(
          hit.body,
          {
            phase: 'cryo',
            tier: 't2',
            thermalDelta: -100,
            kineticImpulse: cfg.t2.kineticImpulse,
            baseDamage: cfg.t2.baseDamage,
          },
          dir
        );
      } else {
        this.physics.spawnIceCube(hit.point);
      }
    } else if (this.activePhase === 'kinetic') {
      if (hit.body && (hit.body.state.traits.has('MovableBody') || hit.body.state.traits.has('CombatUnit'))) {
        this.physics.applyStimulusToBody(
          hit.body,
          {
            phase: 'kinetic',
            tier: 't2',
            thermalDelta: 0,
            kineticImpulse: 0,
            baseDamage: cfg.t2.baseDamage,
          },
          dir
        );
      } else {
        // If aimed at terrain, deploy an extra-large repulsion trampoline!
        this.physics.spawnSurfacePatch('repulsion_pad', hit.point, hit.normal, 3.3, false);
      }
    } else if (this.activePhase === 'bio') {
      // Smart branching by hit surface trait: Wall -> Vine Ladder, Movable -> Spring Tether, Mechanical -> Jam!
      if (Math.abs(hit.normal.y) < 0.35 && hit.body?.state.traits.has('ClimbableWall')) {
        this.physics.spawnVineLadder(hit.point, hit.normal, 10.0);
      } else if (hit.body && hit.body.state.traits.has('Mechanical')) {
        this.physics.applyStimulusToBody(
          hit.body,
          { phase: 'bio', tier: 't2', thermalDelta: 0, kineticImpulse: 0, baseDamage: 0 },
          dir
        );
      } else if (hit.body && (hit.body.state.traits.has('MovableBody') || hit.body.state.traits.has('CombatUnit'))) {
        this.physics.tryLinkBioTether(hit.body);
        if (hit.body.state.traits.has('CombatUnit')) {
          this.physics.applyStimulusToBody(
            hit.body,
            { phase: 'bio', tier: 't2', thermalDelta: 0, kineticImpulse: 0, baseDamage: cfg.t2.baseDamage, bioBindSec: 4.0 },
            dir
          );
        }
      } else if (Math.abs(hit.normal.y) < 0.35) {
        this.physics.spawnVineLadder(hit.point, hit.normal, 8.5);
      } else {
        this.physics.spawnBurst(hit.point, 0x34d399, 14);
      }
    }
  }

  private updateVisuals(dt: number, _input: InputSnapshot): void {
    this.group.position.copy(this.position);
    this.gliderMesh.visible = this.locomotion === 'gliding';

    if (this.locomotion === 'riding') {
      this.staffGroup.position.set(0, 0.32, 0);
      this.staffGroup.rotation.set(Math.PI / 2, 0, 0);
    } else if (this.swingTimer > 0) {
      const t = this.swingTimer / this.swingDuration;
      this.staffGroup.position.set(0.55, 0.6, -0.5);
      this.staffGroup.rotation.set(-1.1, t * Math.PI * 1.4, 0.4);
    } else {
      this.staffGroup.position.set(0.55, 0.25 + Math.sin(this.elapsed * 3.5) * 0.05, -0.15);
      this.staffGroup.rotation.set(0.15, 0, -0.12);
    }
  }

  private updateCamera(aiming: boolean, dt: number): void {
    const low = this.locomotion === 'crouching' || this.locomotion === 'rolling';
    this.cameraDrop = THREE.MathUtils.damp(this.cameraDrop, low ? .56 : 0, 12, dt);
    const dist = aiming ? 4.4 : this.locomotion === 'riding' ? 9.5 : 7.8;
    const shoulderRight = aiming ? 1.15 : 0.35;
    const heightOffset = (aiming ? 2.15 : 2.55) - this.cameraDrop;

    const camOffset = new THREE.Vector3(
      Math.sin(this.yaw) * Math.cos(this.pitch) * dist + Math.cos(this.yaw) * shoulderRight,
      Math.sin(this.pitch) * dist + heightOffset,
      Math.cos(this.yaw) * Math.cos(this.pitch) * dist - Math.sin(this.yaw) * shoulderRight
    );

    const targetCamPos = this.position.clone().add(camOffset);
    targetCamPos.y = Math.max(0.8, targetCamPos.y);
    this.camera.position.lerp(targetCamPos, 1 - Math.exp(-17.25 * dt));
    this.traversal.constrainCamera(this.position, this.camera.position, low);

    // As the camera is pushed in, lower the framing to keep feet in view.
    const reach = this.camera.position.distanceTo(this.position);
    const close = aiming ? 0 : 1 - THREE.MathUtils.smoothstep(reach, 2.4, 5.8);
    const focusHeight = this.hp <= 0 ? 1.03 : 1.75 - this.cameraDrop - .52 * close;
    const lookAt = this.position.clone().add(new THREE.Vector3(0, focusHeight, 0));
    if (this.lockedTarget && !this.lockedTarget.state.destroyed && !aiming) {
      const tPos = this.physics.getBodyPos(this.lockedTarget);
      lookAt.lerp(tPos, 0.45 - .24 * close);
    } else if (aiming) {
      const forward = new THREE.Vector3(
        -Math.sin(this.yaw) * Math.cos(this.pitch),
        -Math.sin(this.pitch),
        -Math.cos(this.yaw) * Math.cos(this.pitch)
      );
      lookAt.addScaledVector(forward, 18);
    }
    this.camera.lookAt(lookAt);
  }

  public getHudState(): PlayerHudState {
    const target = this.lockedTarget;
    const marked = target && this.focus.visible && !target.state.destroyed && target.state.hp > 0;
    const deg = (((-this.yaw * 180) / Math.PI) % 360 + 360) % 360;
    return {
      phase: this.activePhase,
      sp: this.energy.getAllSp(),
      hp: this.hp,
      maxHp: this.maxHp,
      locomotion: this.locomotion,
      aiming: this.chargeRatio > 0,
      chargeRatio: this.chargeRatio,
      highArtReady: this.highArtReady,
      lockedTargetLabel: target?.state.label ?? null,
      lockPoint: marked ? this.physics.getBodyPos(target) : null,
      targetHealth: marked ? target.state.hp / Math.max(1, target.state.maxHp) : 0,
      castLabel: '',
      hitFlash: this.damage.flash,
      hasCore: this.energy.resonanceCoreUnlocked,
      t2Cost: this.energy.getCost(this.activePhase, 't2'),
      castCost: this.energy.getCost(this.activePhase, this.chargeRatio >= HIGH_ART_THRESHOLD ? 't2' : 't1'),
      yawDeg: deg,
      position: this.position.clone(),
      tacticalReflexTimer: this.tacticalReflexTimer,
      pendingTetherLabel: this.physics.pendingTetherTarget
        ? this.physics.pendingTetherTarget.state.label
        : null,
    };
  }
}
