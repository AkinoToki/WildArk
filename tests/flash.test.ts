import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { PHASE_ORDER } from '../src/arts/EnergyCircuit';
import { CastFlash } from '../src/visuals/CastFlash';

describe('cast afterimages', () => {
  it('covers the original endpoints immediately, accepts vertical rays and ignores zero length', () => {
    const scene = new THREE.Scene(), flash = new CastFlash(scene);
    const mesh = scene.children[0] as THREE.InstancedMesh;
    const a = new THREE.Vector3(1, 3, -2), b = new THREE.Vector3(1, 19, -2);
    flash.emit(a, a, 'bio', false);
    expect(mesh.visible).toBe(false);
    flash.emit(a, b, 'cryo', false);
    const m = new THREE.Matrix4();
    mesh.getMatrixAt(0, m);
    expect(new THREE.Vector3(0, 0, -1).applyMatrix4(m).distanceTo(a)).toBeLessThan(.0001);
    expect(new THREE.Vector3(0, 0, 1).applyMatrix4(m).distanceTo(b)).toBeLessThan(.0001);
    b.set(0, 0, 0);
    flash.update(.05);
    mesh.getMatrixAt(0, m);
    expect(new THREE.Vector3(0, 0, 1).applyMatrix4(m).y).toBeCloseTo(19);
    flash.update(.12);
    expect(mesh.visible).toBe(false);
  });

  it('batches overlapping phases, bounds the instance count and clears on reset or timeout', () => {
    const scene = new THREE.Scene(), flash = new CastFlash(scene);
    const mesh = scene.children[0] as THREE.InstancedMesh;
    const a = new THREE.Vector3(), b = new THREE.Vector3(0, 0, -56);
    for (const phase of [...PHASE_ORDER, ...PHASE_ORDER]) flash.emit(a, b, phase, true);
    expect(scene.children).toHaveLength(1);
    expect(mesh.count).toBeLessThanOrEqual(mesh.instanceMatrix.count);
    expect(mesh.instanceMatrix.array.every(Number.isFinite)).toBe(true);
    flash.update(.18);
    expect(mesh.visible).toBe(true);
    flash.update(.1);
    expect(mesh.count).toBe(0);
    flash.emit(a, b, 'cryo', true);
    flash.reset();
    flash.update(.01);
    expect(mesh.visible).toBe(false);
    expect(mesh.count).toBe(0);
  });
});
