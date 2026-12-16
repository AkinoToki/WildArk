import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { LAKE } from '../src/sandbox/LakePlan';
import { LakeBeacon } from '../src/visuals/LakeBeacon';

describe('Cold Lake beacon', () => {
  it('seats its single housing batch on the hub and matches the solid plinth collider', () => {
    const scene = new THREE.Scene();
    const beacon = new LakeBeacon(scene);
    const base = beacon.group.getObjectByName('Beacon housing')!;
    scene.updateMatrixWorld();
    const bounds = new THREE.Box3().setFromObject(base);
    const {x, y, z} = LAKE.hub;
    expect(bounds.min.x).toBeCloseTo(x-.8, 5);
    expect(bounds.max.x).toBeCloseTo(x+.8, 5);
    expect(bounds.min.z).toBeCloseTo(z-.8, 5);
    expect(bounds.max.z).toBeCloseTo(z+.8, 5);
    expect(bounds.min.y).toBeCloseTo(y, 5);
    expect(bounds.max.y).toBeCloseTo(y+2.4, 5);
    expect(beacon.group.children.length).toBeLessThanOrEqual(5);
  });

  it('tracks independent inputs, waits for activation and restores the mist on replay', () => {
    const beacon = new LakeBeacon(new THREE.Scene());
    const lens = beacon.group.getObjectByName('Beacon lens')!;
    const mist = beacon.group.getObjectByName('Lake mist')!;
    const pillar = beacon.group.getObjectByName('Beacon pillar')!;
    const signals = beacon.group.getObjectByName('Beacon circuits') as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
    const levels = signals.material.uniforms.uLevels.value as THREE.Vector3;
    const restHeight = lens.position.y;
    beacon.update(0, [1, 0, .65], 0);
    expect(levels.toArray()).toEqual([1, 0, .65]);
    expect(lens.position.y).toBe(restHeight);
    beacon.update(0, [1, 1, 1], 0);
    expect(pillar.visible).toBe(false);
    expect(mist.visible).toBe(true);
    beacon.update(0, [1, 1, 1], .25);
    expect(pillar.visible).toBe(true);
    expect(mist.visible).toBe(true);
    beacon.update(0, [1, 1, 1], 1);
    expect(mist.visible).toBe(false);
    expect(lens.position.y).toBeGreaterThan(restHeight + .6);
    beacon.update(0, [0, 0, 0], 0);
    expect(lens.position.y).toBe(restHeight);
    expect(levels.toArray()).toEqual([0, 0, 0]);
    expect(pillar.visible).toBe(false);
    expect(mist.visible).toBe(true);
  });
});
