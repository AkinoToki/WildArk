import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { EnergyCircuit } from '../src/arts/EnergyCircuit';
import type { InputSnapshot } from '../src/core/InputManager';
import { SoundSynth } from '../src/core/SoundSynth';
import { DRY } from '../src/core/Weather';
import { meadowHeight } from '../src/physics/MeadowReactions';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { FlightDrive } from '../src/player/FlightDrive';
import { PlayerController } from '../src/player/PlayerController';

describe('Staff ascent reserve', () => {
  it.each([30, 60, 144])('delivers the same climb duration at %i Hz, including partial ticks', hz => {
    const drive = new FlightDrive();
    let seconds = 0;
    for (let i = 0; i < hz * 4; ++i) seconds += drive.advance(1 / hz, true, false, 0) / hz;
    expect(seconds).toBeCloseTo(2.6);
    expect(drive.charge).toBe(0);
    drive.configure('field', true);
    expect(drive.advance(1, true, false, .65)).toBe(0);
    expect(drive.advance(1, true, false, .66)).toBe(1);
    expect(drive.charge).toBe(1);
  });

  it('disables lift at the lake until restoration, keeps Astra unrestricted', () => {
    const drive = new FlightDrive();
    drive.configure('lake', false);
    expect(drive.unlocked).toBe(false);
    expect(drive.advance(1, true, true, 1)).toBe(0);
    for (const mode of ['lake', 'astra'] as const) {
      drive.configure(mode, mode === 'lake');
      expect(drive.unlocked).toBe(true);
      expect(drive.limited).toBe(false);
      expect(drive.advance(60, true, false, 0)).toBe(1);
      expect(drive.charge).toBe(1);
    }
  });
});

describe('Staff flight in the sandbox', () => {
  const V = THREE.Vector3;
  const weather = { ...DRY };
  let player: PlayerController;
  let physics: PhysicsWorld;

  beforeEach(async () => {
    const scene = new THREE.Scene();
    Object.assign(weather, DRY);
    physics = new PhysicsWorld(scene, {
      onFloatingNumber: vi.fn(), onReactionLog: vi.fn(), onSound: vi.fn(), onSpRefill: vi.fn(),
    }, weather);
    await physics.init();
    physics.addStaticBox(new V(0, -.5, 0), new V(50, .5, 50), new THREE.Group(), 'ground');
    physics.world.updateSceneQueries();
    const sound = new SoundSynth();
    sound.enabled = false;
    player = new PlayerController(scene, new THREE.PerspectiveCamera(), physics, new EnergyCircuit(), sound);
    player.position.set(0, 0, 0);
    player.onCastEffect = vi.fn();
  });
  afterEach(() => physics.world.free());

  function tick(input: Partial<InputSnapshot>, frames = 1): void {
    const sample = { moveX: 0, moveZ: 0, mouseDX: 0, mouseDY: 0, selectSlot: null, ...input } as InputSnapshot;
    for (let i = 0; i < frames; i++) player.update(1 / 60, sample, false);
  }

  it('can launch from a tall eastern roof without clipping through it, then eases down over the seam',()=>{
    physics.addStaticBox(new V(126,61.51,13),new V(2,.15,1.4),new THREE.Group(),'检修台');
    physics.world.updateSceneQueries();
    player.position.set(126,61.66,13);
    tick({ridePressed:true});
    expect(player.position.y).toBeGreaterThan(61.66);
    tick({jumpHeld:true},90);
    expect(player.position.y).toBeCloseTo(70);
    player.position.x=49;
    tick({});
    expect(player.position.y).toBeGreaterThan(69.8);
    tick({},300);
    expect(player.position.y).toBeLessThanOrEqual(34.1);
  });

  it('explains a locked R without lifting, then allows takeoff when the beacon is online', () => {
    player.flight.configure('lake', false);
    tick({ ridePressed: true });
    expect(player.onCastEffect).toHaveBeenCalledWith('重启寒湖信标后解锁反重力御杖飞行');
    expect(player.locomotion).toBe('grounded');
    expect(player.position.y).toBeCloseTo(0);
    player.flight.configure('lake', true);
    tick({ ridePressed: true });
    tick({ jumpHeld: true }, 240);
    expect(player.locomotion).toBe('riding');
    expect(player.position.y).toBeCloseTo(34);
    expect(player.flight.charge).toBe(1);
  });

  it('keeps hover and descent after exhaustion, prevents remount lift and restores on glide', () => {
    tick({ ridePressed: true });
    tick({ jumpHeld: true }, 240);
    const y = player.position.y;
    expect(y).toBeGreaterThan(16);
    expect(y).toBeLessThan(30);
    expect(player.flight.charge).toBe(0);
    tick({ jumpHeld: true }, 60);
    expect(Math.abs(player.position.y - y)).toBeLessThan(.35);
    tick({ ridePressed: true }, 40);
    expect(player.locomotion).toBe('riding');
    expect(player.flight.charge).toBe(0);
    expect(player.position.y).toBeLessThan(y + .35);
    tick({ descendHeld: true }, 30);
    expect(player.position.y).toBeLessThan(y - 2);
    expect(player.flight.charge).toBe(0);
    tick({ ridePressed: true });
    tick({ jumpPressed: true });
    expect(player.locomotion).toBe('gliding');
    expect(player.flight.charge).toBe(1);
  });

  it('only drains during active ascent and recharges on landing or reset', () => {
    tick({ ridePressed: true });
    tick({ jumpHeld: true }, 30);
    const charge = player.flight.charge;
    expect(charge).toBeLessThan(1);
    tick({}, 20);
    tick({ jumpHeld: true, descendHeld: true }, 10);
    tick({ descendHeld: true }, 10);
    expect(player.flight.charge).toBe(charge);
    tick({ ridePressed: true });
    tick({}, 90);
    expect(player.locomotion).toBe('grounded');
    expect(player.flight.charge).toBe(1);
    tick({ ridePressed: true, jumpHeld: true });
    expect(player.flight.charge).toBeLessThan(1);
    player.resetPosition();
    expect(player.flight.charge).toBe(1);
  });

  it.each(['fire', 'grass', 'steam', 'wind'])('refills during flight in a real %s updraft or gust', kind => {
    const ground = new V(29.5, meadowHeight(29.5, 28.5), 28.5);
    player.position.copy(ground);
    tick({ ridePressed: true });
    tick({ jumpHeld: true }, 20);
    expect(player.flight.charge).toBeLessThan(1);
    if (kind === 'fire') physics.spawnSurfacePatch('burning_zone', ground, new V(0, 1, 0), 3.4, true);
    if (kind === 'grass') physics.meadow.react('thermal', ground, 2);
    if (kind === 'steam') physics.climate.steam(ground, 2.45);
    if (kind === 'wind') weather.wind = 1;
    tick({ jumpHeld: true });
    expect(player.flight.charge).toBe(1);
    expect(player.locomotion).toBe('riding');
  });
});
