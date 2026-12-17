import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PlayerWell } from '../src/combat/PlayerWell';
import { AstraGravity } from '../src/combat/AstraGravity';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import type { WorldTrait } from '../src/arts/types';

const V = THREE.Vector3;
const at = (x: number, z = 0, y = 1) => new V(x, y, 24 + z);
const dt = 1 / 60;
let physics: PhysicsWorld;
let well: PlayerWell;

beforeEach(async () => {
  physics = new PhysicsWorld(new THREE.Scene(), {
    onFloatingNumber: vi.fn(), onReactionLog: vi.fn(), onSound: vi.fn(), onSpRefill: vi.fn(),
  });
  await physics.init();
  physics.addStaticBox(at(0, 0, -.5), new V(30, .5, 30), new THREE.Group(), 'floor');
  well = new PlayerWell(physics.scene, physics);
  well.onOverload = vi.fn();
  well.cast(at(0));
});
afterEach(() => physics.world.free());

function item(p: THREE.Vector3, ...traits: WorldTrait[]) {
  return physics.addDynamicSphere(p, .25, new THREE.Group(), 'cargo', ['MovableBody', ...traits], 2, 1);
}

function boss(p: THREE.Vector3) {
  return physics.addKinematicUnit(p, new V(.4, .88, .4), new THREE.Group(), 'Astra', 900);
}

function rivalWell() {
  const hostile = new AstraGravity(physics);
  const target = { position: at(9), velocity: new V(), locomotion: 'grounded' } as Parameters<AstraGravity['beforeStep']>[1];
  hostile.spawn('well', at(0));
  hostile.afterStep(1.1, target, false); // Finish the telegraph.
  return {hostile, target};
}

function tick(count = 1, step = dt) {
  for (let i = 0; i < count; i++) {
    well.beforeStep(step);
    physics.step(step);
    well.afterStep(step, false);
  }
}

