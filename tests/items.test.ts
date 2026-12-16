import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { buildResonanceCore, buildSpNode, buildVolatileCluster } from '../src/visuals/SurveyItems';

describe('field pickups and volatile geodes', () => {
  it('remains a single cached batch per item, including the emissive parts', () => {
    for (const build of [buildSpNode, buildResonanceCore, buildVolatileCluster]) {
      const a = build(), b = build();
      a.visible = false;
      a.rotateX(.3);
      expect(b.visible).toBe(true);
      expect(b.rotation.x).toBe(0);
      expect(a.geometry).toBe(b.geometry);
      expect(a.children).toHaveLength(0);
      expect(a.geometry.groups).toHaveLength(0);
      expect(a.geometry.index!.count / 3).toBeLessThan(2500);
      const light = a.geometry.attributes.lumen.array;
      expect(light.some(x => x > 1)).toBe(true);
      expect(light.some(x => x === 0)).toBe(true);
    }
  });

  it('fits inside the rolling collider and keeps the heel near ground level', () => {
    const p = buildVolatileCluster().geometry.attributes.position;
    const v = new THREE.Vector3();
    let furthest = 0, bottom = Infinity;
    for (let i=0; i<p.count; i++) {
      v.fromBufferAttribute(p,i);
      furthest = Math.max(furthest,v.length());
      bottom = Math.min(bottom,v.y);
    }
    expect(furthest).toBeLessThanOrEqual(.85001);
    expect(bottom).toBeLessThan(-.83);
  });

  it('isolates status flashes and releases only local paint when a geode leaves the scene', () => {
    const a = buildVolatileCluster(), b = buildVolatileCluster();
    const scene = new THREE.Scene();
    scene.add(a,b);
    a.material.color.setHex(0xff2a00);
    expect(b.material.color.getHex()).toBe(0xffffff);
    let releases = 0;
    a.material.addEventListener('dispose', () => releases++);
    const geometryReleased = () => releases += 100;
    a.geometry.addEventListener('dispose', geometryReleased);
    scene.remove(a);
    a.geometry.removeEventListener('dispose', geometryReleased);
    expect(releases).toBe(1);
  });
});
