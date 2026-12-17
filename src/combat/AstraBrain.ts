import type { CombatStance } from './CombatDecisionGraph';
import { ActionTimeline, track } from './ActionTimeline';
import { canCombatUnitAct } from '../arts/ChemistryEngine';
import type { SandboxEntityState } from '../arts/types';
import asset from '../assets/characters/wildark-astra/asset.json';

export type AstraClip = 'Idle' | 'Walk' | 'Run' | 'Strafe_L' | 'Strafe_R' | 'Boss_Flare';

const clips = Object.fromEntries(asset.clips.map(clip => [clip.name, clip]));
// Both rigs stand ~1.64 m sole to crown. Their 1 m bind bounds include
// a short tuft on Astra and much taller ears on the 1.98 m rabbit.
export const astraHeight = 1.76;
export const astraScale = astraHeight / asset.height_m;
export const flareDuration = clips.Boss_Flare.duration_s;
export const flareRelease = 1.65;
const fps = asset.source_fps;
const flare = track(clips.Boss_Flare.frames - 1, [
  ['telegraph', 0, flareRelease * fps], ['turnLock', 45, 57],
  ['release', flareRelease * fps], ['recover',57,84],
], fps);
const leash = 4.5;
const opening = .75;
// Between casts, settle briefly, sidestep for two strides and close at a run then a walk.
const walk = clips.Walk.duration_s;
const approach = walk + clips.Run.duration_s;
const reposition = approach + 2 * clips.Strafe_L.duration_s;
const recovery = reposition + .3;

/** Uses world time. The rig and collision body follow the same planar position. */
export class AstraBrain {
  x: number;
  z: number;
  yaw = 0;
  clip: AstraClip = 'Idle';
  flareTime = 0;
  fired = false;
  readonly aim = {x:0, y:0, z:0};
  private readonly action = new ActionTimeline();
  get telegraph() { return this.action.has('telegraph'); }
  get locked() { return this.action.has('turnLock'); }
  backing = false;
  willCast(dt: number) { return !this.action.playing && this.clock + dt >= -1e-8; }
  private side = 1;
  private movement: 'watch' | 'approach' | 'circle' = 'watch';
  // Negative while repositioning, non-negative during the one-shot animation.
  private clock = -opening;

  constructor(private readonly homeX: number, private readonly homeZ: number) {
    this.x = homeX;
    this.z = homeZ;
  }

  reset(): void {
    this.x = this.homeX;
    this.z = this.homeZ;
    this.yaw = 0;
    this.side = 1;
    this.cancel();
  }

  private cancel(): void {
    this.action.clearWindows();
    this.backing = false;
    this.aim.x = this.aim.y = this.aim.z = 0;
    this.clip = 'Idle';
    this.movement = 'watch';
    this.clock = -opening;
    this.flareTime = 0;
    this.fired = false;
  }

  update(dt: number, state: SandboxEntityState, player: { x: number; y: number; z: number }, active: boolean,
    speed = 1, stance?: CombatStance): void {
    if (!active || !canCombatUnitAct(state)) {
      this.cancel();
      return;
    }

    this.fired = false;
    if (dt <= 0) return;
    this.backing = false;
    const dx = player.x - this.x, dz = player.z - this.z;
    const distance = Math.hypot(dx, dz);
    if (!this.locked) {
      if (distance > .001) this.yaw = Math.atan2(dx, dz);
      this.aim.x = player.x;
      this.aim.y = player.y;
      this.aim.z = player.z;
    }

    if (!this.action.playing) {
      this.clock += dt;
      if (this.clock < -1e-8) {
        this.move(dt, distance, stance);
        return;
      }
      this.action.play(flare);
      dt = Math.max(0,this.clock);
      this.clip = 'Boss_Flare';
    }
    const remaining = flareDuration - this.action.seconds;
    this.action.advance(dt * speed);
    this.flareTime = this.action.seconds;
    this.fired = this.action.fired('release');
    if (this.action.progress === 1) {
      this.action.clearWindows();
      this.clock = dt - remaining / speed - recovery;
      this.side *= -1;
      this.movement = 'approach';
      this.clip = 'Idle';
      this.flareTime = 0;
    }
  }

  private move(dt: number, distance: number, stance?: CombatStance): void {
    if (this.movement === 'watch' || this.clock < -reposition || stance === 'wait' || (distance < 1 && !stance)) {
      this.clip = 'Idle';
      return;
    }
    let x = this.x - this.homeX, z = this.z - this.homeZ;
    let fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
    const atEdge = Math.hypot(x, z) > 3.6 && x * fx + z * fz > 0;
    // Once close, finish circling for this cycle. Rechecking an exact distance
    // every frame would alternate walking and strafing along the boundary.
    if (distance < 3.5 || atEdge) this.movement = 'circle';
    const retreatBlocked = Math.hypot(x, z) > 3.6 && x * fx + z * fz < 0;
    if (stance === 'retreat' && !retreatBlocked) {
      this.clip = 'Walk';
      this.backing = true;
      fx *= -1;
      fz *= -1;
    } else if (stance ? stance !== 'approach' || atEdge : this.clock < -approach || this.movement === 'circle') {
      // A +Z-facing rig has local left along +X. Turn back before a sideways step
      // runs directly out of the arena and leaves the feet sliding in place.
      if ((x * fz - z * fx) * this.side > 3.5) this.side *= -1;
      this.clip = this.side > 0 ? 'Strafe_L' : 'Strafe_R';
      [fx, fz] = [fz * this.side, -fx * this.side];
    } else {
      this.clip = this.clock < -walk || distance > 8 ? 'Run' : 'Walk';
    }
    const step = dt * astraScale * clips[this.clip].reference_speed_m_s;
    x += fx * step;
    z += fz * step;
    const limit = leash / Math.max(leash, Math.hypot(x, z));
    this.x = this.homeX + x * limit;
    this.z = this.homeZ + z * limit;
  }
}
