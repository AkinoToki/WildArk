import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { buildBrittleWall, buildRangeStone } from '../src/visuals/RangeStone';

describe('range slate', () => {
  it('fits the wall box and keeps the glowing seam inside the faces', () => {
    const wall = buildBrittleWall();
    const bounds = new THREE.Box3().setFromObject(wall);
    for (const [axis, half] of [['x', 3.5], ['y', 1.9], ['z', .6]] as const) {
      expect(bounds.min[axis]).toBeCloseTo(-half, 6);
      expect(bounds.max[axis]).toBeCloseTo(half, 6);
    }
    const { glow, position } = wall.geometry.attributes;
    const faces = new Set<number>();
    for (let i = 0; i < glow.count; i++) {
      if (glow.getX(i) === 0) continue;
      const z = position.getZ(i);
      faces.add(Math.sign(z));
      expect(Math.abs(z)).toBeGreaterThan(.412);
      expect(Math.abs(z)).toBeLessThan(.54);
    }
    expect(faces.size).toBe(2);
  });

  it.each([1.05, .95])('follows the rolling surface of a %sm sphere', radius => {
    const stone = buildRangeStone(radius);
    const p = stone.geometry.getAttribute('position');
    const point = new THREE.Vector3();
    let min = Infinity, max = 0;
    for (let i = 0; i < p.count; i++) {
      const r = point.fromBufferAttribute(p, i).length();
      min = Math.min(min, r);
      max = Math.max(max, r);
    }
    expect(max).toBeCloseTo(radius, 6);
    expect(min).toBeGreaterThan(.965 * radius);
    expect(new THREE.Box3().setFromObject(stone).min.y).toBeCloseTo(-radius, 6);
  });

  it('shares geometry across resets and isolates status tints in one batch per body', () => {
    for (const build of [buildBrittleWall, () => buildRangeStone(1.05)]) {
      const a = build(), b = build();
      expect(a.children).toHaveLength(0);
      expect(a.geometry.groups).toHaveLength(0);
      expect(a.geometry).toBe(b.geometry);
      expect(a.material.vertexColors).toBe(true);
      a.material.color.setHex(0x38bdf8);
      expect(b.material.color.getHex()).toBe(0xffffff);
    }
  });
});
