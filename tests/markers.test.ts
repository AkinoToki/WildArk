import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { buildRangeMarker } from '../src/visuals/RangeMarkers';

describe('range markers', () => {
  it.each([
    { armored: false, w: .95, h: 1.35 },
    { armored: true, w: 1.25, h: 2.1 },
  ])('fits the dynamic box in one mirrored batch (armored=$armored)', ({ armored, w, h }) => {
    const marker = buildRangeMarker(armored);
    const bounds = new THREE.Box3().setFromObject(marker);
    for (const axis of ['x', 'y', 'z'] as const) {
      const half = (axis === 'y' ? h : w) / 2;
      expect(bounds.min[axis]).toBeCloseTo(-half, 6);
      expect(bounds.max[axis]).toBeCloseTo(half, 6);
    }
    expect(marker.layers.isEnabled(0)).toBe(true);
    expect(marker.layers.isEnabled(3)).toBe(true);
    expect(marker.children).toHaveLength(0);
    expect(marker.geometry.groups).toHaveLength(0);
    expect(marker.geometry.index!.count / 3).toBeLessThan(2200);
    expect(marker.material.vertexColors).toBe(true);
  });

  it('shares the baked paint but releases only the instance tint on reset', () => {
    const scene = new THREE.Scene();
    const a = buildRangeMarker(true), b = buildRangeMarker(true);
    scene.add(a, b);
    expect(a.geometry).toBe(b.geometry);
    a.material.color.setHex(0x38bdf8);
    expect(b.material.color.getHex()).toBe(0xffffff);
    const disposeTint = vi.fn(), disposeGeometry = vi.fn();
    a.material.addEventListener('dispose', disposeTint);
    a.geometry.addEventListener('dispose', disposeGeometry);
    scene.remove(a);
    expect(disposeTint).toHaveBeenCalledOnce();
    expect(disposeGeometry).not.toHaveBeenCalled();
    a.geometry.removeEventListener('dispose', disposeGeometry);
  });
});
