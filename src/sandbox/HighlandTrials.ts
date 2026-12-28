import rules from '../../data/chemistry_rules.json';
import type { OverworldState } from '../recovery/sim/overworld';
import type { PhysicsWorld, SandboxBody } from '../physics/PhysicsWorld';
import type { PlayerController } from '../player/PlayerController';
import { WorldState } from './WorldState';

export const beacons = {
  rift: { x: 0, y: 0, z: -30.5 },
  tower: { x: 31.5, y: 10, z: -34 },
} as const;

type Actor = Pick<PlayerController, 'position' | 'locomotion' | 'hp'>;
type Guard = { body: SandboxBody; ejected: boolean };

function inReach(feet: Actor['position'], beacon: typeof beacons[keyof typeof beacons]) {
  return (feet.x-beacon.x)**2 + (feet.z-beacon.z)**2 <= 2.25**2;
}

/** Physical conditions arm the consoles. Interaction only starts an armed beacon. */
export class HighlandTrials {
  readonly world = new WorldState();
  get lake() { return this.world.beacons.has('lake'); }
  get rift() { return this.world.beacons.has('rift'); }
  get tower() { return this.world.beacons.has('tower'); }
  get wallBroken() { return this.world.destroyedByGameplay.has('rift.wall'); }
  get rotorStopped() { return this.world.rotorStopped; }
  guardsLeft = 0;
  onRoof = false;
  atConsole: keyof typeof beacons | null = null;

  private wall!: SandboxBody;
  private rotor!: SandboxBody;
  private guards: readonly Guard[] = [];
  private previousAngle?: number;
  private brakingTime = 0;

  get count() { return this.world.beacons.size; }
  get riftReady() { return this.wallBroken && this.guardsLeft === 0; }

  reset(wall: SandboxBody, rotor: SandboxBody, guards: readonly Guard[]): void {
    this.wall = wall;
    this.rotor = rotor;
    this.guards = guards;
    this.guardsLeft = guards.length;
    this.previousAngle = rotor.windmillAngle;
    this.brakingTime = 0;
    this.world.reset();
    this.onRoof = false;
    this.atConsole = null;
  }

  restore(saved: OverworldState, physics: PhysicsWorld) {
    if (saved.wall) {
      this.world.destroyedByGameplay.add('rift.wall');
      physics.destroyBody(this.wall,true);
    }
    this.guardsLeft = this.guards.length;
    this.guards.forEach((guard,i) => {
      if (!(saved.guards & (1<<i))) return;
      this.world.destroyedByGameplay.add(`rift.guard.${i}`);
      this.guardsLeft--;
      physics.destroyBody(guard.body,true);
    });
    this.world.rotorStopped = saved.braked;
    this.world.skyReward = saved.core;
    for (const beacon of saved.beacons) this.world.beacons.add(beacon);
  }

  private checkRotor(dt: number): void {
    if (this.rotorStopped || dt <= 0) return;
    const { state, windmillAngle } = this.rotor;
    const previous = this.previousAngle;
    this.previousAngle = windmillAngle;
    // PhysicsWorld advances at most 50 ms per step and chilled blades turn at 0.35 rad/s.
    const step = Math.min(dt, .05);
    const travel = previous != null && windmillAngle != null ? Math.abs(windmillAngle-previous) : Infinity;
    const jammed = state.isJammed && travel <= 1e-7;
    const chilled = state.temperature <= rules.thermal.chillThreshold && travel <= .35 * step + 1e-7;
    this.brakingTime = !state.destroyed && (jammed || chilled) ? this.brakingTime + step : 0;
    this.world.rotorStopped = this.brakingTime >= .5 - 1e-7;
  }

  update(dt: number, player: Actor, lakeOnline: boolean, interact: boolean): void {
    if (lakeOnline) this.world.beacons.add('lake');
    const cleared = this.world.destroyedByGameplay;
    if (this.wall.fractured) cleared.add('rift.wall');
    this.guardsLeft = 0;
    for (let i = 0; i < this.guards.length; i++) {
      const { body, ejected } = this.guards[i];
      const key = `rift.guard.${i}` as const;
      if (ejected || body.state.hp <= 0 || (body.state.destroyed && !body.removedSilently)) cleared.add(key);
      if (!cleared.has(key)) this.guardsLeft++;
    }
    this.checkRotor(dt);

    const feet = player.position;
    const supported = player.hp > 0 && (player.locomotion === 'grounded' || player.locomotion === 'crouching');
    this.onRoof = supported && Math.abs(feet.y-beacons.tower.y) < .15 &&
      feet.x >= 27.5 && feet.x <= 34.5 && feet.z >= -37.5 && feet.z <= -30.5;
    this.atConsole = this.onRoof && inReach(feet, beacons.tower) ? 'tower'
      : supported && Math.abs(feet.y-beacons.rift.y) < .15 && inReach(feet, beacons.rift) ? 'rift' : null;

    if (!interact) return;
    if (this.atConsole === 'rift' && this.riftReady) this.world.beacons.add('rift');
    if (this.atConsole === 'tower' && this.rotorStopped) this.world.beacons.add('tower');
  }
}
