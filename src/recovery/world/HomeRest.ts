import { mealBowl } from './StudioInterior';
import { disposeYardParts } from './YardFinish';
import { liveRest } from '../sim/living';
import { furnitureYaw } from '../sim/furniturePose';
import type { InputSnapshot } from '../../core/InputManager';
import type { PlayerController } from '../../player/PlayerController';
import type { Furnishing, StudioHouse } from '../sim/studio';
import { studioFloor, upperFloor } from '../sim/studioStairs';
import { TICK_MS } from '../sim/types';
import { localFeet } from './HomePassage';

const quarter = Math.PI / 2;
type Resident = Pick<
  PlayerController,
  | 'position'
  | 'group'
  | 'hp'
  | 'maxHp'
  | 'energy'
  | 'seated'
  | 'householdPose'
  | 'locomotion'
  | 'damage'
  | 'swinging'
  | 'castTimer'
  | 'chargeRatio'
>;

export function mayRest(player: Resident) {
  return (
    player.hp > 0 &&
    player.locomotion === 'grounded' &&
    !player.damage.immunity &&
    !player.swinging &&
    player.castTimer <= 0 &&
    !player.chargeRatio
  );
}

export function interruptsRest(input: InputSnapshot) {
  return (
    input.moveX ||
    input.moveZ ||
    input.jumpPressed ||
    input.rollPressed ||
    input.aimHeld ||
    input.lmbPressed ||
    input.lmbHeld ||
    input.lmbReleased ||
    input.ridePressed ||
    input.letGoPressed ||
    input.lockOnPressed ||
    input.resetPressed ||
    input.previewDefeatPressed ||
    input.starHeld ||
    input.wellHeld ||
    input.wellReleased ||
    input.operatorPressed ||
    input.guidePressed
  );
}

/** Like the CourtView ledge, pose the rig only. Keep the entry capsule at
 * its walkable, tested location, so standing up can never cross a wall. */
export class HomeRest {
  private bowl?: ReturnType<typeof mealBowl>;
  rate;
  readonly started: number;
  private readonly order;
  private readonly origin;
  private readonly heading;
  private readonly position;
  private readonly yaw;
  constructor(
    readonly home: StudioHouse,
    readonly seat: Furnishing,
    private player: Resident,
    private since: number,
    readonly mode: 'seat' | 'sleep' | 'meal' = 'seat',
  ) {
    this.started = since;
    this.order = player.group.rotation.order;
    this.rate = liveRest(home, seat);
    this.origin = player.position.clone();
    this.heading = player.group.rotation.y;
    const local = localFeet(home, this.origin);
    const s = Math.sin(furnitureYaw(seat)),
      c = Math.cos(furnitureYaw(seat));
    const lateral = c * (local.x - seat.x) - s * (local.z - seat.z);
    const forward = s * (local.x - seat.x) + c * (local.z - seat.z);
    // Sit on the nearest cushion or long edge of the bed, avoiding its headboard.
    const side = Math.sign(lateral) || 1;
    const bed = seat.kind === 'bed';
    const foot = bed && forward > Math.abs(lateral) + 0.25;
    const across = bed ? (foot ? 0 : side * 0.48) : seat.kind === 'sofa' ? side * 0.29 : 0;
    const front = bed ? (foot ? 0.69 : 0.12) : seat.kind === 'sofa' ? 0.21 : 0.1;
    const x = mode === 'sleep' ? seat.x + s * 0.15 : seat.x + s * front + c * across;
    const z = mode === 'sleep' ? seat.z + c * 0.15 : seat.z + c * front - s * across;
    const angle = home.at.turn * quarter;
    const y = (seat.level ? upperFloor : studioFloor) + (mode === 'sleep' ? 0.92 : bed ? 0.72 : 0.61);
    this.position = this.origin
      .clone()
      .set(
        home.at.x + Math.cos(angle) * x + Math.sin(angle) * z,
        home.at.y + y,
        home.at.z + Math.cos(angle) * z - Math.sin(angle) * x,
      );
    this.yaw = angle + furnitureYaw(seat) + Math.PI + (mode !== 'sleep' && bed && !foot ? side * quarter : 0);
  }

  valid() {
    const p = this.player;
    return (
      mayRest(p) && p.position.distanceToSquared(this.origin) < 0.04 && this.home.items.includes(this.seat)
    );
  }

  pose() {
    const p = this.player;
    p.seated = true;
    p.householdPose = this.mode === 'seat' ? undefined : this.mode;
    p.group.rotation.set(this.mode === 'sleep' ? quarter : 0, this.yaw, 0, 'YXZ');
    p.group.position.copy(this.position);
    if (this.mode === 'meal' && !this.bowl) {
      this.bowl = mealBowl();
      this.bowl.position.set(0, 0.34, -0.38);
      p.group.add(this.bowl);
    }
  }

  // Use the existing simulation tick so pausing, slow motion and save loads
  // cannot yield extra recovery. Never grant invulnerability or revive.
  recover(tick: number) {
    if (!this.valid()) return;
    const seconds = Math.floor(((tick - this.since) * TICK_MS) / 1000);
    if (seconds < 1) return;
    this.rate = liveRest(this.home, this.seat);
    this.since += seconds * (1000 / TICK_MS);
    if (!this.rate.sp) return;
    this.player.hp = Math.min(this.player.maxHp, this.player.hp + seconds * this.rate.hp);
    this.player.energy.refillAll(seconds * this.rate.sp);
  }

  release() {
    if (this.bowl) {
      this.bowl.removeFromParent();
      disposeYardParts(this.bowl);
      this.bowl = undefined;
    }
    this.player.seated = false;
    this.player.group.position.copy(this.player.position);
    this.player.householdPose = undefined;
    this.player.group.rotation.set(0, this.heading, 0, this.order);
  }
}
