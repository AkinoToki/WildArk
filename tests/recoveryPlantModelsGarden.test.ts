import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { GARDEN_POINTS, GardenYard, type GardenView } from '../src/recovery/world/GardenYard';

const summer: GardenView = {
  unlocked: true, tree: 1, crop: .72, water: .9,
  hive: true, pollinating: true, tapped: true, meals: 1,
};

async function nursery() {
  const scene = new THREE.Scene();
  const noop = () => {};
  const physics = new PhysicsWorld(scene, {
    onReactionLog: noop, onFloatingNumber: noop, onSound: noop, onSpRefill: noop,
  });
  await physics.init();
  const garden = new GardenYard(physics);
  garden.mount();
  const root = scene.getObjectByName('recovery_s3_garden_yard')!;
  function visible(name: string) {
    const found = root.getObjectByName(name)!;
    let shown = found.visible;
    found.traverseAncestors(parent => { shown &&= parent.visible; });
    return shown;
  }
  return { physics, garden, root, visible };
}

describe('S3 nursery scenery', () => {
  it('ties irrigation, pollination, harvest and the kitchen to the supplied state', async () => {
    const { physics, garden, root, visible } = await nursery();
    try {
      const soil = root.getObjectByName('nursery soil') as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
      const bees = root.getObjectByName('garden bees') as THREE.InstancedMesh;
      const wings = root.getObjectByName('garden bee wings') as THREE.InstancedMesh;
      const dry = soil.material.color.clone();
      const rewards = ['garden running water', 'garden marigold blossoms', 'garden honeycomb hive',
        'garden bees', 'garden falling sap', 'garden glowing coals', 'garden plated field rations'];
      for (const part of rewards) expect(visible(part)).toBe(false);
      garden.update(summer, .1);
      for (const part of rewards) expect(visible(part)).toBe(true);
      expect(soil.material.color.r).toBeLessThan(dry.r);
      expect(bees.count).toBe(8);
      expect(wings.count).toBe(8);
      const flight = new THREE.Matrix4(), later = new THREE.Matrix4();
      bees.getMatrixAt(0, flight);
      garden.update(summer, .1);
      bees.getMatrixAt(0, later);
      expect(later.equals(flight)).toBe(false);
      expect(new THREE.Vector3().setFromMatrixPosition(later).distanceTo(
        new THREE.Vector3(GARDEN_POINTS.hive.x, .8, GARDEN_POINTS.hive.z)
      )).toBeLessThan(.5);
      garden.update({ ...summer, hive: false }, .1);
      expect(bees.count).toBe(4);
      expect(wings.count).toBe(4);
      garden.update({ ...summer, water: 0, crop: .2, tree: -1, pollinating: false, meals: 0 }, .1);
      expect(visible('garden green stalks')).toBe(true);
      expect(visible('garden grain')).toBe(true);
      expect(visible('garden marigold blossoms')).toBe(false);
      expect(visible('garden bees')).toBe(false);
      expect(visible('garden plated field rations')).toBe(false);
      expect(visible('garden maple stump')).toBe(true);
      expect(visible('garden branching maple')).toBe(false);
      expect(visible('garden falling sap')).toBe(false);
      expect(soil.material.color.equals(dry)).toBe(true);
      garden.update({ ...summer, tree: .3 }, 0);
      expect(visible('garden maple stump')).toBe(false);
      expect(visible('garden branching maple')).toBe(true);
      expect(visible('garden falling sap')).toBe(false);
    } finally {
      physics.world.free();
    }
  });

  it('keeps one nursery and four solid fixtures when remounted', async () => {
    const { physics, garden, root, visible } = await nursery();
    try {
      const fixtures = physics.bodies.slice();
      expect(fixtures).toHaveLength(4);
      const children = root.children.length;
      garden.update(summer, 0);
      garden.mount();
      expect(physics.bodies).toHaveLength(4);
      expect(physics.bodies.some(body => fixtures.includes(body))).toBe(false);
      expect(root.children).toHaveLength(children);
      expect(physics.scene.children.filter(obj => obj.name === root.name)).toEqual([root]);
      expect(visible('garden bees')).toBe(false);
      expect(visible('garden running water')).toBe(false);
      physics.clearDynamicWorld();
      garden.mount();
      expect(physics.bodies).toHaveLength(4);
      expect(root.children).toHaveLength(children);
    } finally {
      physics.world.free();
    }
  });
});
