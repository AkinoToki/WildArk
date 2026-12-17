import { describe, expect, it } from 'vitest';
import { WorldState } from '../src/sandbox/WorldState';

describe('one highland deployment', () => {
  it('claims SKY once per tier and clears all map progress only on full reset', () => {
    const world = new WorldState();
    world.destroyedByGameplay.add('rift.wall').add('rift.guard.0');
    world.rotorStopped = true;
    world.beacons.add('rift').add('tower').add('rift');
    expect(world.claimSkyReward()).toBe('regular');
    expect(world.claimSkyReward()).toBeNull();
    world.beacons.add('lake');
    expect(world.claimSkyReward()).toBe('amplified');
    expect(world.claimSkyReward()).toBeNull();
    world.reset();
    expect(world.destroyedByGameplay.size).toBe(0);
    expect(world.beacons.size).toBe(0);
    expect(world.rotorStopped).toBe(false);
    expect(world.skyReward).toBeNull();
    expect(world.claimSkyReward()).toBe('regular');
  });
});
