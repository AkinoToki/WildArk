import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Group, PerspectiveCamera, Scene, Vector3 } from 'three';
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

describe('Maple honey field ration', () => {
  const sprint = { ...idle, moveX: 1, sprint: true };

  it('adds 15% to ordinary ground sprints and returns to base speed when it expires', () => {
    function run() {
      for (let i = 0; i < 30; i++) player.update(1/60, sprint, false);
      return player.velocity.x;
    }
    expect(run()).toBeCloseTo(12.2);
    player.fieldRation = true;
    expect(run()).toBeCloseTo(12.2 * 1.15);
    player.fieldRation = false;
    expect(run()).toBeCloseTo(12.2);
  });

  it('uses only the stronger bonus when wearing trail boots with active rations', () => {
    const run = () => {
      for (let i = 0; i < 30; i++) player.update(1/60, sprint, false);
      return player.velocity.x;
    };
    player.trailBoots = true;
    expect(run()).toBeCloseTo(12.2 * 1.10);
    player.fieldRation = true;
    expect(run()).toBeCloseTo(12.2 * 1.15);
    player.fieldRation = false;
    player.trailBoots = false;
    expect(run()).toBeCloseTo(12.2);
  });

  it.each(['walk', 'crouching', 'airborne', 'riding', 'gliding', 'locked', 'ice'] as const)(
    'does not affect %s movement', mode => {
      const target = mode === 'locked'
        ? physics.addStaticBox(new Vector3(0,1,-6), new Vector3(1,1,1), new Group(), 'target', ['CombatUnit']) : null;
      if (mode === 'ice') physics.spawnSurfacePatch('ice_slide', new Vector3(), new Vector3(0,1,0), 3);
      physics.world.updateSceneQueries();
      function speed(buff: boolean) {
        player.resetPosition();
        player.position.set(0, 0, 0);
        player.fieldRation = buff;
        player.lockedTarget = target;
        if (mode === 'airborne' || mode === 'gliding' || mode === 'riding') player.position.y = 5;
        if (mode !== 'locked' && mode !== 'walk' && mode !== 'ice') player.locomotion = mode;
        player.update(1/60, { ...sprint, sprint: mode !== 'walk' }, false);
        expect(player.lockedTarget).toBe(target);
        return player.velocity.x;
      }
      const normal = speed(false);
      expect(normal).toBeGreaterThan(0);
      expect(speed(true)).toBeCloseTo(normal, 8);
    });
});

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
