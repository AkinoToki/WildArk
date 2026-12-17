import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { buildLakeBank, shoreDistanceGrid } from '../src/visuals/LakeBank';

describe('lake shore clearance', () => {
  it('uses plane order, with positive metres over the lake and matching miters at all four corners', () => {
    const plane = new THREE.PlaneGeometry(28, 32, 112, 128).rotateX(-Math.PI/2);
    const p = plane.getAttribute('position');
    const grid = shoreDistanceGrid(28, 32, 112, 128);
    expect(grid.itemSize).toBe(1);
    expect(grid.count).toBe(p.count);
    expect(grid.array.every(Number.isFinite)).toBe(true);
    expect(grid.getX(64*113+56)).toBeGreaterThan(12);
    for (const corner of [0,112,128*113,128*113+112]) {
      expect(grid.getX(corner)).toBeCloseTo(-.18 + .28 - .36*.029/.047, 4);
    }
    // The northern pipe and eastern grate both reach past the half-metre line.
    expect(grid.getX(2*113+60)).toBeLessThan(-.45);
    expect(grid.getX(93*113+110)).toBeLessThan(-.45);
    plane.dispose();
  });

  it('tracks the actual bank mesh at its intersection with still water on all four sides', () => {
    const y = .15;
    const bank = buildLakeBank({minX:0, maxX:28, minZ:0, maxZ:32, surfaceY:y});
    const terrain = (bank.children[0] as THREE.Mesh).geometry;
    const p = terrain.getAttribute('position'), index = terrain.getIndex()!;
    const grid = shoreDistanceGrid(28,32,112,128);
    const count = [0,0,0,0];
    for (let i=0; i<index.count; i+=3) for (let k=0; k<3; k++) {
      const a = index.getX(i+k), b = index.getX(i+(k+1)%3);
      if (p.getY(a) <= y || p.getY(b) >= y) continue;
      const t = (p.getY(a)-y)/(p.getY(a)-p.getY(b));
      const x = THREE.MathUtils.lerp(p.getX(a),p.getX(b),t);
      const z = THREE.MathUtils.lerp(p.getZ(a),p.getZ(b),t);
      const sides = [z,28-x,32-z,x], d = Math.min(...sides);
      // Exclude the dry-land edge of the raised strip and its corner joins.
      if (d <= .06 || sides.filter(s=>s<1.5).length !== 1) continue;
      count[sides.indexOf(d)]++;
      const vertex = Math.floor(4*z)*113+Math.floor(4*x);
      const row = (v: number) => THREE.MathUtils.lerp(grid.getX(v),grid.getX(v+1),4*x%1);
      const clearance = THREE.MathUtils.lerp(row(vertex),row(vertex+113),4*z%1);
      expect(Math.abs(clearance)).toBeLessThan(.085);
    }
    expect(count.every(n=>n>70)).toBe(true);
  });
});
