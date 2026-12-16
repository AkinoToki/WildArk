import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { createArcPulse, releaseArcPulse, updateArcPulse } from '../src/visuals/ArcPulse';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';

describe('arc pulse visuals', () => {
  it('switches on the actual reflection frame and clears the returned pulse on reset', async () => {
    const scene = new THREE.Scene();
    const physics = new PhysicsWorld(scene, {
      onFloatingNumber: vi.fn(), onReactionLog: vi.fn(), onSound: vi.fn(), onSpRefill: vi.fn(),
    });
    await physics.init();
    try {
      const origin = new THREE.Vector3(0, 1, 0);
      const direction = new THREE.Vector3(1, 0, 0);
      physics.spawnEnemyProjectile(origin, direction);
      const arc = physics.enemyProjectiles[0];
      const original = arc.mesh.geometry;
      physics.spawnSurfacePatch('repulsion_pad', origin, direction.clone().negate());
      physics.step(1/60);
      expect(arc.reflected).toBe(true);
      expect(arc.velocity.x).toBeLessThan(0);
      expect(arc.mesh.geometry).not.toBe(original);
      physics.clearDynamicWorld();
      expect(arc.mesh.parent).toBeNull();
      physics.spawnEnemyProjectile(origin, direction);
      const next = physics.enemyProjectiles[0];
      expect(next.mesh.geometry).toBe(original);
      next.life = 0;
      physics.step(1/60);
      expect(physics.enemyProjectiles).toHaveLength(0);
      expect(next.mesh.parent).toBeNull();
    } finally {
      physics.world.free();
    }
  });

  it('keeps the original radius while the fading ribbons follow each new direction', () => {
    const pulse = createArcPulse();
    const tail = pulse.children[0] as THREE.Mesh;
    expect(pulse.children).toHaveLength(1);
    const points = pulse.geometry.getAttribute('position');
    const point = new THREE.Vector3();
    let max = 0;
    for (let i = 0; i < points.count; i++) max = Math.max(max, point.fromBufferAttribute(points, i).length());
    expect(max).toBeCloseTo(.42, 5);
    pulse.position.set(2, 4, 8);
    for (const dir of [new THREE.Vector3(-2, .5, 1), new THREE.Vector3(0, 0, -1)]) {
      const original = dir.clone();
      updateArcPulse(pulse, dir, dir.z < 0, 1 / 60);
      expect(dir.equals(original)).toBe(true);
      expect(pulse.position.toArray()).toEqual([2, 4, 8]);
      const vertices = tail.geometry.getAttribute('position');
      const colours = tail.geometry.getAttribute('color');
      const rotation = tail.getWorldQuaternion(new THREE.Quaternion());
      for (let i = 0; i < vertices.count; i++) {
        point.fromBufferAttribute(vertices, i);
        if (point.z < -1.8) expect(colours.getW(i)).toBe(0);
        expect(point.applyQuaternion(rotation).dot(dir)).toBeLessThan(0);
      }
    }
    releaseArcPulse(pulse);
  });

  it('shares batches, changes only the reflected pulse and resets it on reuse', () => {
    const a = createArcPulse(), b = createArcPulse();
    const tail = (p: THREE.Mesh) => p.children[0] as THREE.Mesh;
    const scene = new THREE.Scene();
    scene.add(a, b);
    expect(a.geometry).toBe(b.geometry);
    expect(tail(a).geometry).toBe(tail(b).geometry);
    updateArcPulse(a, new THREE.Vector3(1, 0, 0), true, .1);
    expect(a.geometry).not.toBe(b.geometry);
    expect(tail(a).geometry).not.toBe(tail(b).geometry);
    releaseArcPulse(a);
    expect(scene.children).toHaveLength(1);
    const reused = createArcPulse();
    expect(reused).toBe(a);
    expect(reused.geometry).toBe(b.geometry);
    expect(tail(reused).geometry).toBe(tail(b).geometry);
    expect(tail(reused).rotation.z).toBe(0);
    expect(reused.quaternion.toArray()).toEqual([0, 0, 0, 1]);
    releaseArcPulse(b);
    releaseArcPulse(reused);
  });
});
