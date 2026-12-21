import * as THREE from 'three';
import { PHASE_CONFIGS } from '../arts/EnergyCircuit';
import type { InputSnapshot } from '../core/InputManager';
import { floeSite } from '../physics/IcePlacement';
import { aimCast, HIGH_ART_THRESHOLD, takesFrostHit } from './CastTarget';
import type { PlayerController } from './PlayerController';

type Caster = Pick<PlayerController,
  'activePhase' | 'position' | 'locomotion' | 'yaw' | 'camera' | 'physics' | 'energy' | 'sound' |
  'chargeRatio' | 'highArtReady' | 'swingTimer' | 'swingDuration' | 'castTimer' | 'heavyCast' |
  'onCastEffect' | 'onCastHit'>;

/** T0 melee, T1 quick casts and T2 charged casts share the controller's pose and SP state. */
export class ArtsCaster {
  constructor(private readonly player: Caster) {}

  update(dt: number, input: InputSnapshot): void {
    const player = this.player;
    const cfg = PHASE_CONFIGS[player.activePhase];

    if (input.aimHeld) {
      // Holding RMB: tap LMB -> T1 flick, hold LMB -> fill charge ring -> T2 High Arts!
      if (input.lmbHeld) {
        const before = player.chargeRatio;
        player.chargeRatio = Math.min(1, before + dt / 0.55);
        if (before < HIGH_ART_THRESHOLD && player.highArtReady) {
          player.sound.playReady(player.activePhase);
        }
      }
      if (input.lmbReleased) {
        if (player.chargeRatio >= HIGH_ART_THRESHOLD) {
          this.castTier2();
        } else {
          this.castTier1();
        }
        player.chargeRatio = 0;
      }
    } else {
      player.chargeRatio = Math.max(0, player.chargeRatio - dt * 4);
      // Not aiming: tap LMB -> T0 melee strike, hold >= 0.42s -> 360 Spin Attack!
      if (input.lmbReleased) {
        const isSpin = input.lmbHoldDuration >= 0.42;
        this.performMelee(isSpin, cfg.t0.baseDamage);
      }
    }
  }