describe('Astra operator gravity well', () => {
  it('draws movable cargo and unplants an AI fighter, respecting distance, stasis and solid cover', () => {
    const rock = item(at(4));
    const fighter = item(at(-4), 'CombatUnit');
    fighter.selfPropelled = true;
    const far = item(at(9));
    const locked = item(at(0, 3));
    physics.applyStimulusToBody(locked, {
      phase: 'kinetic', tier: 't2', baseDamage: 0, thermalDelta: 0, kineticImpulse: 0,
    }, new V(0,0,-1));
    const covered = item(at(0, -4));
    physics.addStaticBox(at(0, -2), new V(1, 2, .25), new THREE.Group(), 'wall');
    physics.world.updateSceneQueries();
    well.beforeStep(dt);
    expect(rock.body.linvel().x).toBeCloseTo(-36 * .75 ** 2 * dt);
    expect(fighter.body.linvel().x).toBeGreaterThan(0);
    expect(fighter.body.linvel().y).toBeGreaterThan(0);
    expect(far.body.linvel().x).toBe(0);
    expect(locked.body.linvel().z).toBe(0);
    expect(covered.body.linvel().z).toBe(0);
  });

  it('cannot harvest a stationary source by casting over it, and disappears without a timeout blast', () => {
    const fuel = physics.addDynamicBox(at(0, 0, .85), new V(.75,.85,.75), new THREE.Group(),
      'crystal', ['MovableBody','VolatileOriginium'], 2, 1);
    const unit = boss(at(2));
    const root = physics.scene.getObjectByName('Astra · Operator well');
    expect(root).toBeDefined();
    expect(well.remaining).toBe(3);
    tick(179);
    expect(well.remaining).toBeCloseTo(dt);
    expect(well.lightSource?.age).toBeCloseTo(3 - dt);
    tick();
    expect(well.active).toBe(false);
    expect(well.remaining).toBe(0);
    expect(root!.parent).toBeNull();
    expect(well.lightSource).toBeUndefined();
    expect(well.onOverload).not.toHaveBeenCalled();
    expect(fuel.state.destroyed).toBe(false);
    expect(unit.state.hp).toBe(900);
    well.cast(at(5));
    expect(root!.parent).toBe(physics.scene);
    expect(well.lightSource?.center).toEqual(at(5));
  });

  it('pulls an actual arena crystal across the core and resolves nearby combat through chemistry once', () => {
    const crystal = physics.addDynamicBox(at(3, 0, .87), new V(.75,.85,.75), new THREE.Group(),
      'crystal', ['MovableBody','VolatileOriginium','Flammable'], 2, 1);
    const unit = boss(at(-2)), far = boss(at(-6));
    const frozen = boss(at(0, 3)), covered = boss(at(0, -3));
    physics.addStaticBox(at(0, -2), new V(1, 2, .25), new THREE.Group(), 'wall');
    frozen.state.isFrozen = true;
    for (let step = 0; step < 90 && well.active; step++) tick();
    expect(crystal.state.destroyed).toBe(true);
    expect(well.active).toBe(false);
    expect(well.lightSource?.collapse).toBeGreaterThan(0);
    expect(unit.state.hp).toBe(780);
    expect(unit.state.isStasis).toBe(false);
    expect(frozen.state.hp).toBe(600);
    expect(frozen.state.isFrozen).toBe(false);
    expect(far.state.hp).toBe(900);
    expect(covered.state.hp).toBe(900);
    tick(60);
    expect(well.onOverload).toHaveBeenCalledOnce();
    expect(well.lightSource).toBeUndefined();
    expect(unit.state.hp).toBe(780);
  });

  it('spends a full stasis launch on its release tick and preserves the puzzle rock', () => {
    const rock = item(at(1));
    const impulse = new V(-1,0,0);
    for (let i = 0; i <= 4; i++) physics.applyStimulusToBody(rock, {
      phase: 'kinetic', tier: i === 0 ? 't2' : 't0', thermalDelta: 0, baseDamage: 0, kineticImpulse: 0,
    }, impulse);
    expect(rock.state.isStasis).toBe(true);
    tick(5);
    expect(well.active).toBe(true);
    const {hostile, target} = rivalWell();
    rock.state.stasisTimer = .01;
    hostile.beforeStep(.05, target);
    tick(1, .05);
    expect(hostile.afterStep(.05, target, false)).toBe(false);
    expect(well.onOverload).toHaveBeenCalledOnce();
    expect(physics.isChargedLaunch(rock)).toBe(false);
    expect(rock.state.destroyed).toBe(false);
    expect(rock.body.isDynamic()).toBe(true);
  });

  it('sweeps a fast traversal, consuming fire only once and retaining both cargo bodies', () => {
    const burning = item(at(2), 'Flammable');
    burning.state.isBurning = true;
    burning.state.temperature = 90;
    const second = item(at(-2), 'VolatileOriginium');
    burning.body.setLinvel(new V(-100,0,0), true);
    second.body.setLinvel(new V(100,0,0), true);
    tick(1, .05);
    expect(burning.body.translation().x).toBeLessThan(-1);
    expect(burning.state.isBurning).toBe(false);
    expect(burning.state.destroyed || second.state.destroyed).toBe(false);
    expect(well.onOverload).toHaveBeenCalledOnce();
  });

  it('does not consume the same swept crystal as the hostile well', () => {
    const fuel = item(at(2), 'VolatileOriginium');
    fuel.body.setLinvel(new V(-100,0,0), true);
    const {hostile, target} = rivalWell();
    hostile.beforeStep(.05, target);
    well.beforeStep(.05);
    physics.step(.05);
    expect(hostile.afterStep(.05, target, false)).toBe(true);
    well.afterStep(.05);
    expect(fuel.state.destroyed).toBe(true);
    expect(well.onOverload).not.toHaveBeenCalled();
    expect(well.active).toBe(true);
  });

  it('ignores snapshots belonging to a retired Rapier world', () => {
    item(at(2), 'VolatileOriginium');
    well.beforeStep(dt);
    physics.clearDynamicWorld();
    well.afterStep(dt);
    expect(well.onOverload).not.toHaveBeenCalled();
  });

  it('cancels pending sweeps and removes the field on switch or reset', () => {
    const fuel = item(at(2), 'VolatileOriginium');
    well.beforeStep(dt);
    well.clear();
    fuel.body.setTranslation(at(0),true);
    well.afterStep(dt);
    expect(well.lightSource).toBeUndefined();
    well.cast(at(0));
    tick();
    expect(fuel.state.destroyed).toBe(false);
    expect(well.onOverload).not.toHaveBeenCalled();
  });
});
