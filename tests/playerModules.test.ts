import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PerspectiveCamera, Scene } from 'three';
import { EnergyCircuit } from '../src/arts/EnergyCircuit';
import type { InputSnapshot } from '../src/core/InputManager';
import { SoundSynth } from '../src/core/SoundSynth';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { PlayerController } from '../src/player/PlayerController';

const idle: InputSnapshot = {
  moveX: 0, moveZ: 0, sprint: false, jumpHeld: false, jumpPressed: false,
  aimHeld: false, lmbHeld: false, lmbPressed: false, lmbReleased: false, lmbHoldDuration: 0,
  mouseDX: 0, mouseDY: 0, tabHeld: false, lockOnPressed: false, ridePressed: false,
  rollPressed: false, descendHeld: false, letGoPressed: false, interactPressed: false,
  resetPressed: false, previewDefeatPressed: false, toggleHintsPressed: false,
  cyclePhasePressed: false, cycleTimePressed: false, toggleMutePressed: false, selectSlot: null,
};

let physics: PhysicsWorld, player: PlayerController;

beforeEach(async () => {
  const scene = new Scene();
  physics = new PhysicsWorld(scene, {
    onFloatingNumber: vi.fn(), onReactionLog: vi.fn(), onSound: vi.fn(), onSpRefill: vi.fn(),
  });
  await physics.init();
  const sound = new SoundSynth();
  sound.enabled = false;
  player = new PlayerController(scene, new PerspectiveCamera(), physics, new EnergyCircuit(), sound);
  player.position.set(0,0,0);
});
afterEach(() => physics.world.free());

describe('Player input order', () => {
  it('keeps moving while the phase wheel blocks mouse look and cast release', () => {
    player.update(1/60, { ...idle, aimHeld: true, lmbHeld: true }, false);
    const charge = player.chargeRatio;
    expect(charge).toBeGreaterThan(0);
    const release = { ...idle, aimHeld: true, lmbReleased: true, moveZ: -1, mouseDX: 120 };
    player.update(1/60, release, true);
    expect(player.position.z).toBeLessThan(0);
    expect(player.yaw).toBe(0);
    expect(player.chargeRatio).toBe(charge);
    expect(player.castTimer).toBe(0);
    player.update(1/60, release, false);
    expect(player.yaw).toBeLessThan(0);
    expect(player.chargeRatio).toBe(0);
    expect(player.castTimer).toBeGreaterThan(0);
  });

  it('reports the actual tier cost after collecting the upgraded core', () => {
    player.energy.collectCore(true);
    const notify = vi.fn();
    player.onCastEffect = notify;
    for (let i = 0; i < 33; i++) player.energy.trySpend('thermal','t2');
    player.chargeRatio = 1;
    player.update(1/60, { ...idle, aimHeld:true, lmbReleased:true }, false);
    expect(notify).toHaveBeenCalledWith(expect.stringContaining('3 SP'),'thermal');
    expect(player.energy.getSp('thermal')).toBe(1);
  });

  it('rolls along the new camera heading and cancels a simultaneous charged release before spending SP', () => {
    const sp = player.energy.getAllSp();
    player.chargeRatio = 1;
    player.update(1/60, {
      ...idle, mouseDX: Math.PI / (2 * .0024), rollPressed: true, aimHeld: true, lmbReleased: true,
    }, false);
    expect(player.position.x).toBeGreaterThan(0);
    expect(player.position.z).toBeCloseTo(0);
    expect(player.locomotion).toBe('rolling');
    expect(player.chargeRatio).toBe(0);
    expect(player.castTimer).toBe(0);
    expect(player.energy.getAllSp()).toEqual(sp);
  });
});
