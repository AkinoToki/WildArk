import { Group, Scene, Vector3 } from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PHASE_CONFIGS } from '../src/arts/EnergyCircuit';
import { AstraSupplies } from '../src/combat/AstraSupplies';
import { canOverload, crossesCore, pullDelta } from '../src/combat/Singularity';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';

const V = Vector3;
const center = new V(-20, 1.55, 24);
const landing = new V(-20, 0, 30);
const dt = 1 / 60;
let world: PhysicsWorld;
let supplies: AstraSupplies;
const active = () => world.bodies.filter(b => b.isDynamic && !b.state.destroyed);
const crystals = () => active().filter(b => b.state.traits.has('VolatileOriginium'));

beforeEach(async () => {
  world = new PhysicsWorld(new Scene(), {
    onFloatingNumber: vi.fn(), onReactionLog: vi.fn(), onSound: vi.fn(), onSpRefill: vi.fn(),
  });
  await world.init();
  world.addStaticBox(new V(0, -.5, 0), new V(50, .5, 50), new Group(), 'ground');
  world.addStaticBox(new V(-26, 1.1, 26), new V(1.1, 1.1, 1.1), new Group(), 'turret');
  world.world.updateSceneQueries();
  supplies = new AstraSupplies(world);
});

afterEach(() => world.world.free());

function pull(centre: Vector3, radius: number, strength: number, step = dt) {
  for (const body of active()) {
    const impulse = new V();
    pullDelta(centre, body.body.translation(), radius, strength, step, impulse);
    body.body.applyImpulse(impulse.multiplyScalar(body.body.mass()), true);
  }
  world.step(step);
}

describe('Z-05 physical supplies', () => {
  it.each([20, 60])('deploys once and resists opening and central wells at %i Hz', fps => {
    expect(active()).toHaveLength(0);
    supplies.update(dt, landing);
    supplies.update(dt, landing);
    expect(active()).toHaveLength(7);
    expect(crystals()).toHaveLength(3);
    const start = active().map(body => body.mesh.position.clone());
    for (const position of start) expect(Math.abs(position.x - landing.x)).toBeGreaterThan(3);
    for (let i = 0; i < 2.5 * fps; i++) pull(new V(-20, .58, 30), 9, 32, 1 / fps);
    for (let i = 0; i < 7 * fps; i++) pull(center, 14, 44, 1 / fps);
    active().forEach((body, index) => {
      expect(body.mesh.position.distanceTo(start[index])).toBeLessThan(.16);
    });
  });

  it.each([0, 1, 2])('can drive geode %i through the major horizon with a real kinetic melee hit', index => {
    supplies.update(dt, landing);
    for (let i = 0; i < 30; i++) world.step(dt);
    const crystal = crystals()[index];
    const aim = center.clone().sub(crystal.mesh.position);
    aim.y = 0;
    world.applyStimulusToBody(crystal, {phase: 'kinetic', tier: 't0', ...PHASE_CONFIGS.kinetic.t0}, aim.normalize());
    let entered = false;
    for (let i = 0; i < 120 && !entered; i++) {
      const before = crystal.mesh.position.clone();
      pull(center, 14, 44);
      entered = crossesCore(center, 1.55, before, crystal.mesh.position);
    }
    expect(entered).toBe(true);
    expect(canOverload(crystal.state, false)).toBe(true);
  });

  it('waits 18 seconds and a clear site to replenish, then reuses meshes on reset', () => {
    supplies.update(dt, landing);
    const spent = crystals()[0];
    const site = spent.mesh.position.clone();
    world.destroyBody(spent);
    supplies.update(17.99, landing);
    expect(crystals()).toHaveLength(2);
    supplies.update(.01, site);
    expect(crystals()).toHaveLength(2);
    supplies.update(0, landing);
    expect(crystals()).toHaveLength(3);
    expect(crystals().find(b => b.mesh === spent.mesh)?.state.volatileArmed).toBe(false);
    expect(world.bodies).not.toContain(spent);
    const previous = active().map(b => b.mesh);
    world.clearDynamicWorld();
    supplies.reset();
    supplies.update(dt, landing);
    expect(active()).toHaveLength(7);
    expect(active().every(b => previous.includes(b.mesh))).toBe(true);
  });
});
