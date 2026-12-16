import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { ImpactArt } from '../src/visuals/ImpactArt';
import type { ImpactEvent } from '../src/core/ImpactEvent';

function fixture() {
  const scene = new THREE.Scene();
  const art = new ImpactArt(scene);
  const strokes = scene.getObjectByName('Impact / strokes') as THREE.Mesh;
  const haze = scene.getObjectByName('Impact / haze') as THREE.Mesh;
  const blast: ImpactEvent = { kind: 'explosion', phase: 'thermal', position: new THREE.Vector3(), radius: 5.5, strength: 1 };
  return { art, strokes, haze, blast, scene };
}

function radialExtent(mesh: THREE.Mesh) {
  const pos = mesh.geometry.getAttribute('position');
  let reach = 0;
  for (let i = 0; i < mesh.geometry.drawRange.count; i++) {
    reach = Math.max(reach, Math.hypot(pos.getX(i), pos.getZ(i)));
  }
  return reach;
}

describe('world impact art', () => {
  it('pushes the rim out from the original contact and lets smoke outlive the bright strokes', () => {
    const { art, strokes, haze, blast } = fixture();
    art.emit(blast);
    blast.position.x = 100;
    art.update(.04, .04);
    expect(radialExtent(strokes)).toBeLessThan(2);
    art.update(.33, .33);
    expect(radialExtent(strokes)).toBeGreaterThan(4);
    art.update(.53, .53);
    expect(strokes.visible).toBe(false);
    expect(haze.visible).toBe(true);
    art.update(1.5, 1.5);
    expect(haze.visible).toBe(false);
  });

  it('expires the first glint on real time while holding the world-space contact', () => {
    const { art, strokes, blast } = fixture();
    art.emit({ ...blast, kind: 'reflect', phase: 'kinetic', direction: new THREE.Vector3(0, -1, 0) });
    art.update(.02, .02);
    const peak = strokes.geometry.drawRange.count;
    art.update(0, .12);
    expect(strokes.geometry.drawRange.count).toBeLessThan(peak);
    expect(strokes.visible).toBe(true);
    art.update(.5, .5);
    expect(strokes.visible).toBe(false);
  });

  it('keeps the release trail ahead of contact along the stored impulse, including downward shots', () => {
    const { art, strokes, blast } = fixture();
    const axis = new THREE.Vector3(), point = new THREE.Vector3();
    for (const direction of [new THREE.Vector3(3, 1, -4), new THREE.Vector3(0, -2, 0)]) {
      art.reset();
      axis.copy(direction).normalize();
      art.emit({ ...blast, kind: 'release', phase: 'kinetic', direction });
      direction.setScalar(0);
      art.update(.17, .17);
      const pos = strokes.geometry.getAttribute('position');
      let trailing = Infinity, leading = -Infinity;
      for (let i = 0; i < strokes.geometry.drawRange.count; i++) {
        const projection = point.fromBufferAttribute(pos, i).dot(axis);
        trailing = Math.min(trailing, projection);
        leading = Math.max(leading, projection);
      }
      expect(trailing).toBeGreaterThan(0);
      expect(leading).toBeGreaterThan(trailing);
    }
  });

  it('bounds chain reactions, lowers geometry on reduced quality and reuses both draws after reset', () => {
    const { art, strokes, haze, blast, scene } = fixture();
    art.emit(blast);
    art.update(.2, .2);
    const full = strokes.geometry.drawRange.count;
    art.setQuality(false);
    art.update(0, 0);
    expect(strokes.geometry.drawRange.count).toBeLessThan(full);
    art.setQuality(true);
    for (let i = 0; i < 50; i++) art.emit(blast);
    art.update(.24, .24);
    expect(scene.children).toHaveLength(2);
    for (const { geometry } of [strokes, haze]) {
      expect(geometry.drawRange.count).toBeLessThanOrEqual(geometry.getAttribute('position').count);
      expect(geometry.getAttribute('position').array.every(Number.isFinite)).toBe(true);
    }
    art.reset();
    art.update(.01, .01);
    expect(strokes.visible || haze.visible).toBe(false);
  });
});
