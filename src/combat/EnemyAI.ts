import { ActionTimeline, track } from './ActionTimeline';
import { canCombatUnitAct } from '../arts/ChemistryEngine';
import type { SandboxEntityState } from '../arts/types';

export type EnemyKind = 'slug' | 'guard';
export type Encounter = 'rift' | 'south' | 'shore' | 'relay';
export type EnemyAction = 'patrol' | 'chase' | 'telegraph' | 'strike' | 'recover' | 'stopped' | 'stumble' | 'graze';
type Point = { x: number; z: number };

export const ENEMY_LEASH = 10;
// Leave a margin so pursuing a player cannot count as being knocked out of the zone.
const patrolLimit = ENEMY_LEASH - 1;
const moves = {
  slug:  { chase: 3.55, range: 4.8, windup: .65, strike: .30, recover: .90 },
  guard: { chase: 1.65, range: 3.8, windup: .90, strike: .20, recover: 1.40 },
};
function phases(move: typeof moves.slug) {
  const windup = move.windup * 30, strike = move.strike * 30, recovery = move.recover * 30;
  return {
    telegraph: track(windup,[['telegraph',0,windup],['turnLock',0,windup]]),
    strike: track(strike,[['hitbox',0,strike],['turnLock',0,strike],['dodgeWindow',0,strike]]),
    recover: track(recovery,[['recover',0,recovery]]),
  };
}
const timing = {slug: phases(moves.slug), guard: phases(moves.guard)};
export const SLUG_LUNGE = 5.4;
// Shore patrols can turn until the second beat. Other encounters retain
// their immediate direction lock and original dodge timing.
const shoreTell = track(25,[['telegraph',0,25],['turnLock',10,25]]);
const collision = {
  stumble: track(42,[['recover',0,42]]),
  graze: track(15,[['recover',0,15]]),
};

/** Incoming points along the hit, from the attacker towards the target.
 * A shield covers 60 degrees either side of local +Z. Ignore vertical hits. */
export function hitsShield(yaw: number, incoming: Point): boolean {
  const length = Math.hypot(incoming.x, incoming.z);
  const facing = Math.sin(yaw) * incoming.x + Math.cos(yaw) * incoming.z;
  return length > 1e-6 && facing <= (-.5 + 1e-8) * length;
}

/** Produces intent for a single Rapier step. Never modifies a body or its
 * momentum. A thrown body can travel beyond the AI's own movement limit. */
export class EnemyAI {
  action: EnemyAction = 'patrol';
  progress = 0;
  yaw = 0;
  vx = 0;
  vz = 0;
  impact = false;
  private readonly timeline = new ActionTimeline();
  private side = 1;
  private returning = false;
  private burning = false;
  private lungeToken = 0;

  constructor(readonly kind: EnemyKind, readonly homeX: number, readonly homeZ: number,
    readonly encounter: Encounter = 'rift') {}

  get locked() { return this.timeline.has('turnLock'); }
  // The clip can close on this very integration step. Keep a token only
  // for the displacement requested while its hitbox was open.
  get lunging() {
    return this.action==='strike' && this.lungeToken!==0 && this.lungeToken===this.timeline.playbackToken;
  }
  collide(result:'stumble'|'graze'|'recover') {
    if (!this.lunging) return;
    this.vx = this.vz = this.lungeToken = 0;
    this.enter(result);
  }

  get shieldUp(): boolean {
    return this.kind === 'guard' && !this.burning &&
      (this.action === 'patrol' || this.action === 'chase' || this.action === 'telegraph');
  }

  reset() {
    this.timeline.clearWindows();
    this.action = 'patrol';
    this.progress = this.yaw = this.vx = this.vz = 0;
    this.impact = this.returning = this.burning = false;
    this.lungeToken = 0;
    this.side = 1;
  }

  private enter(action: EnemyAction) {
    if (action==='stumble' || action==='graze') this.timeline.play(collision[action]);
    else if (action==='telegraph' && this.encounter==='shore') this.timeline.play(shoreTell);
    else if (action === 'telegraph' || action === 'strike' || action === 'recover')
      this.timeline.play(timing[this.kind][action]);
    else this.timeline.clearWindows();
    this.action = action;
    this.progress = 0;
  }

