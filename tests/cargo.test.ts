import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { buildFloatingCargo, getHeavyCargoCase } from '../src/visuals/CargoCase';

describe('heavy cargo visual', () => {
  it('batches the boards and clasp into the floating box and keeps the three paints independent', () => {
    const boxes = [0,1,2].map(buildFloatingCargo);
    for (const box of boxes) {
      const mesh = box.children[0] as THREE.Mesh;
      expect(box.children).toHaveLength(1);
      expect(mesh.geometry.index!.count / 3).toBeLessThan(4000);
      expect(new THREE.Box3().setFromObject(box).getSize(new THREE.Vector3()).toArray()).toEqual([1.5,1.5,1.5]);
    }
    expect(new Set(boxes.map(box => (box.children[0] as THREE.Mesh).material)).size).toBe(3);
  });

  it('fits the collider as a single batch and reuses the case with its neutral pose and tint', () => {
    const arena = {};
    const cases = [0, 1, 2].map(index => getHeavyCargoCase(arena, index));
    for (const cargo of cases) {
      const bounds = new THREE.Box3().setFromObject(cargo);
      for (const axis of ['x', 'y', 'z'] as const) {
        expect(bounds.min[axis]).toBeCloseTo(-.8, 6);
        expect(bounds.max[axis]).toBeCloseTo(.8, 6);
      }
      expect(cargo.geometry.index!.count / 3).toBeLessThan(4000);
      expect(cargo.geometry.groups).toHaveLength(0);
    }

    cases[0].rotateX(1.9);
    cases[0].material.color.setHex(0x38bdf8);
    expect(cases[1].material.color.getHex()).toBe(0xffffff);
    const reset = getHeavyCargoCase(arena, 0);
    expect(reset).toBe(cases[0]);
    expect(reset.quaternion.toArray()).toEqual([0, 0, 0, 1]);
    expect(reset.material.color.getHex()).toBe(0xffffff);
  });
});
