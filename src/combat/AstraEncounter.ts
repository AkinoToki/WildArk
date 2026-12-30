import type { AstraWanderer } from './AstraWanderer';
import type { AstraBattle, AstraPose } from './AstraBattle';
import * as THREE from 'three';
import { canCombatUnitAct } from '../arts/ChemistryEngine';
import type { PhysicsWorld, SandboxBody } from '../physics/PhysicsWorld';
import type { PlayerController } from '../player/PlayerController';
import { AstraDuel, type AstraMove, astraHp as health } from './AstraDuel';
import { AstraBrain, astraHeight } from './AstraBrain';

const center = new THREE.Vector3(-20, 0, 24);
export const astraLanding = new THREE.Vector3(center.x, 0, center.z + 6);
const halfHeight = astraHeight / 2;
// The casting silhouette, focus and original hit shape were authored at 1.60 m.
const poseScale = astraHeight / 1.6;

type Actor = Pick<PlayerController, 'position' | 'hp' | 'locomotion' | 'lockedTarget' | 'sound' | 'velocity' | 'damage'>;

/** One cached skinned model, a fresh Rapier body for each deployment. No async
 * callback touches the world: Backspace may rebuild it while the GLB decodes. */
export class AstraEncounter {
  private readonly brain = new AstraBrain(center.x, center.z);
  private readonly root = new THREE.Group();
  private readonly feet = new THREE.Group();
  private readonly next = new THREE.Vector3();
  private readonly origin = new THREE.Vector3();
  private readonly shot = new THREE.Vector3();
  private battle?: AstraBattle;
  private wanderer?: AstraWanderer;
  private visiting = false;
  private tempo = 1;
  private announcedPhase = 1;
  private loading?: Promise<void>;
  private requested = false;
  private transferred?: number;
  private lastHp = health;
  private flash = 0;
  private duel = new AstraDuel();
  private altitude = .42;
  private age = 0;
  private castingMove: AstraMove | null = null;
  private recovery = 0;
  unit?: SandboxBody;
  failed = false;

  constructor(private readonly physics: PhysicsWorld, private readonly load: (progress: (event: ProgressEvent) => void) => Promise<AstraPose>,
    private readonly onMark?: (point: THREE.Vector3, radius: number) => void) {
    this.root.name = 'Astra encounter';
    this.feet.position.y = -halfHeight;
    this.root.add(this.feet);
  }

  get sweeping() { return !!this.battle?.helix.active; }
  get phase() { return this.duel.phase; }
  get poise() { return this.duel.poise; }
  get broken() { return this.duel.broken; }
  wellLight(observer: THREE.Vector3) { return this.battle?.gravity.lightSource(observer); }
  get wellKind() { return this.battle?.gravity.kind ?? null; }
  get overloading() { return !!this.battle?.gravity.overloading; }

  inRange(position: THREE.Vector3) {
    return this.local && position.distanceToSquared(center) < 18 ** 2 && position.z >= 16;
  }

  get loadProgress() { return this.pending ? this.transferred : undefined; }
  private get local() { return !this.physics.frame || this.physics.frame.region==='singularity'; }
  get pending() { return this.local && this.requested && !this.unit; }
  get engaged() { return this.local && this.requested && !this.unit?.state.destroyed; }
  get casting() { return this.brain.telegraph; }
  get telegraphedMove() { return this.casting ? this.castingMove : null; }

  // Enter and leave at different distances. A background load never counts
  // as a challenge and a failed attempt retries only on F or another visit.
  updateWanderer(dt: number, player: Pick<Actor,'position'>, sun: THREE.Color, hidden: boolean) {
    if (this.requested) return;
    const d = player.position.distanceToSquared(center);
    if (hidden || d > 26**2) {
      if (this.visiting) this.wanderer?.leave();
      this.visiting = false;
    } else if (!this.visiting && !this.failed && d < 17**2) {
      this.visiting = true;
      if (!this.wanderer) return this.prepare();
    }
    if (this.visiting) this.wanderer?.update(dt,player.position,sun);
  }

  summon() {
    this.requested = true;
    this.failed = false;
    return this.prepare();
  }