  private advance(dt: number) {
    this.timeline.advance(dt);
    this.progress = this.timeline.progress;
    return this.progress === 1;
  }

  update(dt: number, state: SandboxEntityState, at: Point, player: Point, active: boolean): void {
    this.burning = state.isBurning;
    this.impact = false;
    this.lungeToken = 0;
    this.vx = this.vz = 0;
    // The fighter owns the chemistry flag and drops it after the clip.
    // A rebound is a recovery animation, never an active attack.
    if (this.action==='stumble' && state.isStaggered && state.hp>0 && !state.destroyed) {
      this.advance(dt);
      return;
    }
    if (!active || !canCombatUnitAct(state)) {
      this.enter('stopped');
      return;
    }
    if (dt <= 0) return;

    const move = moves[this.kind];
    const x = at.x - this.homeX, z = at.z - this.homeZ;
    const radius = Math.hypot(x, z);
    if ((this.action==='stumble' || this.action==='graze') && !this.advance(dt)) return;
    if (radius >= patrolLimit) this.returning = true;
    else if (radius <= 2) this.returning = false;

    if (this.returning && radius < ENEMY_LEASH && this.action === 'strike') {
      this.enter('recover');
      return;
    }
    if (this.returning && this.action === 'recover' && !this.advance(dt)) return;
    if (this.returning) {
      this.enter('patrol');
      this.yaw = Math.atan2(-x, -z);
      this.drive(move.chase, x, z, dt);
      return;
    }

    // A sidestep after lock must actually clear the lane.
    if (this.action === 'telegraph') {
      if (!this.locked && Number.isFinite(player.x) && Math.hypot(player.x-at.x,player.z-at.z)>.1)
        this.yaw=Math.atan2(player.x-at.x,player.z-at.z);
      if (!this.advance(dt)) return;
      this.enter('strike');
      this.impact = this.kind === 'guard' && this.timeline.has('hitbox');
    }
    if (this.action === 'strike') {
      if (this.progress === 1) {
        this.enter('recover');
      } else {
        // A fractional final tick keeps the lunge length independent of FPS.
        const travel = Math.min(dt / move.strike, 1 - this.progress);
        if (this.kind === 'slug' && this.timeline.has('hitbox')) {
          this.lungeToken=this.timeline.playbackToken;
          this.drive(SLUG_LUNGE * travel / dt, x, z, dt);
        }
        this.advance(dt);
      }
      return;
    }
    if (this.action === 'recover' && !this.advance(dt)) return;

    const dx = player.x - at.x, dz = player.z - at.z;
    const distance = Math.hypot(dx, dz);
    if (distance <= 12 && Math.hypot(player.x - this.homeX, player.z - this.homeZ) <= 14) {
      if (distance > 1e-6) this.yaw = Math.atan2(dx, dz);
      if (distance < move.range) {
        this.enter('telegraph');
      } else {
        this.enter('chase');
        this.drive(move.chase, x, z, dt);
      }
      return;
    }

    this.enter('patrol');
    if (this.encounter==='shore') {
      if (Math.hypot(.16*this.side-x,.42*this.side-z)<.12) this.side*=-1;
      this.yaw=Math.atan2(.16*this.side-x,.42*this.side-z);
      this.drive(radius>1.25 ? 2.55 : .65,x,z,dt);
      return;
    }
    if (Math.hypot(2 * this.side - x, .8 * this.side - z) < .25) this.side *= -1;
    this.yaw = Math.atan2(2 * this.side - x, .8 * this.side - z);
    this.drive(this.kind === 'slug' ? 1.3 : .8, x, z, dt);
  }

  private drive(speed: number, x: number, z: number, dt: number) {
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
    if (!this.returning && Math.hypot(x + fx * speed * dt, z + fz * speed * dt) >= patrolLimit) {
      // Intersect the planned step with the patrol circle without steering
      // sideways during a straight lunge or teleporting the rigid body.
      const along = x * fx + z * fz;
      const limit = Math.sqrt(along * along + patrolLimit ** 2 - x * x - z * z) - along;
      speed = Math.max(0, limit / dt);
      this.returning = true;
    }
    this.vx = speed * fx;
    this.vz = speed * fz;
  }
}
