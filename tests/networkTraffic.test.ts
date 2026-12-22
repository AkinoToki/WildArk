import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as T from 'three';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { editKit } from '../src/recovery/sim/architecture';
import { routePosition } from '../src/recovery/sim/airway';
import * as distribution from '../src/recovery/sim/distribution';
import { convoyLimit, type RoutePlan } from '../src/recovery/sim/distributionTypes';
import { createRecoveryWorld } from '../src/recovery/sim/engine';
import { newHomestead, place, type Supply } from '../src/recovery/sim/homestead';
import type { RecoverySnapshot } from '../src/recovery/sim/types';
import { buildHomesteadModel } from '../src/recovery/world/HomesteadModels';
import { NetworkTraffic } from '../src/recovery/world/NetworkTraffic';
import { warehouseDeck } from '../src/recovery/world/Warehouse';

const feet = { x: 60, y: 0, z: 32 };
const store = { x: 60, y: 0, z: 27, turn: 1 };
const depot = { x: 53.48, y: 0, z: 1.32 };
const plan: RoutePlan = {
  from: 'depot', to: 'store:1', item: 'wood', batch: 1, reserve: 0, target: 3,
  via: [{ x: 70, z: 8 }], repeat: false,
};

it('fits the two-draw container, its lit controls and receiving pad within the warehouse footprint', () => {
  const warehouse = buildHomesteadModel('warehouse', 0);
  const bounds = new T.Box3().setFromObject(warehouse, true);
  const size = bounds.getSize(new T.Vector3());
  expect(bounds.min.y).toBeCloseTo(0);
  expect(size.x).toBeCloseTo(2.1);
  expect(size.z).toBeCloseTo(1.6);
  expect(size.y).toBeCloseTo(1.85);
  const top = new T.Raycaster(new T.Vector3(0, 5, 0), new T.Vector3(0, -1, 0));
  expect(top.intersectObject(warehouse, true)[0].point.y).toBeCloseTo(warehouseDeck);
  const controls = warehouse.getObjectByName('warehouse indicator') as T.Mesh;
  expect(new T.Box3().setFromObject(controls).min.z).toBeGreaterThan(.75);
  expect(warehouse.children).toHaveLength(2);
  const triangles = warehouse.children.reduce((n, mesh) => n + (mesh as T.Mesh).geometry.index!.count / 3, 0);
  expect(triangles).toBeLessThan(5000);
});

