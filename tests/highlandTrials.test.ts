import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Group, Scene, Vector3 } from 'three';
import { PHASE_CONFIGS } from '../src/arts/EnergyCircuit';
import { PhysicsWorld, type SandboxBody } from '../src/physics/PhysicsWorld';
import { beacons, HighlandTrials } from '../src/sandbox/HighlandTrials';

let physics: PhysicsWorld, wall: SandboxBody, rotor: SandboxBody, trials: HighlandTrials;
let guards: { body: SandboxBody; ejected: boolean }[];
let actor: Parameters<HighlandTrials['update']>[1];

beforeEach(async () => {
  physics = new PhysicsWorld(new Scene(), {
    onReactionLog: vi.fn(), onFloatingNumber: vi.fn(), onSound: vi.fn(), onSpRefill: vi.fn(),
  });
  await physics.init();
  wall = physics.addStaticBox(new Vector3(0,1.9,-27), new Vector3(3.5,1.9,.6), new Group(), '脆岩', ['BrittleRock']);
  rotor = physics.addStaticBox(new Vector3(22.5,5.2,-29.8), new Vector3(3.2,3.2,.5), new Group(), '风车', ['Mechanical']);
  rotor.isWindmill = true;
  rotor.windmillAngle = 0;
  guards = [-3,3].map(x => ({
    body: physics.addKinematicUnit(new Vector3(x,1,-34), new Vector3(.5,1,.5), new Group(), '守卫', 80),
    ejected: false,
  }));
  trials = new HighlandTrials();
  trials.reset(wall,rotor,guards);
  actor = { hp: 5, locomotion: 'grounded', position: new Vector3().copy(beacons.rift) };
});

afterEach(() => physics.world.free());

function advance(frames = 1, interact = false, lake = false) {
  for (let i=0; i<frames; i++) {
    physics.step(1/60);
    trials.update(1/60,actor,lake,interact && i === 0);
  }
}

function cast(phase: 'bio'|'cryo'|'thermal', target = rotor) {
  physics.applyStimulusToBody(target, { ...PHASE_CONFIGS[phase].t1, phase, tier:'t1' }, new Vector3(0,0,-1));
}

describe('裂谷爆破信标', () => {
  it('requires an actual fracture and every guard defeated or ejected, then a fresh interaction', () => {
    advance(1,true);
    expect(trials.atConsole).toBe('rift');
    expect(trials.rift).toBe(false);
    physics.triggerExplosion(new Vector3(0,.9,-24.5),6.2,34,'thermal');
    physics.destroyBody(guards[0].body);
    cast('cryo',guards[1].body);
    advance(1,true);
    expect(trials.wallBroken).toBe(true);
    expect(trials.guardsLeft).toBe(1);
    expect(trials.rift).toBe(false);
    guards[1].ejected = true;
    advance();
    expect(trials.riftReady).toBe(true);
    expect(trials.rift).toBe(false);
    actor.position.x += 2.26;
    advance(1,true);
    expect(trials.atConsole).toBeNull();
    actor.position.copy(beacons.rift);
    actor.locomotion = 'airborne';
    advance(1,true);
    expect(trials.rift).toBe(false);
    actor.locomotion = 'grounded';
    advance(1,true);
    expect(trials.rift).toBe(true);
  });

  it('does not credit removing a wall without fracturing the rock', () => {
    for (const guard of guards) guard.body.state.hp = 0;
    physics.destroyBody(wall);
    advance(1,true);
    expect(trials.guardsLeft).toBe(0);
    expect(trials.wallBroken).toBe(false);
    expect(trials.rift).toBe(false);
  });
});

describe('观测风车信标', () => {
  it.each(['cryo','bio'] as const)('requires half a second of uninterrupted braking with %s and a supported landing', phase => {
    actor.position.copy(beacons.tower);
    advance(60,true);
    expect(trials.atConsole).toBe('tower');
    expect(trials.tower).toBe(false);
    cast(phase);
    advance(29,true);
    expect(trials.rotorStopped).toBe(false);
    advance();
    expect(trials.rotorStopped).toBe(true);
    expect(trials.tower).toBe(false);
    cast('thermal');
    actor.locomotion = 'riding';
    advance(60,true);
    expect(trials.onRoof).toBe(false);
    actor.locomotion = 'grounded';
    actor.hp = 0;
    advance(1,true);
    expect(trials.atConsole).toBeNull();
    actor.hp = 5;
    actor.position.y += .5;
    advance(1,true);
    expect(trials.onRoof).toBe(false);
    actor.position.set(28,10,-34);
    advance(1,true);
    expect(trials.onRoof).toBe(true);
    expect(trials.atConsole).toBeNull();
    expect(trials.tower).toBe(false);
    actor.position.copy(beacons.tower);
    actor.locomotion = 'crouching';
    advance(1,true);
    expect(trials.tower).toBe(true);
  });

  it('resets partial braking on a restart and rejects normal rotation with a stale jam flag', () => {
    cast('bio');
    advance(25);
    cast('thermal');
    advance();
    cast('bio');
    advance(10);
    expect(trials.rotorStopped).toBe(false);
    for (let i=0; i<60; i++) {
      rotor.windmillAngle! += 1.65/60;
      advance();
    }
    expect(trials.rotorStopped).toBe(false);
    advance(30);
    expect(trials.rotorStopped).toBe(true);
  });

  it('counts each activated beacon once and drops all latches on reset', () => {
    physics.triggerExplosion(new Vector3(0,.9,-24.5),6.2,34,'thermal');
    for (const guard of guards) guard.ejected = true;
    cast('bio');
    advance(30,true,true);
    expect(trials.count).toBe(2);
    actor.position.copy(beacons.tower);
    advance(1,true,true);
    advance(1,true,true);
    expect(trials.count).toBe(3);
    trials.reset(wall,rotor,guards);
    expect(trials.count).toBe(0);
    expect(trials.rotorStopped).toBe(false);
    expect(trials.wallBroken).toBe(false);
    expect(trials.atConsole).toBeNull();
  });
});
