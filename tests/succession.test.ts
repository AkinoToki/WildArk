import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { editKit } from '../src/recovery/sim/architecture';
import { advanceRecovery, createRecoveryWorld } from '../src/recovery/sim/engine';
import { toggleGear } from '../src/recovery/sim/gear';
import {
  newHomestead,
  pack,
  place,
  stations,
  tend,
  tickHomestead,
  type HomesteadState,
  type Location,
} from '../src/recovery/sim/homestead';
import {
  nearestSuccession,
  successionPollinates,
  successionSites,
  tickSuccession,
  validateSuccession,
} from '../src/recovery/sim/succession';
import { RecoveryStore, validateSnapshot } from '../src/recovery/storage/store';
import { SuccessionField } from '../src/recovery/world/SuccessionField';

const point = (x: number, z = 28, y = 0): Location => ({ x, y, z, turn: 0 });
const feet = point(61);
const bed = point(63);

function grow(h: HomesteadState, ticks: number, rain = false) {
  for (let i = 0; i < ticks; i++) tickHomestead(h, rain);
}

function planting() {
  const h = newHomestead();
  expect(place(h, 'plot', bed, feet)).toBe('');
  expect(place(h, 'cistern', point(64.75, 26.5), feet)).toBe('');
  expect(place(h, 'maple', point(61.25, 26), feet)).toBe('');
  return h;
}

