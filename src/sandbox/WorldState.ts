// These keys belong to the authored map. Rapier handles and spawn IDs are
// short-lived, and encounter bodies (including supplies) never enter this set.
type Landmark = 'rift.wall' | `rift.guard.${number}`;
type Beacon = 'lake' | 'rift' | 'tower';
type SkyReward = 'regular' | 'amplified';

/** Progress for one field deployment. A boss rematch leaves this instance,
 * the lake relays, bridge and all live world bodies in place. */
export class WorldState {
  readonly destroyedByGameplay = new Set<Landmark>();
  readonly beacons = new Set<Beacon>();
  rotorStopped = false;
  skyReward: SkyReward | null = null;

  claimSkyReward(): SkyReward | null {
    const reward = this.beacons.size === 3 ? 'amplified' : 'regular';
    if (this.skyReward === 'amplified' || this.skyReward === reward) return null;
    return this.skyReward = reward;
  }

  reset() {
    this.destroyedByGameplay.clear();
    this.beacons.clear();
    this.rotorStopped = false;
    this.skyReward = null;
  }
}
