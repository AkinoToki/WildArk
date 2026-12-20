import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import * as T from 'three';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { newHomestead, place, type HomesteadState } from '../src/recovery/sim/homestead';
import {
  collectFreight, dispatchFreight, freightPosition, freightTrips, stopFreight, tickFreight,
} from '../src/recovery/sim/freight';
import { FreightFlight } from '../src/recovery/world/FreightFlight';

const depot = { x: 53.48, y: 0, z: 1.32 };
let physics: PhysicsWorld, h: HomesteadState, flight: FreightFlight;
beforeEach(async () => {
  physics = new PhysicsWorld(new T.Scene(), {
    onFloatingNumber() {}, onReactionLog() {}, onSound() {}, onSpRefill() {},
  });
  await physics.init();
  flight = new FreightFlight(physics);
  h = newHomestead();
});
afterEach(() => physics.world.free());

function batch(name: string) {
  return physics.scene.getObjectByName('freight_' + name) as T.InstancedMesh;
}
function matrix(name: string, index = 0) {
  const m = new T.Matrix4();
  batch(name).getMatrixAt(index, m);
  return m;
}
function position(name: string, index = 0) {
  return new T.Vector3().setFromMatrixPosition(matrix(name, index));
}
function advance(ticks: number) {
  for (let i = 0; i < ticks; i++) tickFreight(h);
}

describe('freight aircraft and pickup loads', () => {
  it('follows both legs with a moving suspended load, freezes exactly and adds no lights or bodies', () => {
    flight.update(h, 1 / 60);
    expect(batch('body')).toBeUndefined();
    expect(dispatchFreight(h, depot, 'depot', 'timber').ok).toBe(true);
    const duration = freightTrips(h)[0].duration;
    for (const fraction of [.25, .75]) {
      advance(Math.round(duration * fraction) - freightTrips(h)[0].elapsed);
      const trip = freightTrips(h)[0];
      const save = structuredClone(h);
      flight.update(h, 1 / 60, depot);
      expect(position('body').distanceTo(trip.position)).toBeLessThan(.04);
      const next = freightPosition(trip.origin, trip.destination, trip.progress + .001);
      const travel = new T.Vector3().subVectors(next, trip.position).normalize();
      const front = new T.Vector3(0, 0, 1).transformDirection(matrix('body'));
      expect(front.dot(travel)).toBeGreaterThan(.98);
      expect(batch('blades').count).toBe(4);
      const blade = matrix('blades'), load = position('cases');
      expect(load.distanceTo(position('cables'))).toBeCloseTo(1.26, 4);
      expect(load.y).toBeLessThan(trip.position.y - 1.4);
      flight.update(h, 0, depot);
      expect(matrix('blades')).toEqual(blade);
      expect(position('cases')).toEqual(load);
      flight.update(h, .06, depot);
      expect(matrix('blades')).not.toEqual(blade);
      expect(position('cases')).not.toEqual(load);
      expect(h).toEqual(save);
    }
    expect(physics.world.colliders.len()).toBe(0);
    physics.scene.traverse(node => expect(node).not.toBeInstanceOf(T.Light));
  });

  it('fills the time between simulation ticks without flying ahead of the map', () => {
    expect(dispatchFreight(h, depot, 'depot', 'brick').ok).toBe(true);
    advance(Math.round(freightTrips(h)[0].duration * .25));
    flight.update(h, 0);
    const start = position('body');
    tickFreight(h);
    const trip = freightTrips(h)[0];
    const halfway = freightPosition(trip.origin, trip.destination, (trip.elapsed - .5) / trip.duration);
    flight.update(h, .05);
    const mid = position('body');
    expect(mid.distanceTo(start)).toBeGreaterThan(.1);
    expect(mid.distanceTo(halfway)).toBeLessThan(.04);
    flight.update(h, 0);
    expect(position('body')).toEqual(mid);
    flight.update(h, .05);
    flight.update(h, .05);
    expect(position('body').distanceTo(trip.position)).toBeLessThan(.04);
  });

  it('pools overlapping flights and retains one pickup stack until every load is collected', () => {
    const first = dispatchFreight(h, depot, 'depot', 'timber', true);
    const second = dispatchFreight(h, depot, 'depot', 'timber');
    expect(first.ok && second.ok).toBe(true);
    flight.update(h, 0);
    const root = batch('body').parent!;
    expect(root.children).toHaveLength(6);
    expect(position('body').distanceTo(position('body', 1))).toBeGreaterThan(2);
    expect(batch('cases').count).toBe(2);
    expect(batch('blades').count).toBe(8);
    const duration = freightTrips(h)[0].duration;
    advance(duration);
    flight.update(h, 0);
    expect(batch('body').count).toBe(1);
    expect(batch('cases').count).toBe(3);
    expect(batch('marks').count).toBe(2);
    expect(position('cases', 1).distanceTo(depot)).toBeLessThan(.4);
    expect(position('cases', 2).y).toBeCloseTo(position('cases', 1).y + .464);
    expect(stopFreight(h, first.id!).ok).toBe(true);
    advance(duration);
    flight.update(h, 0);
    expect(batch('body').visible).toBe(false);
    expect(batch('cases').count).toBe(3);
    expect(batch('marks').count).toBe(1);
    expect(collectFreight(h, depot, first.id!).ok).toBe(true);
    flight.update(h, 0);
    expect(batch('cases').count).toBe(1);
    expect(collectFreight(h, depot, second.id!).ok).toBe(true);
    flight.update(h, 0);
    expect(root.visible).toBe(false);
  });

  it('reuses the same scene when importing a camp delivery and clears it on exit', () => {
    expect(dispatchFreight(h, depot, 'depot', 'timber').ok).toBe(true);
    flight.update(h, .016);
    const body = batch('body');
    const camp = { x: 60, y: 0, z: 27, turn: 1 };
    h = newHomestead();
    expect(place(h, 'shelter', camp, { ...camp, z: 32 })).toBe('');
    expect(dispatchFreight(h, camp, 'camp:1', 'timber').ok).toBe(true);
    flight.update(h, 0);
    expect(position('body').distanceTo(freightTrips(h)[0].position)).toBeLessThan(.04);
    advance(freightTrips(h)[0].duration);
    flight.update(h, .016);
    const load = position('cases');
    expect(load.x).toBeGreaterThan(camp.x);
    expect(load.z).toBeLessThan(camp.z - .65);
    expect(load.distanceTo(camp)).toBeLessThan(1.5);
    expect(body).toBe(batch('body'));
    flight.update(undefined, 0);
    expect(body.parent!.visible).toBe(false);
  });
});