  private prepare() {
    if (this.battle || this.loading) return this.loading;
    this.transferred = undefined;
    // The GLB and battle code transfer in parallel. A failed chunk must not
    // let late progress from the original GLB overwrite a retry's progress.
    let receiving = true;
    const model = this.load(({loaded,total}) => {
      if (!receiving) return;
      // Chunked and offline responses do not always specify Content-Length.
      this.transferred = total > 0 ? Math.min(100,Math.floor(100 * loaded / total)) : undefined;
    });
    return this.loading = Promise.all([model, import('./AstraBattle'), import('./AstraWanderer')])
    .then(([rig, { AstraBattle }, { AstraWanderer }]) => {
      const install = () => {
        this.battle = new AstraBattle(this.physics, rig, poseScale, this.onMark);
        this.wanderer = new AstraWanderer(this.physics, center, rig);
        this.feet.add(this.battle.flare.root);
      };
      if (this.physics.frame) this.physics.frame.capture('singularity',install);
      else install();
    }).catch(error => {
      console.warn('Astra could not load.', error);
      this.failed = this.requested;
      this.requested = false;
    }).finally(() => { receiving = false; this.loading = undefined; });
  }

  clearForRetry() {
    if (this.unit) this.physics.retireBody(this.unit);
    // A well can leave a range dummy hurtling across the spawn point even
    // after victory. Settle the local debris before adding the new collider.
    const rest = {x:0,y:0,z:0};
    for (const item of this.physics.bodies) {
      if (!this.battle?.gravity.wasDrawn(item) || item.state.destroyed || !item.body.isDynamic()) continue;
      if (!this.inRange(this.physics.getBodyPos(item))) continue;
      item.body.setLinvel(rest, true);
      item.body.setAngvel(rest, true);
    }
    this.reset();
  }

  /** Called after the old bodies have been removed. */
  reset() {
    this.unit = undefined;
    this.wanderer?.leave();
    this.visiting = this.failed = this.requested = false;
    this.battle?.reset();
    this.tempo = this.announcedPhase = 1;
    this.root.rotation.set(0, 0, 0);
    this.feet.rotation.set(0, 0, 0);
    this.brain.reset();
    this.castingMove = null;
    this.duel = new AstraDuel();
    this.recovery = this.flash = this.age = 0;
    this.altitude = .42;
    this.lastHp = health;
  }

  beforeStep(dt: number, player: Actor) {
    if (!this.requested || !this.battle || this.unit?.state.destroyed) return;
    if (!this.unit) {
      const from = this.wanderer?.leave();
      if (from) {
        this.brain.x = from.x;
        this.brain.z = from.z;
        this.altitude = 0;
      }
      this.feet.add(this.battle.rig.root);
      this.next.set(this.brain.x,halfHeight + this.altitude,this.brain.z);
      this.unit = this.physics.addKinematicUnit(this.next, new THREE.Vector3(.48 * poseScale, halfHeight, .4 * poseScale),
        this.root, 'Astra', health);
      if (player.position.distanceToSquared(center) <= 24 ** 2) player.lockedTarget = this.unit;
    }
    const { state, body } = this.unit;
    const transitioned = this.duel.sync(state, dt);
    const ready = this.canAct(player);
    if (transitioned || !ready) this.interrupt(player, this.battle);
    const channeling = this.sweeping || this.wellKind === 'major' || (this.phase === 3 && !!this.wellKind);
    this.recovery = Math.max(0, this.recovery - dt);
    const wasCasting = this.brain.clip === 'Boss_Flare';
    const dx = player.position.x - this.brain.x, dz = player.position.z - this.brain.z;
    const angle = Math.atan2(dx, dz) - this.brain.yaw;
    const context = {
      distance: Math.hypot(dx,dz), targetAngle: Math.abs(Math.atan2(Math.sin(angle), Math.cos(angle))),
      airborne: player.position.y > .65, active: ready,
    };
    const advancing = ready && !this.recovery && (!channeling || wasCasting);
    // Choose on the first wind-up tick only. A release commits the move, but
    // its height and animation still belong to this cast until the clip ends.
    if (advancing && this.brain.willCast(dt)) {
      this.castingMove = this.duel.plan(context);
      this.tempo = this.duel.tempo;
    }
    const raising = this.castingMove === 'horizon';
    this.brain.update(dt, state, player.position, advancing, this.tempo, this.duel.stance(context, false));
    const cast = this.brain.clip === 'Boss_Flare';
    if (!cast) this.castingMove = null;
    if (!wasCasting && cast) player.sound.playReady('cryo');

    if (ready) {
      this.age += dt;
      const rise = cast || channeling;
      const idle = this.brain.clip === 'Idle' || cast;
      const atCenter = (raising && cast) || this.wellKind === 'major';
      let target = idle ? .48 + .1 * Math.sin(this.age * 2.2) : 0;
      if (this.phase === 3 && rise) target = 6;
      if (atCenter) {
        target = 3.25;
        this.brain.x = THREE.MathUtils.damp(this.brain.x, center.x, 6, dt);
        this.brain.z = THREE.MathUtils.damp(this.brain.z, center.z, 6, dt);
      }
      this.altitude = THREE.MathUtils.damp(this.altitude, target, target > 2 ? 3.5 : 10, dt);
      this.battle.gravity.beforeStep(dt, player);
    } else {
      this.altitude = THREE.MathUtils.damp(this.altitude, 0, 12, dt);
    }
    this.next.set(this.brain.x, halfHeight + this.altitude, this.brain.z);
    body.setNextKinematicTranslation(this.next);
    this.feet.rotation.y = this.brain.yaw;
  }

