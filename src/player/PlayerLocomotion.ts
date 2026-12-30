import { inMine } from '../physics/MineVolume';
import { southLimit } from '../east/SpillwayPlan';
import { EAST_WALL, EAST_SEAM } from '../east/Bounds';
import * as THREE from 'three';
import rules from '../../data/chemistry_rules.json';
import { PHASE_CONFIGS } from '../arts/EnergyCircuit';
import type { InputSnapshot } from '../core/InputManager';
import type { PlayerController } from './PlayerController';
import type { Traversal } from './Traversal';

const FLIGHT_CEILING = 34;
const HOVER_SECONDS = 2.4;
type MovingPlayer = Pick<PlayerController,
  'position' | 'velocity' | 'yaw' | 'locomotion' | 'rollProgress' | 'group' | 'flight' |
  'asAstra' | 'trailBoots' | 'rested' | 'fieldRation' | 'physics' | 'lockedTarget' | 'activePhase' | 'sound' | 'onCastEffect'>;

/** Resolve player motion and surface interactions against the shared traversal capsule. */
export class PlayerLocomotion {
  readonly dodgeDir = new THREE.Vector3();
  private dodgeTimer = 0;
  private rollReadyAt = 0;
  private nextGrabAt = 0;
  private coyoteTimer = 0;
  private lastPadBounce = -10;
  private hoverTime = HOVER_SECONDS;
  hovering = false;
  get hoverRemaining() { return this.hoverTime / HOVER_SECONDS; }

  constructor(private readonly player: MovingPlayer, private readonly traversal: Traversal) {}

  reset(): void {
    this.traversal.reset();
    this.traversal.clearLandings();
    this.player.rollProgress = this.nextGrabAt = this.rollReadyAt = 0;
    this.coyoteTimer = this.dodgeTimer = 0;
    this.hoverTime = HOVER_SECONDS;
    this.hovering = false;
  }

  fall(dt: number): void {
    const { position, velocity } = this.player;
    this.traversal.reset();
    velocity.set(0, Math.min(0,velocity.y) - 24 * dt, 0);
    this.traversal.move(position, velocity, dt, false);
  }

  update(dt: number, input: InputSnapshot, elapsed: number): void {
    const player = this.player;
    if (input.ridePressed && !player.flight.unlocked) {
      player.onCastEffect?.('重启寒湖信标后解锁反重力御杖飞行');
    } else if (input.ridePressed && player.locomotion !== 'rolling' &&
        (player.locomotion !== 'crouching' || this.traversal.canStand(player.position))) {
      this.traversal.reset();
      this.coyoteTimer = 0;
      if (player.locomotion === 'riding') {
        player.locomotion = 'airborne';
      } else {
        // A mid-air remount can brake a fall but cannot supply free lift.
        const takeoff = !player.flight.limited || player.locomotion === 'grounded' || player.locomotion === 'crouching';
        player.velocity.y = Math.max(player.velocity.y, takeoff ? 4.5 : 0);
        player.locomotion = 'riding';
        player.sound.playCast(player.activePhase, true);
        player.onCastEffect?.('御杖飞行 · Space 爬升 / C 下降 / Shift 加速 / R 降落', player.activePhase, 'arts_skimmer_flight');
      }
    }

    this.hovering = false;
    this.move(dt, input, elapsed);
    // Only real support restores Astra's suspension, never a sail, skimmer or operator swap.
    if (player.locomotion === 'grounded' || player.locomotion === 'crouching') this.hoverTime = HOVER_SECONDS;
    if (player.locomotion === 'grounded' || player.locomotion === 'crouching' || player.locomotion === 'gliding') {
      player.flight.refill();
    }
  }

