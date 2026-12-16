import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import rules from '../data/chemistry_rules.json';
import { MeadowReactions, isGrass, meadowHeight, roadX } from '../src/physics/MeadowReactions';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';

const water = { minX: -40, maxX: -12, minZ: -18, maxZ: 14, surfaceY: 0.15 };
const point = (x: number, z: number) => new THREE.Vector3(x, meadowHeight(x, z), z);
const origin = point(29.5, 28.5);
const offset = (x: number, z: number) => ((Math.floor(z) + 50) * 100 + Math.floor(x) + 50) * 4;
const p = offset(origin.x, origin.z);

describe('meadow reactions', () => {
  it('uses the foliage mask on lab floors, roads, the lake, the spawn pad and both ruins', () => {
    const meadow = new MeadowReactions(water);
    for (const [x, z] of [[0, -17], [roadX(5), 5], [-19, 13.9], [0, 22], [10, 10], [-18, -29]]) {
      expect(isGrass(x, z, water)).toBe(false);
      expect(meadow.react('thermal', point(x, z), 1)).toBe(0);
    }
    expect(meadow.react('thermal', origin.clone().setY(9), 2)).toBe(0);
    // Cast from a dry bank and let the advancing front hit the water margin.
    expect(meadow.react('thermal', point(-42.5, 0.5), 1)).toBeGreaterThan(0);
    meadow.step(4);
    for (const i of meadow.burning) expect(meadow.x(i)).toBeLessThan(water.minX - 1);
  });

  it('spreads in the +X, −Z wind, creates a finite gliding column and burns out deterministically', () => {
    const meadow = new MeadowReactions(water);
    expect(meadow.react('thermal', origin, 0.6)).toBe(1);
    expect(meadow.hasUpdraft(origin)).toBe(false);
    meadow.step(1);
    expect(meadow.burning.size).toBeGreaterThan(1);
    expect(meadow.hasUpdraft(origin.clone().setY(8))).toBe(true);
    expect(meadow.hasUpdraft(origin.clone().setY(origin.y + rules.sandbox.updraftHeight + 1))).toBe(false);
    expect(meadow.hasUpdraft(point(3, 0))).toBe(false);

    meadow.step(10);
    expect(meadow.burning.size).toBe(0);
    expect(meadow.hasUpdraft(origin)).toBe(false);
    expect(meadow.pixels[p]).toBe(0);
    expect(meadow.pixels[p + 1]).toBe(255);
    expect(meadow.pixels[offset(origin.x + 5, origin.z) + 1]).toBe(255);
    expect(meadow.pixels[offset(origin.x + 6, origin.z) + 1]).toBe(0);
    expect(meadow.pixels[offset(origin.x - 5, origin.z) + 1]).toBe(0);
    expect(meadow.react('thermal', origin, 0.6)).toBe(0);

    const frames = new MeadowReactions(water);
    frames.react('thermal', origin, 0.6);
    for (let i = 0; i < 660; i++) frames.step(1 / 60);
    expect(frames.pixels.every((v, i) => v === meadow.pixels[i])).toBe(true);
    const revision = meadow.revision;
    meadow.step(1);
    expect(meadow.revision).toBe(revision);
  });

  it('can accelerate a front, extinguish it, regrow the char and ignite only after the frost thaws', () => {
    const meadow = new MeadowReactions(water);
    const pixels = meadow.pixels;
    meadow.react('thermal', origin, 0.6);
    expect(meadow.react('kinetic', origin, 0.6)).toBe(1);
    meadow.step(0.2);
    expect(meadow.burning.size).toBeGreaterThan(1);
    expect(meadow.react('bio', origin, 0.6)).toBe(0);
    meadow.react('cryo', origin, 2);
    expect(meadow.burning.size).toBe(0);
    expect(pixels[p + 1]).toBeGreaterThan(0);
    expect(pixels[p + 2]).toBe(255);
    expect(meadow.react('bio', origin, 2)).toBeGreaterThan(0);
    expect(pixels[p + 3]).toBe(255);
    meadow.step(1.2);
    expect(pixels[p + 1]).toBe(0);
    expect(pixels[p + 3]).toBe(0);
    expect(pixels[p + 2]).toBeGreaterThan(0);
    expect(pixels[p + 2]).toBeLessThan(255 * .23); // wet, beneath visible frost threshold
    expect(meadow.react('thermal', origin, 0.6)).toBe(0);
    meadow.step(8.8);
    expect(pixels[p + 2]).toBe(0);
    expect(meadow.react('thermal', origin, 0.6)).toBe(1);
    meadow.reset();
    expect(meadow.pixels).toBe(pixels);
    expect(meadow.burning.size).toBe(0);
    expect(pixels.some(Boolean)).toBe(false);
  });

  it('couples fire, melt and frost to Rapier bodies and removes extinguished updrafts', async () => {
    const physics = new PhysicsWorld(new THREE.Scene(), {
      onFloatingNumber: vi.fn(), onReactionLog: vi.fn(), onSound: vi.fn(), onSpRefill: vi.fn(),
    });
    await physics.init();
    try {
      const half = new THREE.Vector3(0.3, 0.3, 0.3);
      const shrub = physics.addStaticBox(point(30.5, 28.5), half, new THREE.Group(), '草丛', ['Flammable', 'Regrowable']);
      const ice = physics.addStaticBox(point(28.5, 28.5), half, new THREE.Group(), '冰', ['Meltable']);
      const crystal = physics.addStaticBox(point(29.5, 27.5), half, new THREE.Group(), '源石', ['Flammable', 'VolatileOriginium']);
      physics.reactMeadow('thermal', origin, 0.6);
      physics.step(0.05);
      physics.step(0.05);
      expect(shrub.state.isBurning).toBe(true);
      expect(physics.patches.some(patch => patch.hasUpdraft)).toBe(true);
      expect(ice.state.destroyed).toBe(true);
      expect(crystal.state.volatileArmed).toBe(true);
      physics.reactMeadow('cryo', origin, 2);
      expect(shrub.state.isBurning).toBe(false);
      expect(crystal.state.volatileArmed).toBe(false);
      expect(physics.patches.some(patch => patch.hasUpdraft)).toBe(false);
      expect(physics.meadow.burning.size).toBe(0);

      const bush = physics.addStaticBox(point(38, 22), half, new THREE.Group(), '荆棘', ['Flammable', 'Regrowable']);
      physics.triggerExplosion(point(38, 22), 5.5, 24, 'thermal');
      expect(physics.meadow.hasUpdraft(point(38, 22))).toBe(true);
      expect(bush.state.isBurning).toBe(true);
      for (let i = 0; i < 140; i++) physics.step(0.05);
      expect(bush.state.isBurning).toBe(false);
      expect(bush.state.isScorched).toBe(true);
      physics.applyStimulusToBody(bush, {
        phase: 'bio', tier: 't1', thermalDelta: 0, kineticImpulse: 0, baseDamage: 0,
      }, new THREE.Vector3(0, 1, 0));
      expect(bush.state.isScorched).toBe(false);
      expect(bush.state.traits.has('Flammable')).toBe(true);
    } finally {
      physics.world.free();
    }
  });
});