describe('user-defined air routes', () => {
  let s: RecoverySnapshot, physics: PhysicsWorld, traffic: NetworkTraffic;
  beforeEach(async () => {
    physics = new PhysicsWorld(new T.Scene(), {
      onReactionLog() {}, onFloatingNumber() {}, onSound() {}, onSpRefill() {},
    });
    await physics.init();
    traffic = new NetworkTraffic(physics);
    s = createRecoveryWorld();
    s.homestead = newHomestead();
  });
  afterEach(() => {
    vi.restoreAllMocks();
    physics.world.free();
  });

  function batch(name: string) {
    return physics.scene.getObjectByName('network_' + name) as T.InstancedMesh;
  }
  function matrix(name: string, index = 0) {
    const m = new T.Matrix4();
    batch(name).getMatrixAt(index, m);
    return m;
  }
  function location(name: string, index = 0) {
    return new T.Vector3().setFromMatrixPosition(matrix(name, index));
  }
  function tick(count = 1) {
    for (let i = 0; i < count; i++) {
      distribution.tickDistribution(s);
      s.header.tick++;
    }
  }
  function launch(items: Supply[]) {
    expect(place(s.homestead!, 'warehouse', store, feet)).toBe('');
    for (const item of items) {
      expect(distribution.moveStock(s, depot, 'depot', item, 1, true).ok).toBe(true);
      expect(distribution.saveRoute(s, { ...plan, item }).ok).toBe(true);
    }
    tick();
  }

  it('follows waypoint turns and leaves a case on the rotated roof until the player takes the stock', () => {
    traffic.update(s, 1 / 60, feet);
    expect(batch('hull')).toBeUndefined();
    launch(['wood']);
    const route = s.homestead!.distribution!.routes[0];
    const flight = route.flight!;
    for (const fraction of [.28, .68]) {
      tick(Math.round(flight.duration * fraction) - flight.elapsed);
      traffic.update(s, .016, feet);
      const p = flight.elapsed / flight.duration;
      const at = routePosition(depot, store, plan.via, p);
      const next = routePosition(depot, store, plan.via, p + .001);
      const travel = new T.Vector3().subVectors(next, at).normalize();
      expect(location('hull').distanceTo(at)).toBeLessThan(.023);
      expect(new T.Vector3(0, 0, 1).transformDirection(matrix('hull')).dot(travel)).toBeGreaterThan(.98);
      expect(location('cases').y).toBeLessThan(at.y - .7);
      const blade = matrix('fans');
      traffic.update(s, 0, feet);
      expect(matrix('fans')).toEqual(blade);
      traffic.update(s, .021, feet);
      expect(matrix('fans')).not.toEqual(blade);
    }
    tick(flight.duration - flight.elapsed);
    traffic.update(s, 0, feet);
    expect(batch('hull').count).toBe(0);
    expect(batch('signals').count).toBe(0);
    expect(batch('cases').count).toBe(1);
    expect(location('cases').distanceTo(new T.Vector3(store.x, warehouseDeck, store.z))).toBeLessThan(.01);
    expect(new T.Vector3(0, 0, 1).transformDirection(matrix('cases')).x).toBeCloseTo(1);
    expect(distribution.moveStock(s, store, 'store:1', 'wood', 1, false).ok).toBe(true);
    traffic.update(s, .016, feet);
    expect(batch('cases').parent!.visible).toBe(false);
  });

  it('only draws the selected manifest trail and removes it at touchdown or cancellation', () => {
    launch(['wood','seed']);
    tick(25);
    const route = s.homestead!.distribution!.routes[1];
    const before = structuredClone(s);
    traffic.update(s, .05, feet, route);
    expect(batch('trace').visible).toBe(true);
    expect(batch('trace').count).toBeGreaterThan(2);
    expect(location('trace').y).toBeCloseTo(location('hull', 1).y + 1.25);
    traffic.update(s, .05, feet);
    expect(batch('trace').visible).toBe(false);
    expect(s).toEqual(before);
    tick(route.flight!.duration - route.flight!.elapsed);
    traffic.update(s, .05, feet, route);
    expect(batch('trace').visible).toBe(false);
  });

  it('pools four simultaneous flights, shares station signals and only resolves ports once per tick', () => {
    launch(['wood', 'metal', 'seed', 'brick']);
    const before = structuredClone(s);
    const ports = vi.spyOn(distribution, 'distributionPorts');
    for (let i = 0; i < 8; i++) traffic.update(s, .01, feet);
    expect(ports).toHaveBeenCalledTimes(1);
    expect(batch('hull').count).toBe(convoyLimit);
    expect(batch('fans').count).toBe(convoyLimit * 2);
    expect(batch('cases').count).toBe(4);
    expect(batch('signals').count).toBe(2);
    expect(batch('hull').parent!.children).toHaveLength(5);
    for (let i = 1; i < convoyLimit; i++) {
      expect(location('hull', i).y - location('hull', i - 1).y).toBeGreaterThan(1);
    }
    expect(physics.world.colliders.len()).toBe(0);
    physics.scene.traverse(node => expect(node).not.toBeInstanceOf(T.Light));
    expect(s).toEqual(before);
    tick();
    traffic.update(s, .05, feet);
    expect(ports).toHaveBeenCalledTimes(2);
    const halfTick = routePosition(depot, store, plan.via, .5 / s.homestead!.distribution!.routes[0].flight!.duration);
    expect(location('hull').distanceTo(halfTick)).toBeLessThan(.023);
  });

  it('uses the raised camp dock after switching saves with the same tick and route number', () => {
    launch(['wood']);
    traffic.update(s, 0, feet);
    const hull = batch('hull');
    s = createRecoveryWorld();
    const h = s.homestead = newHomestead();
    const camp = { x: 14, y: 0, z: 28, turn: 0 }, builder = { ...feet, x: 14 };
    for (const [kind, turn, level] of [
      ['base', 0, 0], ['door', 0, 0], ['wall', 2, 0], ['terrace', 0, 0],
      ['stairs', 2, 0], ['door', 2, 1], ['wall', 0, 1], ['roof', 1, 1],
    ] as const) {
      expect(editKit(h, { kind, at: { ...camp, turn }, level }, builder)).toBe('');
    }
    expect(distribution.moveStock(s, camp, 'camp:101', 'seed', 1, true).ok).toBe(true);
    expect(distribution.saveRoute(s, { ...plan, item: 'seed', from: 'camp:101', to: 'depot' }).ok).toBe(true);
    tick();
    traffic.update(s, 0, builder);
    const dock = distribution.distributionPorts(s).find(p => p.id === 'camp:101')!;
    expect(hull).toBe(batch('hull'));
    expect(location('hull').distanceTo(routePosition(dock.at, depot, plan.via, 0))).toBeLessThan(.023);
    expect(location('signals').y).toBeGreaterThan(6);
    s.homestead = undefined;
    traffic.update(s, 0, feet);
    expect(hull.parent!.visible).toBe(false);
  });
});
