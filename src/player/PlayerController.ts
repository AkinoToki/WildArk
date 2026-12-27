import * as THREE from 'three';
import { EnergyCircuit, PHASE_CONFIGS, PHASE_ORDER } from '../arts/EnergyCircuit';
import type { PhaseId } from '../arts/types';
import type { InputSnapshot } from '../core/InputManager';
import type { SoundSynth } from '../core/SoundSynth';
import type { PhysicsWorld, SandboxBody } from '../physics/PhysicsWorld';
import { FlightDrive } from './FlightDrive';
import { PlayerDamage } from './PlayerDamage';
import { FocusTarget } from './FocusTarget';
import { HIGH_ART_THRESHOLD } from './CastTarget';
import { PlayerLocomotion } from './PlayerLocomotion';
import { ArtsCaster } from './ArtsCaster';
import { PlayerCamera } from './PlayerCamera';
import { Traversal } from './Traversal';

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
  public steadyCam = false;
  public pixelOrbit = false;
  public activePhase: PhaseId = 'thermal';
  public locomotion: LocomotionState = 'grounded';
  public rollProgress = 0;
  public asAstra = false;
  public fieldRation = false;
  public rested?: boolean;
  public trailBoots = false;
  public seated = false;
  public householdPose?: 'sleep'|'meal';
  public get hovering(): boolean {
    return this.asAstra && this.locomotion === 'airborne' && this.movement.hovering;
  }
  public get hoverRemaining(): number { return this.movement.hoverRemaining; }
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
  private readonly traversal: Traversal;
  private readonly movement: PlayerLocomotion;
  private readonly caster: ArtsCaster;
  private readonly view: PlayerCamera;
  private elapsed = 0;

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
    this.movement = new PlayerLocomotion(this, this.traversal);
    this.caster = new ArtsCaster(this);
    this.view = new PlayerCamera(this, this.traversal);
    this.buildOperatorMesh();
    scene.add(this.group);
    this.resetPosition();
  }

  public resetPosition(): void {
    this.position.set(0, 1.4, 22);
    this.velocity.set(0, 0, 0);
    this.view.reset();
    this.movement.reset();
    this.locomotion = 'grounded';
    this.group.rotation.y = 0;
    this.swingTimer = this.swingDuration = this.castTimer = 0;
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
      direction: this.movement.dodgeDir, radius: 1.8, strength: .78 });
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
    if (!wheelOpen) this.view.look(input);

    if (this.hp <= 0 || this.locomotion === 'defeated') {
      this.locomotion = 'defeated';
      this.lockedTarget = null;
      this.chargeRatio = this.tacticalReflexTimer = this.swingTimer = this.castTimer = this.rollProgress = 0;
      this.movement.fall(dt);
      this.updateVisuals(dt,input);
      this.view.update(false,dt);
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

    // 4. Resolve travel first so starting a roll cancels this frame's cast.
    this.movement.update(dt, input, this.elapsed);

    // 5. Combat & Originium Arts casting
    if (this.locomotion === 'rolling') {
      this.chargeRatio = 0;
    } else if (!wheelOpen) {
      this.caster.update(dt, input);
    }

    // 6. SP floor regen & visual updates
    this.energy.tick(dt);
    this.updateVisuals(dt, input);
    this.view.update(input.aimHeld, dt);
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