describe('S5 · local habitat succession', () => {
  it('shares one patch across adjacent structures, with stages at 20, 45 and 75 seconds', () => {
    const h = planting();
    const info = () => nearestSuccession(h, bed)!;
    expect(successionSites(h)).toHaveLength(1);
    expect(info()).toMatchObject({ stage: 0, progress: 0, label: '初生地' });
    expect(h.succession).toBeUndefined(); // surveying a paused layout never seeds a save
    expect(nearestSuccession(h, point(100), 8)).toBeUndefined();
    grow(h, 199);
    expect(info().stage).toBe(0);
    grow(h, 1);
    expect(info().label).toBe('先锋草');
    grow(h, 249);
    expect(info().pollinates).toBe(false);
    grow(h, 1);
    expect(info()).toMatchObject({ stage: 2, pollinates: true, label: '野花带' });
    expect(successionPollinates(h, point(69))).toBe(true);
    expect(successionPollinates(h, point(69.25))).toBe(false);
    expect(successionPollinates(h, point(63, 28, 4))).toBe(false);
    grow(h, 299);
    expect(info().stage).toBe(2);
    grow(h, 1);
    expect(info()).toMatchObject({ stage: 3, label: '归林草甸', progress: 1 });
    expect(validateSuccession(h)).toBe(true);
  });

  it('needs living plants for flowers and diversity for the returning meadow', () => {
    const h = newHomestead();
    place(h, 'cistern', bed, feet);
    grow(h, 900);
    expect(nearestSuccession(h, bed)).toMatchObject({ stage: 1, pollinates: false });
    place(h, 'maple', point(65), feet);
    grow(h, 900);
    expect(nearestSuccession(h, bed)?.stage).toBe(2);
    expect(nearestSuccession(h, bed)?.hint).toContain('两种');
    place(h, 'maple', point(63, 26), feet);
    grow(h, 500);
    expect(nearestSuccession(h, bed)?.stage).toBe(2);
    place(h, 'flowers', point(63, 30), feet);
    grow(h, 150);
    expect(nearestSuccession(h, bed)?.stage).toBe(3);
    expect(pack(h, 4, feet)).toBe(true);
    grow(h, 1);
    expect(nearestSuccession(h, bed)).toMatchObject({ stage: 2, declining: true });
  });

  it('pollinates the next harvest without granting items or extra water', () => {
    const s = createRecoveryWorld();
    const h = (s.homestead = planting());
    const original = structuredClone(h.cargo);
    advanceRecovery(s, 450);
    expect(h.cargo).toEqual(original);
    expect(h.pieces[0].pollinated).toBe(0);
    expect(tend(h, h.pieces[0], feet)).toContain('×2');
    advanceRecovery(s, 240);
    expect(h.pieces[0].pollinated).toBe(240);
    expect(tend(h, h.pieces[0], feet)).toContain('×4');
    expect(h.ledger).toMatchObject({ harvests: 2, pollinated: 1, consumedMl: 2400 });
    expect(validateSnapshot(s)).toEqual({ valid: true });
  });

  it('accelerates only positive growth with equipped botany and lets soil dry gradually', () => {
    const h = newHomestead();
    place(h, 'plot', bed, feet);
    place(h, 'maple', point(65), feet);
    grow(h, 100);
    expect(nearestSuccession(h, bed)?.hint).toContain('集水桶');
    expect(toggleGear(h, 'botany')).toContain('装备');
    grow(h, 300, true);
    expect(h.succession!.sites[0].growth).toBe(900);
    grow(h, 200, true);
    expect(nearestSuccession(h, bed)?.stage).toBe(3);
    grow(h, 120);
    expect(h.succession!.sites[0].growth).toBe(1800);
    grow(h, 1);
    expect(h.succession!.sites[0].growth).toBe(1799);
    expect(nearestSuccession(h, bed)?.declining).toBe(true);
    toggleGear(h, 'botany');
    grow(h, 899);
    expect(successionPollinates(h, bed)).toBe(true);
    grow(h, 1);
    expect(successionPollinates(h, bed)).toBe(false);
    grow(h, 1, true);
    expect(h.succession!.sites[0].growth).toBe(901);
  });

  it('observes manual watering and a restored shore without touching the field ledger', () => {
    const h = newHomestead();
    place(h, 'plot', bed, feet);
    tend(h, h.pieces[0], feet);
    const before = structuredClone(h);
    for (let i = 0; i < 200; i++) tickSuccession(h, false);
    expect(h.succession!.sites[0].growth).toBe(400);
    expect(h.ledger).toEqual(before.ledger);
    expect(h.pieces).toEqual(before.pieces);
    h.stops[0].restored = true;
    const at = point(-5, 6);
    expect(place(h, 'maple', at, stations[0])).toBe('');
    grow(h, 450);
    expect(successionPollinates(h, at)).toBe(true);
  });

  it('leaves roots in place through a move, allows recovery in situ and retires an abandoned patch', () => {
    const h = newHomestead();
    const remote = point(70);
    place(h, 'maple', bed, feet);
    grow(h, 500, true);
    expect(pack(h, 1, feet)).toBe(true);
    expect(place(h, 'maple', remote, feet)).toBe('');
    grow(h, 40);
    expect(nearestSuccession(h, remote)).toMatchObject({ stage: 0, at: remote, pollinates: false });
    expect(nearestSuccession(h, bed)).toMatchObject({ stage: 2, declining: true });
    pack(h, 1, feet);
    place(h, 'maple', bed, feet);
    grow(h, 1, true);
    expect(h.succession?.sites).toEqual([{ at: bed, growth: 922, wetTicks: 120 }]);
    pack(h, 1, feet);
    grow(h, 461, true);
    expect(h.succession).toBeUndefined();
    expect(successionSites(h)).toEqual([]);
  });

  it('accepts old saves, freezes on pause, resumes deterministically and rejects invalid patches', () => {
    const s = createRecoveryWorld();
    const h = (s.homestead = planting());
    expect(validateSnapshot(s)).toEqual({ valid: true });
    advanceRecovery(s, 447);
    const paused = structuredClone(h);
    advanceRecovery(s, 90, { paused: true });
    expect(h).toEqual(paused);
    const store = new RecoveryStore(null);
    const resumed = store.importJson(store.exportJson(s)).snapshot!;
    advanceRecovery(s, 320);
    advanceRecovery(resumed, 320);
    expect(resumed.homestead).toEqual(h);
    const site = h.succession!.sites[0];
    for (const invalid of [
      { ...site, at: { ...bed, x: 62.01 } },
      { ...site, at: { ...bed, z: 90 } },
      { ...site, at: { ...bed, y: Number.NaN } },
      { ...site, growth: 1801 },
      { ...site, growth: 0.5 },
      { ...site, growth: -1 },
      { ...site, wetTicks: 121 },
    ]) {
      h.succession!.sites = [invalid];
      expect(validateSnapshot(s).valid).toBe(false);
    }
    h.succession!.sites = [site, structuredClone(site)];
    expect(validateSnapshot(s).valid).toBe(false);
    h.succession!.sites = [site];
    expect(validateSnapshot(s).valid).toBe(true);
  });
});

