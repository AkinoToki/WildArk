import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Group, Scene, Vector3 } from 'three';
import { EnergyCircuit } from '../src/arts/EnergyCircuit';
import { Letters } from '../src/east/Letters';
import { WhaleTrail } from '../src/east/WhaleTrail';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { createRecoveryWorld } from '../src/recovery/sim/engine';
import type { OverworldState } from '../src/recovery/sim/overworld';
import { validateSnapshot } from '../src/recovery/storage/store';
import { FerryBridge } from '../src/sandbox/FerryBridge';
import { HighlandTrials } from '../src/sandbox/HighlandTrials';
import { LakeTrial } from '../src/sandbox/LakeTrial';
import { OverworldMemory } from '../src/sandbox/OverworldMemory';

let physics: PhysicsWorld;
beforeEach(async () => {
  physics = new PhysicsWorld(new Scene(), {
    onFloatingNumber:vi.fn(),onReactionLog:vi.fn(),onSound:vi.fn(),onSpRefill:vi.fn(),
  });
  await physics.init();
});
afterEach(() => physics.world.free());

const all: OverworldState = {
  relays:['木箱','藤蔓','冰块'], beacons:['rift','tower','lake'], wall:true, guards:3,
  braked:true, core:'amplified', pages:15, bloomed:true, whale:7,
};

function mount() {
  const highlands = new HighlandTrials();
  const trial = new LakeTrial();
  const body = (x:number) => physics.addStaticBox(new Vector3(x,0,-25),new Vector3(.5,.5,.5),new Group(),'fixture');
  const wall = body(0);
  const guards = [-6,6].map(x=>({body:body(x),ejected:false}));
  highlands.reset(wall,body(28),guards);
  trial.reset(body(-23));
  const field = {
    trial, highlands, journal:new Letters(), trail:new WhaleTrail(),
    arena:{updateBeacons:vi.fn(),hideCollectedCore:vi.fn()},
    energy:new EnergyCircuit(), physics, bridge:new FerryBridge(physics.scene),
  };
  return {...field,memory:new OverworldMemory(field),wall,guards};
}

it('reopens the physical bridge and rift without replaying a combat grant or pickup', () => {
  const {memory,arena,highlands,bridge,wall,guards,trial,energy,journal,trail} = mount();
  energy.trySpend('cryo','t2');
  const sp = energy.getSp('cryo');
  memory.restore(all);
  expect(trial.solutions).toEqual(all.relays);
  expect(trial.levels).toEqual([1,1,1]);
  expect(trial.count).toBe(3);
  expect(trial.online && bridge.group.visible).toBe(true);
  const deck = physics.raycast(new Vector3(-26,8,7),new Vector3(0,-1,0),10)!;
  expect(deck.point.y).toBeCloseTo(1.6*(14.6-7)/13.1,4);
  expect(wall.state.destroyed && guards.every(g=>g.body.state.destroyed)).toBe(true);
  expect(physics.raycast(new Vector3(0,8,-25),new Vector3(0,-1,0),10)).toBeFalsy();
  expect([...highlands.world.beacons]).toEqual(all.beacons);
  expect(highlands.riftReady && highlands.rotorStopped).toBe(true);
  expect(arena.updateBeacons).toHaveBeenCalledWith(true,true,true);
  expect(arena.hideCollectedCore).toHaveBeenCalledOnce();
  expect(highlands.world.claimSkyReward()).toBeNull();
  expect(energy.getSp('cryo')).toBe(sp);
  expect(energy.getCost('cryo','t2')).toBe(3);
  expect(physics.callbacks.onSpRefill).not.toHaveBeenCalled();
  expect(journal.complete && trail.complete && trail.unlocked).toBe(true);
  const recovery = {state:createRecoveryWorld(),inTrial:false,saveNow:vi.fn()};
  recovery.state.overworld = structuredClone(all);
  memory.sync(recovery);
  expect(recovery.saveNow).not.toHaveBeenCalled();
});

it('saves once on a real latch, isolates temporary yards, and resumes a partial field', () => {
  const {memory,trial,highlands,journal,trail,wall} = mount();
  const recovery = {state:createRecoveryWorld(),inTrial:false,saveNow:vi.fn()};
  const rev = recovery.state.header.revision;
  memory.restore(recovery.state.overworld);
  trial.levels[1] = .8;
  trail.charge[0] = .7;
  journal.archive.add(0);
  memory.sync(recovery);
  expect(recovery.saveNow).not.toHaveBeenCalled();
  trial.solutions[2] = '登顶';
  trial.count = 1;
  wall.fractured = true;
  highlands.world.destroyedByGameplay.add('rift.wall');
  highlands.world.destroyedByGameplay.add('rift.guard.1');
  journal.found.add(2);
  trail.lit[0] = true;
  trail.count = 1;
  memory.sync(recovery);
  memory.sync(recovery);
  expect(recovery.saveNow).toHaveBeenCalledOnce();
  expect(recovery.state.header.revision).toBe(rev+1);
  expect(validateSnapshot(recovery.state).valid).toBe(true);
  recovery.inTrial = true;
  trial.solutions[0] = '浮冰';
  trial.count++;
  journal.found.add(1);
  memory.sync(recovery);
  expect(recovery.saveNow).toHaveBeenCalledOnce();
  physics.clearDynamicWorld();
  const restored = mount();
  restored.memory.restore(recovery.state.overworld);
  expect(restored.trial.solutions).toEqual([null,null,'登顶']);
  expect(restored.trial.levels).toEqual([0,0,1]);
  expect(restored.bridge.group.visible).toBe(false);
  expect(restored.highlands.guardsLeft).toBe(1);
  expect(restored.guards.map(g=>g.body.state.destroyed)).toEqual([false,true]);
  expect(restored.highlands.riftReady).toBe(false);
  expect([...restored.journal.found]).toEqual([2]);
  expect(restored.trail.charge).toEqual([1,0,0]);
});

it('preserves an unclaimed upgrade when SKY was collected before the third beacon', () => {
  const {memory,arena,highlands,energy} = mount();
  memory.restore({...all,core:'regular'});
  expect(energy.getCost('bio','t2')).toBe(6);
  expect(arena.hideCollectedCore).not.toHaveBeenCalled();
  expect(highlands.world.claimSkyReward()).toBe('amplified');
  expect(highlands.world.claimSkyReward()).toBeNull();
});