  private performMelee(isSpin: boolean, baseDamage: number): void {
    const player = this.player;
    player.swingTimer = player.swingDuration = isSpin ? 0.45 : 0.25;
    player.castTimer = 0;
    player.sound.playMelee(player.activePhase);
    const cfg = PHASE_CONFIGS[player.activePhase];
    const radius = isSpin ? 4.4 : 3.4;
    const forward = new THREE.Vector3(-Math.sin(player.yaw), 0, -Math.cos(player.yaw));
    const center = player.position.clone().add(new THREE.Vector3(0, 1.0, 0));

    const brush = player.position.clone().addScaledVector(forward, isSpin ? 0 : 1.75);
    const brushRadius = player.activePhase === 'cryo' || player.activePhase === 'bio' ? 2.7 : 1.65;
    player.physics.reactMeadow(player.activePhase, brush, isSpin ? 3.8 : brushRadius);
    player.physics.spawnBurst(
      center.clone().addScaledVector(forward, isSpin ? 0 : 1.6),
      new THREE.Color(cfg.colorHex).getHex(),
      isSpin ? 18 : 8
    );

    let nearest: THREE.Vector3 | undefined;
    for (const sb of [...player.physics.bodies]) {
      if (sb.state.destroyed || (player.activePhase === 'cryo' && sb.isIceFloe)) continue;
      const bPos = player.physics.getBodyPos(sb);
      const toB = bPos.clone().sub(center);
      const dist = toB.length();
      if (dist > radius) continue;
      if (!isSpin && dist > 1.2 && toB.clone().normalize().dot(forward) < 0.15) continue;

      // Terrain slabs can be close to the player by origin. Only give contact
      // feedback for a real interactive target, once per sweep.
      if (!sb.state.isStasis && (sb.isDynamic || sb.state.traits.has('CombatUnit') ||
          sb.state.traits.has('BrittleRock') || sb.state.traits.has('Flammable')) &&
          (!nearest || dist < nearest.distanceTo(center))) nearest = bPos;
      player.physics.applyStimulusToBody(
        sb,
        {
          phase: player.activePhase,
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
    if (player.activePhase === 'cryo' && player.position.y <= player.physics.waterBounds.surfaceY + .32) {
      const target = player.position.clone().addScaledVector(forward,3.1);
      const site = floeSite(player.physics,target);
      if (site && !player.physics.raycast(center,forward,3.1)) player.physics.spawnIceFloe(site);
    }
    if (nearest) player.physics.callbacks.onImpact?.({ kind: 'melee', phase: player.activePhase,
      position: nearest, direction: forward, strength: isSpin ? 1 : .5, radius: isSpin ? 1.8 : .95 });
  }

  private castTier1(): void {
    const player = this.player;
    const { dir, hit, floe } = aimCast(player.physics, player.camera, false, player.activePhase);
    if (player.activePhase === 'cryo' && (floe === null || hit?.body?.isIceFloe)) {
      player.onCastEffect?.(hit?.body?.isIceFloe ? '这里已结冰，瞄准冰台外的水面继续铺冰' : '水面空间不足，换一处开阔水面', 'cryo');
      return;
    }
    const brace = player.activePhase === 'bio'
      ? player.physics.planGroundBrace?.(player.position, hit, player.locomotion === 'dodging') : undefined;
    if (brace && 'blocked' in brace) {
      player.onCastEffect?.(brace.blocked, 'bio');
      return;
    }
    if (!player.energy.trySpend(player.activePhase, 't1')) {
      player.onCastEffect?.(`技力不足　点涂需要 ${player.energy.getCost(player.activePhase,'t1')} SP`, player.activePhase);
      return;
    }
    player.heavyCast = false;
    player.castTimer = .24;
    player.swingTimer = 0;
    player.sound.playCast(player.activePhase, false);
    const cfg = PHASE_CONFIGS[player.activePhase];

    if (!hit) return;
    player.onCastHit?.(hit.point, player.activePhase, false);
    player.physics.reactMeadow(player.activePhase, hit.point, player.activePhase === 'thermal' ? 1.65 : 3);
    player.physics.spawnBurst(hit.point, new THREE.Color(cfg.colorHex).getHex(), 10);

    if (player.activePhase === 'thermal') {
      if (hit.body) {
        player.physics.applyStimulusToBody(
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
    } else if (player.activePhase === 'cryo') {
      if (floe) {
        player.physics.spawnIceFloe(floe);
      } else if (hit.body && takesFrostHit(hit.body)) {
        player.physics.applyStimulusToBody(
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
        const radius = 3*player.physics.climate.frostAt(hit.point);
        player.physics.spawnSurfacePatch('ice_slide', hit.point, hit.normal, radius, false);
        player.onCastEffect?.(radius > 3.1 ? `湿地结霜　冰道半径扩大到 ${radius.toFixed(1)} 米` :
          '凝霜滑道铺设完成，可以滑行或推箱', 'cryo', 'cryo_ice_slide');
      }
    } else if (player.activePhase === 'kinetic') {
      player.physics.spawnSurfacePatch('repulsion_pad', hit.point, hit.normal, 2.4, false);
      player.onCastEffect?.('斥力弹跳场已部署！（可弹飞玩家、重物与敌方炮弹）', 'kinetic', 'kinetic_repulsion_pad');
    } else if (player.activePhase === 'bio') {
      if (brace) {
        brace.attach();
      } else if (hit.body) {
        player.physics.applyStimulusToBody(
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
    const player = this.player;
    const {dir,hit,cube,vine}=aimCast(player.physics, player.camera, true, player.activePhase);
    if (cube===null || vine===null) {
      player.onCastEffect?.('这里净空不足，换一处开阔位置',player.activePhase);
      return;
    }
    if (!player.energy.trySpend(player.activePhase, 't2')) {
      player.onCastEffect?.(`技力不足　蓄力需要 ${player.energy.getCost(player.activePhase,'t2')} SP`, player.activePhase);
      return;
    }
    player.heavyCast = true;
    player.castTimer = .24;
    player.swingTimer = 0;
    player.sound.playCast(player.activePhase, true);
    const cfg = PHASE_CONFIGS[player.activePhase];
    if (!hit) return;
    player.onCastHit?.(hit.point, player.activePhase, true);

    // The explosion handles its own footprint, including secondary blasts.
    if (player.activePhase !== 'thermal') player.physics.reactMeadow(player.activePhase, hit.point, 4.8);
    if (player.activePhase === 'thermal') {
      player.physics.triggerExplosion(hit.point, cfg.t2.explosionRadius ?? 5.5, cfg.t2.kineticImpulse, 'thermal');
    } else if (player.activePhase === 'cryo') {
      if (hit.body && takesFrostHit(hit.body)) {
        player.physics.applyStimulusToBody(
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
        player.physics.spawnIceCube(hit.point,cube);
      }
    } else if (player.activePhase === 'kinetic') {
      if (hit.body && (hit.body.state.traits.has('MovableBody') || hit.body.state.traits.has('CombatUnit'))) {
        player.physics.applyStimulusToBody(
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
        player.physics.spawnSurfacePatch('repulsion_pad', hit.point, hit.normal, 3.3, false);
      }
    } else if (player.activePhase === 'bio') {
      // Smart branching by hit surface trait: Wall -> Vine Ladder, Movable -> Spring Tether, Mechanical -> Jam!
      if (Math.abs(hit.normal.y) < 0.35 && hit.body?.state.traits.has('ClimbableWall')) {
        player.physics.spawnVineLadder(hit.point, hit.normal, 10.0);
      } else if (hit.body && hit.body.state.traits.has('Mechanical')) {
        player.physics.applyStimulusToBody(
          hit.body,
          { phase: 'bio', tier: 't2', thermalDelta: 0, kineticImpulse: 0, baseDamage: 0 },
          dir
        );
      } else if (hit.body && (hit.body.state.traits.has('MovableBody') || hit.body.state.traits.has('CombatUnit'))) {
        player.physics.tryLinkBioTether(hit.body);
        if (hit.body.state.traits.has('CombatUnit')) {
          player.physics.applyStimulusToBody(
            hit.body,
            { phase: 'bio', tier: 't2', thermalDelta: 0, kineticImpulse: 0, baseDamage: cfg.t2.baseDamage, bioBindSec: 4.0 },
            dir
          );
        }
      } else if (Math.abs(hit.normal.y) < 0.35) {
        player.physics.spawnVineLadder(hit.point, hit.normal, 8.5);
      } else {
        player.physics.spawnBurst(hit.point, 0x34d399, 14);
      }
    }
  }
}
