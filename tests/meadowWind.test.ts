import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { MeadowWind } from '../src/visuals/MeadowWind';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import type { LocomotionState } from '../src/player/PlayerController';

const point = () => new THREE.Vector3(-8, 0, 4);
const walker = (locomotion: LocomotionState, speed = 0, height = 0) => ({
  position: point().setY(height), locomotion, velocity: new THREE.Vector3(speed, 0, 0),
});
const field = {
  bodies: [],
  waterBounds: { minX: -40, maxX: -12, minZ: -18, maxZ: 14, surfaceY: .15 },
  raycast: (p: THREE.Vector3) => ({ point: p.clone().setY(0), normal: new THREE.Vector3(0, 1, 0), distance: p.y }),
};
function sample(wind: MeadowWind, dx: number, dz = 0) {
  const { x, z } = point();
  const size = wind.texture.image.width;
  const offset = 2 * (Math.floor((z + dz + 50) * size / 100) * size + Math.floor((x + dx + 50) * size / 100));
  return new THREE.Vector2(wind.pixels[offset] - 128, wind.pixels[offset + 1] - 128);
}

describe('meadow pressure', () => {
  it('records the direction of travel and gives a roll a longer recovery than footsteps', () => {
    const wind = new MeadowWind();
    const idle = walker('grounded');
    wind.update(.05, walker('grounded', 5), field);
    expect(sample(wind, 0).x).toBeGreaterThan(40);
    wind.update(1.2, idle, field);
    expect(sample(wind, 0).length()).toBe(0);
    wind.update(.05, walker('rolling', -11), field);
    wind.update(3.4, idle, field);
    expect(sample(wind, 0).x).toBeLessThan(-12);
    wind.update(1.7, idle, field);
    expect(wind.pixels.every(v => v === 128)).toBe(true);
    const version = wind.texture.version;
    wind.update(.5, idle, field);
    expect(wind.texture.version).toBe(version);
  });

  it('spreads a shock outwards, wipes pending fronts on reset and ignores remote impacts', () => {
    const wind = new MeadowWind();
    wind.setQuality(true);
    const idle = walker('grounded');
    wind.shock(point(), 7, 1);
    wind.update(1/30, idle, field);
    expect(sample(wind, .5).x).toBeGreaterThan(50);
    expect(sample(wind, 4).x).toBe(0);
    for (let i = 0; i < 8; i++) wind.update(1/30, idle, field);
    expect(sample(wind, 4).x).toBeGreaterThan(25);
    expect(sample(wind, -4).x).toBeLessThan(-25);
    wind.reset();
    wind.shock(point().setY(10), 7, 1);
    wind.update(1/30, idle, field);
    expect(wind.pixels.every(v => v === 128)).toBe(true);
  });

  it('keeps elevated decks out of trails and attenuates a skimmer with altitude', () => {
    const wind = new MeadowWind();
    wind.update(.05, walker('rolling', 10, 2), field);
    wind.update(.05, walker('riding', 12, 6), field);
    wind.update(.05, walker('riding', 12, 3), {
      ...field, raycast: p => ({ ...field.raycast(p), distance: 1 }),
    });
    expect(wind.pixels.every(v => v === 128)).toBe(true);
    wind.update(.05, walker('riding', 12, 3), field);
    const high = sample(wind, 1).length();
    expect(high).toBeGreaterThan(0);
    wind.update(.05, walker('riding', 12, 1.2), field);
    expect(sample(wind, 1).length()).toBeGreaterThan(high);
  });

  it('only presses the meadow with grounded props, keeping all reaction channels independent', async () => {
    const physics = new PhysicsWorld(new THREE.Scene(), {
      onFloatingNumber: vi.fn(), onReactionLog: vi.fn(), onSound: vi.fn(), onSpRefill: vi.fn(),
    });
    await physics.init();
    try {
      const wind = new MeadowWind();
      const idle = walker('grounded');
      const stone = physics.addDynamicSphere(point().setY(3), 1, new THREE.Group(), 'rock', ['MovableBody'], 5, 3);
      stone.prevVel.set(6, 0, 0);
      wind.update(.05, idle, physics);
      expect(sample(wind, 0).length()).toBe(0);
      stone.mesh.position.y = 1;
      wind.update(.05, idle, physics);
      expect(sample(wind, 0).x).toBeGreaterThan(80);
      expect(physics.meadow.pixels.some(Boolean)).toBe(false);
      expect(physics.meadow.react('thermal', point(), 1)).toBeGreaterThan(0);
      wind.reset();
      expect(physics.meadow.burning.size).toBeGreaterThan(0);
    } finally {
      physics.world.free();
    }
  });
});