  private move(dt: number, input: InputSnapshot, elapsed: number): void {
    const player = this.player;
    const forward = new THREE.Vector3(-Math.sin(player.yaw), 0, -Math.cos(player.yaw));
    const right = new THREE.Vector3(Math.cos(player.yaw), 0, -Math.sin(player.yaw));
    const moveDir = new THREE.Vector3()
      .addScaledVector(forward, -input.moveZ)
      .addScaledVector(right, input.moveX);
    if (moveDir.lengthSq() > 0.01) moveDir.normalize();

    if (player.locomotion === 'dodging') {
      player.velocity.copy(this.dodgeDir).multiplyScalar(15.5);
      const supported = this.traversal.move(player.position, player.velocity, Math.min(dt, this.dodgeTimer), false);
      this.clampArenaBounds();
      this.dodgeTimer -= dt;
      if (this.dodgeTimer <= 0) {
        player.locomotion = supported ? 'grounded' : 'airborne';
        player.velocity.set(0, 0, 0);
      }
      return;
    }

    // Check Surface Patches under player (ice slide / repulsion pad / thermal updraft)
    let onIce = false;
    let inUpdraft = player.physics.meadow.hasUpdraft(player.position) || player.physics.climate.hasSteam(player.position);
    for (const patch of player.physics.patches) {
      const horiz = Math.hypot(player.position.x - patch.position.x, player.position.z - patch.position.z);
      const dy = player.position.y - patch.position.y;
      if (patch.hasUpdraft && horiz <= rules.sandbox.updraftRadius && dy >= -.5 && dy <= rules.sandbox.updraftHeight) {
        inUpdraft = true;
      }
      if (player.locomotion === 'riding') continue;
      if (patch.kind === 'ice_slide' && horiz <= patch.radius + 0.5 && Math.abs(dy) < 1.6) {
        onIce = true;
      } else if (
        patch.kind === 'repulsion_pad' &&
        player.position.distanceTo(patch.position) <= patch.radius + 0.85 &&
        elapsed - this.lastPadBounce > 0.32
      ) {
        this.lastPadBounce = elapsed;
        this.traversal.reset();
        this.coyoteTimer = 0;
        player.rollProgress = 0;
        this.nextGrabAt = elapsed + .45;
        player.velocity.copy(patch.normal).multiplyScalar(rules.sandbox.repulsionLaunchSpeed * player.physics.climate.padScale);
        if (patch.normal.y < 0.4) {
          // Wall bounce gives upward boost for canyon wall-jumping!
          player.velocity.y = Math.max(player.velocity.y, 12.0);
        }
        player.locomotion = 'airborne';
        player.sound.playBounce();
        player.physics.spawnBurst(player.position, 0xfacc15, 12);
        player.onCastEffect?.(player.physics.climate.state.wind > .65 ? '强风助推　空中按 Space 展翼顺风滑翔' : '斥力弹板跃迁！空中按 Space 可展开源石滑翔翼', 'kinetic', 'player_repulsion_jump');
      }
    }

    // R-Key Anti-Gravity Arts Skimmer flight
    // The world ceiling must not jump at a floating-origin change.
    // Outside the atlas the R47 range retains its original east gradient.
    const ceiling=FLIGHT_CEILING+36*(player.physics.frame ? 1 : THREE.MathUtils.smoothstep(player.position.x,EAST_SEAM,102));
    const ascending = player.locomotion === 'riding' && input.jumpHeld && !input.descendHeld && player.position.y < ceiling;
    const lift = player.flight.advance(dt, ascending, inUpdraft, player.physics.climate.state.wind);
    if (player.locomotion === 'riding') {
      const speed = input.sprint ? 21 : 13.5;
      const targetVx = moveDir.x * speed;
      const targetVz = moveDir.z * speed;
      player.velocity.x = THREE.MathUtils.lerp(player.velocity.x, targetVx, 6 * dt);
      player.velocity.z = THREE.MathUtils.lerp(player.velocity.z, targetVz, 6 * dt);
      const climb = input.descendHeld && !input.jumpHeld ? -1 : lift;
      const above=Math.max(0,player.position.y-ceiling);
      const targetVy = climb !== 0 ? climb * 9.5 : above>0 ? -Math.min(9.5,above*4) : Math.sin(elapsed * 3) * 0.4;
      player.velocity.y = THREE.MathUtils.lerp(player.velocity.y, targetVy, 5 * dt);

      if (this.traversal.move(player.position, player.velocity, dt, false)) player.flight.refill();
      if (!inMine(player.position)) player.position.y = Math.max(1.2, Math.min(ceiling+above, player.position.y));
      if (Math.random() < 0.35) {
        const cfg = PHASE_CONFIGS[player.activePhase];
        player.physics.spawnBurst(
          player.position.clone().add(new THREE.Vector3(0, 0.3, 0)),
          new THREE.Color(cfg.colorHex).getHex(),
          1
        );
      }
      this.clampArenaBounds();
      return;
    }

    if (player.locomotion === 'climbing') {
      player.locomotion = this.traversal.climb(player.position, player.velocity, input, dt);
      if (player.locomotion !== 'climbing') this.nextGrabAt = elapsed + .45;
      return;
    }

    if (input.letGoPressed) {
      if (player.locomotion === 'grounded') player.locomotion = 'crouching';
      else if (player.locomotion === 'crouching' && this.traversal.canStand(player.position)) player.locomotion = 'grounded';
    }
    const crouching = player.locomotion === 'crouching';
    const grounded = crouching || player.locomotion === 'grounded';
    if (input.rollPressed && grounded && elapsed >= this.rollReadyAt) {
      player.locomotion = 'rolling';
      this.dodgeDir.copy(moveDir.lengthSq() > 0 ? moveDir : forward);
      player.group.rotation.y = Math.atan2(-this.dodgeDir.x, -this.dodgeDir.z);
      this.coyoteTimer = 0;
      player.velocity.set(0, 0, 0);
      player.sound.playUiSwitch();
    }
    if (player.locomotion === 'rolling') {
      // Integrate a front-loaded ease curve for the same 4.2 m travel at every frame rate.
      const start = player.rollProgress;
      const end = player.rollProgress = Math.min(1, start + dt / .48);
      const distance = (end - start) + .6 * (Math.sin(end * Math.PI) - Math.sin(start * Math.PI)) / Math.PI;
      const fall = player.velocity.y - 24 * dt;
      player.velocity.copy(this.dodgeDir).multiplyScalar(4.2 * distance / Math.max(dt, 1e-6)).setY(fall);
      const supported = this.traversal.move(player.position, player.velocity, dt, true);
      this.clampArenaBounds();
      if (end >= 1) {
        player.velocity.x = player.velocity.z = player.rollProgress = 0;
        this.rollReadyAt = elapsed + .18;
        player.locomotion = !supported ? 'airborne' : this.traversal.canStand(player.position) ? 'grounded' : 'crouching';
      }
      return;
    }

    // Locked-on Dodge (Space)
    if (input.jumpPressed && player.lockedTarget && player.locomotion === 'grounded') {
      player.locomotion = 'dodging';
      this.coyoteTimer = 0;
      this.dodgeTimer = 0.26;
      this.dodgeDir.copy(moveDir.lengthSq() > 0.01 ? moveDir : right);
      player.sound.playUiSwitch();
      return;
    }

    if (!input.walkSpeed && !crouching && input.moveZ < 0 && !input.jumpPressed && !input.aimHeld &&
        elapsed >= this.nextGrabAt && this.traversal.grab(player.position, moveDir, player.group, grounded)) {
      player.locomotion = 'climbing';
      player.velocity.set(0, 0, 0);
      this.coyoteTimer = 0;
      return;
    }

    // Catch the fall at the apex. Leave takeoff, pad launches and Space's
    // glide toggle intact. Air braking never adds altitude or snaps position.
    this.hovering = player.asAstra && player.locomotion === 'airborne' && !!input.sprint &&
      !input.jumpPressed && player.velocity.y <= 0 && this.hoverTime > 0;
    if (this.hovering) onIce = false;

    // Horizontal movement (smooth friction vs slippery ice slide!)
    // Tailwind helps an actively steered glide. Never drift when the player
    // releases the keys or change the trajectory of a puzzle object in flight.
    const tailwind = player.locomotion === 'gliding'
      ? Math.max(0,.8*moveDir.x-.6*moveDir.z)*player.physics.climate.state.wind : 0;
    const sprintSpeed = grounded && !onIce && !player.lockedTarget
      ? 12.2 * (player.fieldRation ? 1.15 : (player.trailBoots || player.rested) ? 1.10 : 1) : 12.2;
    const maxSpeed = grounded && input.walkSpeed ? input.walkSpeed : this.hovering ? 6.4 : (crouching ? 3.1 : input.sprint ? sprintSpeed : 8.2) + 4*tailwind;
    // Keep the same top speed and capsule sweep. Water affects steering and
    // braking only. Crouching and trail boots each improve footing.
    const slip = grounded && !onIce ? (input.floorSlip ?? 0) *
      (crouching ? .2 : 1) * (player.trailBoots ? .55 : 1) : 0;
    const accel = this.hovering ? 9 : onIce ? 2.8 : grounded ? 18 - 12 * slip : 7.5;
    const targetVx = moveDir.x * (onIce ? maxSpeed * 1.45 : maxSpeed);
    const targetVz = moveDir.z * (onIce ? maxSpeed * 1.45 : maxSpeed);

    if (moveDir.lengthSq() > 0.01) {
      player.velocity.x = THREE.MathUtils.lerp(player.velocity.x, targetVx, Math.min(1, accel * dt));
      player.velocity.z = THREE.MathUtils.lerp(player.velocity.z, targetVz, Math.min(1, accel * dt));
    } else if (!onIce) {
      const damp = this.hovering ? 11 : grounded ? 14 - 10 * slip : 1.5;
      player.velocity.x = THREE.MathUtils.lerp(player.velocity.x, 0, Math.min(1, damp * dt));
      player.velocity.z = THREE.MathUtils.lerp(player.velocity.z, 0, Math.min(1, damp * dt));
    } else {
      // Slide smoothly on ice!
      player.velocity.x *= Math.pow(0.75, dt);
      player.velocity.z *= Math.pow(0.75, dt);
    }

    // Jump & Mid-air Glide
    if (grounded) {
      this.coyoteTimer = 0.14;
    } else {
      this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
    }

    if (input.jumpPressed && (!crouching || this.traversal.canStand(player.position))) {
      if (this.coyoteTimer > 0) {
        player.velocity.y = 10.6;
        player.locomotion = 'airborne';
        this.coyoteTimer = 0;
        player.sound.playUiSwitch();
      } else if (player.locomotion === 'airborne') {
        player.locomotion = 'gliding';
      } else if (player.locomotion === 'gliding') {
        player.locomotion = 'airborne';
      }
    }

    // Gravity & Updraft lift
    if (this.hovering) {
      const used = Math.min(this.hoverTime, dt);
      this.hoverTime -= used;
      if (this.hoverTime < 1e-8) {
        this.hoverTime = 0;
        this.hovering = false;
      }
      player.velocity.y = THREE.MathUtils.damp(player.velocity.y, 0, 16, used) - 24 * (dt - used);
    } else if (player.locomotion === 'gliding') {
      if (inUpdraft) {
        player.velocity.y = Math.min(11.5, player.velocity.y + rules.sandbox.updraftLiftAccel * dt);
      } else {
        player.velocity.y = Math.max(-2.6, player.velocity.y - 6.5 * dt);
      }
    } else {
      player.velocity.y -= 24.0 * dt;
    }

    // Integrate & resolve collisions against ground/platforms/walls
    const fallSpeed = -player.velocity.y;
    const supported = this.traversal.move(player.position, player.velocity, dt, player.locomotion === 'crouching');
    if (this.traversal.rescued) {
      player.onCastEffect?.('井底救援　·　已返回安全平台');
    } else if (supported && !grounded && fallSpeed > 7) {
      const strength = THREE.MathUtils.clamp((fallSpeed - 6) / 16, .16, 1);
      player.physics.callbacks.onImpact?.({ kind: 'land', phase: 'kinetic', position: player.position,
        strength, radius: 1.35 + 4.1 * strength });
    }
    if (supported && !crouching) player.locomotion = 'grounded';
    else if (!supported && grounded) player.locomotion = 'airborne';
    this.clampArenaBounds();

    // Update character facing
    if (player.lockedTarget) {
      const toT = player.physics.getBodyPos(player.lockedTarget).sub(player.position);
      player.group.rotation.y = Math.atan2(-toT.x, -toT.z);
    } else if (input.aimHeld) {
      player.group.rotation.y = player.yaw;
    } else if (moveDir.lengthSq() > 0.02) {
      const targetYaw = Math.atan2(-moveDir.x, -moveDir.z);
      let diff = targetYaw - player.group.rotation.y;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      player.group.rotation.y += diff * Math.min(1, 12 * dt);
    }
  }

  private clampArenaBounds(): void {
    const { position } = this.player;
    const frame = this.player.physics.frame;
    if (frame) return frame.clamp(position);
    position.x = Math.max(-47, Math.min(EAST_WALL-1, position.x));
    if (position.z>47) position.z = Math.min(southLimit(position.x,position.y),position.z);
    else position.z = Math.max(-47,position.z);
  }
}