  private canAct(player: Actor) {
    return canCombatUnitAct(this.unit?.state) && player.hp > 0 &&
      player.locomotion !== 'defeated' && this.inRange(player.position);
  }

  private interrupt(player: Actor, battle: AstraBattle) {
    this.brain.update(0, this.unit!.state, player.position, false);
    this.castingMove = null;
    battle.helix.clear();
    battle.gravity.clear(true);
  }

  private fire(player: Actor, battle: AstraBattle) {
    const move = this.duel.release();
    if (move === 'pulse' || move === 'volley') {
      this.origin.set(0, 1.12 * poseScale - halfHeight, .78 * poseScale)
        .applyQuaternion(this.feet.quaternion).add(this.root.position);
      const spread = move === 'pulse' ? 0 : this.phase === 3 ? 2 : 1;
      for (let i = -spread; i <= spread; i++) {
        this.shot.copy(this.brain.aim).y += .96;
        this.shot.sub(this.origin).normalize().applyAxisAngle(THREE.Object3D.DEFAULT_UP, .23 * i)
          .multiplyScalar(spread ? 13 : 10);
        this.physics.spawnEnemyProjectile(this.origin, this.shot, {owner: this.unit!, style: 'astra'});
      }
      player.sound.playCast('cryo', true);
    } else if (move === 'helix') {
      battle.helix.start(this.root.position, this.shot.copy(this.brain.aim));
      player.sound.playCast('kinetic', true);
    } else {
      battle.gravity.spawn(move, move === 'horizon' ? center : this.shot.copy(this.brain.aim));
      player.sound.playSingularity(false);
    }
  }

  afterStep(dt: number, player: Actor, sun: THREE.Color, highEffects: boolean) {
    if (!this.unit || !this.battle) return;
    const { gravity, helix, flare, regalia, rig } = this.battle;
    const { state } = this.unit;
    // The Rapier tick can still interrupt the cast or cancel a ground wave.
    if (this.duel.sync(state, 0) || !this.canAct(player)) this.interrupt(player, this.battle);
    const aerial = this.sweeping || (this.phase === 3 && this.wellKind === 'minor');
    helix.update(dt, player, highEffects);
    if (gravity.afterStep(dt, player, highEffects)) {
      const damage = this.duel.overload(state);
      this.physics.callbacks.onFloatingNumber(this.root.position.clone().setY(this.root.position.y + 1.5),
        '过载 −' + damage, '#ffecbc');
      this.physics.callbacks.onReactionLog('奇点过载！稳态 −55', 'kinetic', 'astra_overload');
      player.sound.playSingularity(true);
      if (state.hp <= 0) this.physics.destroyBody(this.unit);
      this.duel.sync(state, 0);
      this.interrupt(player, this.battle);
    }
    const heat = gravity.takePoiseDamage();
    if (heat > 0) {
      this.duel.drain(state, heat);
      if (!this.canAct(player)) this.interrupt(player, this.battle);
    }
    // The opening wind-up already includes .75 seconds of grounded idle.
    if (aerial && !this.sweeping && !this.wellKind && this.canAct(player)) this.recovery = 1.75;
    if (state.destroyed) {
      if (this.lastHp > 0) {
        this.lastHp = 0;
        flare.update(0, false);
        regalia.defeat(this.physics.scene, this.root.position, highEffects);
        player.sound.playShatter();
      }
      regalia.tickDefeat(dt);
      if (player.lockedTarget === this.unit) player.lockedTarget = null;
      return;
    }
    if (this.phase !== this.announcedPhase && this.inRange(player.position) && player.hp > 0) {
      this.announcedPhase = this.phase;
      player.sound.playAstraPhase(this.phase);
    }
    this.flash = state.hp < this.lastHp ? 1 : Math.max(0, this.flash - dt * 6);
    this.lastHp = state.hp;
    flare.update(this.brain.flareTime, highEffects);
    rig.update(dt, this.brain.clip, this.flash, sun, this.brain.flareTime, this.brain.backing);
    regalia.update(dt, this.phase, this.brain.flareTime, !this.canAct(player), highEffects);
    if (this.brain.fired && this.canAct(player)) this.fire(player, this.battle);
  }
}