it('grounds foliage once, animates visitors in seven batches and clears paths, entrances and retired worlds', async () => {
  const scene = new THREE.Scene();
  const noop = () => {};
  const physics = new PhysicsWorld(scene, {
    onReactionLog: noop,
    onSound: noop,
    onSpRefill: noop,
    onFloatingNumber: noop,
  });
  await physics.init();
  const field = new SuccessionField(physics);
  try {
    physics.addStaticBox(
      new THREE.Vector3(63, -0.1, 28),
      new THREE.Vector3(11, 0.1, 11),
      new THREE.Group(),
      'ground',
    );
    physics.world.updateSceneQueries();
    const rays = vi.spyOn(physics.world, 'castRayAndGetNormal');
    const h = planting();
    grow(h, 250);
    field.update(h, 0.1, feet);
    const root = scene.getObjectByName('succession field')!;
    const batch = (name: string) => root.getObjectByName(name) as THREE.InstancedMesh;
    const matrix = (name: string, i = 0) => {
      const value = new THREE.Matrix4();
      batch(name).getMatrixAt(i, value);
      return value;
    };
    expect(root.children).toHaveLength(7);
    expect(root.children.every((child) => child instanceof THREE.InstancedMesh)).toBe(true);
    expect(batch('pioneer grass').count).toBeGreaterThan(0);
    expect(batch('wildflowers').count).toBe(0);
    const casts = rays.mock.calls.length;
    expect(casts).toBeGreaterThan(0);
    grow(h, 650);
    field.update(h, 0, feet);
    expect(batch('wildflowers').count).toBeGreaterThan(0);
    expect(batch('returning saplings').count).toBe(2);
    expect(batch('meadow finch').count).toBe(1);
    expect(batch('bee wings').count).toBe(2 * batch('wild bees').count);
    const before = matrix('wild bees');
    field.update(h, 0.1, feet);
    expect(matrix('wild bees').equals(before)).toBe(false);
    expect(rays.mock.calls).toHaveLength(casts);
    expect(physics.world.colliders.len()).toBe(1);
    const at = { ...point(63.75, 30.75), turn: 2 };
    expect(editKit(h, { kind: 'base', at }, feet)).toBe('');
    expect(editKit(h, { kind: 'door', at }, feet)).toBe('');
    field.update(h, 0, feet);
    for (let i = 0; i < batch('pioneer grass').count; i++) {
      const pos = new THREE.Vector3().setFromMatrixPosition(matrix('pioneer grass', i));
      expect(Math.abs(pos.x - at.x) > 1.75 || Math.abs(pos.z - at.z) > 1.75).toBe(true);
      expect(Math.abs(pos.x - at.x) > 0.94 || Math.abs(pos.z - at.z) > 2.95).toBe(true);
    }
    expect(editKit(h, { kind: 'door', at, remove: true }, feet)).toBe('');
    expect(editKit(h, { kind: 'base', at, remove: true }, feet)).toBe('');
    expect(place(h, 'path', point(63, 30), feet)).toBe('');
    expect(place(h, 'shelter', { ...point(67, 28.75), turn: 3 }, feet)).toBe('');
    field.update(h, 0, feet);
    const grass = batch('pioneer grass');
    for (let i = 0; i < grass.count; i++) {
      const { x, y, z } = new THREE.Vector3().setFromMatrixPosition(matrix('pioneer grass', i));
      expect(y).toBeCloseTo(0, 4);
      expect(Math.abs(x - 63) > 1 || Math.abs(z - 30) > 1).toBe(true);
      expect(Math.abs(x - 64.92) > 0.96 || Math.abs(z - 28.75) > 0.96).toBe(true);
    }
    field.update(h, 0.1, point(145));
    expect(root.visible).toBe(false);
    physics.clearDynamicWorld();
    field.update(h, 0.1, feet);
    expect(grass.count).toBe(0); // no ground in the new physics world
    field.update(undefined, 0);
    expect(root.parent).toBeNull();
    const release = vi.spyOn(grass.geometry, 'dispose');
    field.dispose();
    field.dispose();
    expect(release).toHaveBeenCalledTimes(1);
  } finally {
    field.dispose();
    physics.world.free();
  }
});
