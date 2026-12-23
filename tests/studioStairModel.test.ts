import * as T from 'three';
import { describe, expect, it } from 'vitest';
import { preset } from '../src/recovery/sim/studio';
import { studioStairs } from '../src/recovery/sim/studioStairs';
import { buildStairModel } from '../src/recovery/world/StudioStairModel';

function heightAt(root: T.Group, x: number, z: number) {
  const ray = new T.Raycaster(new T.Vector3(x, 5, z), new T.Vector3(0, -1, 0));
  return ray.intersectObject(root, true)[0]?.point.y;
}

describe('Painted workshop stairs', () => {
  it.each([[4, 4], [4, 8], [10, 4], [6, 5], [10, 8]])(
    'tracks both physical slopes and the level turn in a %i × %i home', (width, depth) => {
      const d = { ...preset(), width, depth, floors: 2 as const };
      const s = studioStairs(d);
      const lower = buildStairModel(d, 0), upper = buildStairModel(d, 1);
      expect(heightAt(lower, s.cx, s.cz)).toBeCloseTo(s.mid, 4);
      for (let i = 0; i < 16; i++) {
        const t = (i + .37) / 16;
        const x = s.innerX + (s.endX - s.innerX) * t;
        const z = s.startZ + (s.innerZ - s.startZ) * t;
        const first = heightAt(lower, s.cx, z);
        const second = heightAt(lower, x, s.cz);
        expect(Math.abs(first - s.mid * t)).toBeLessThan(.1);
        expect(Math.abs(second - (s.mid + (s.rise - s.mid) * t))).toBeLessThan(.1);
        if (second > s.rise - .9)
          expect(heightAt(upper, x, s.cz)).toBeCloseTo(second - s.rise, 4);
      }
      // Rails protect all three exposed edges, leaving the upper landing clear.
      expect(heightAt(upper, s.innerX, (s.startZ + s.innerZ) / 2)).toBeGreaterThan(.8);
      expect(heightAt(upper, (s.innerX + s.endX) / 2, s.innerZ)).toBeGreaterThan(.8);
      expect(heightAt(upper, s.cx, s.startZ)).toBeGreaterThan(.8);
      for (const shift of [-.39, 0, .39]) {
        const ray = new T.Raycaster(new T.Vector3(s.endX - .46, .52, s.cz + shift),
          new T.Vector3(1, 0, 0), 0, .95);
        expect(ray.intersectObject(upper, true)).toHaveLength(0);
      }
      expect(new T.Box3().setFromObject(upper, true).min.y).toBeGreaterThan(-1.41);
    }
  );

  it('batches the rails and treads, switching colours and lamps without new lights or textures', () => {
    const d = { ...preset(), floors: 2 as const, width: 10, depth: 8 };
    for (const level of [0, 1]) {
      const root = buildStairModel(d, level);
      const rust = buildStairModel({ ...d, palette: 1, lamps: false }, level);
      const mesh = (group: T.Group) => group.getObjectByName('stair-frame') as T.Mesh<T.BufferGeometry>;
      expect(root.children.length).toBeLessThanOrEqual(3);
      expect(rust.getObjectByName('stair-marker')).toBeUndefined();
      expect(root.getObjectByName('stair-marker')).toBeDefined();
      expect(mesh(root).geometry.attributes.color.array).not.toEqual(mesh(rust).geometry.attributes.color.array);
      let triangles = 0;
      for (const part of root.children) {
        expect(part).toBeInstanceOf(T.Mesh);
        const { material, geometry } = part as T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>;
        expect(material.map).toBeNull();
        triangles += geometry.index!.count / 3;
        for (const attr of Object.values(geometry.attributes)) expect(attr.array.every(Number.isFinite)).toBe(true);
      }
      expect(triangles).toBeLessThan(9000);
    }
    expect(buildStairModel(preset(), 0).children).toHaveLength(0);
    expect(buildStairModel(preset('gallery'), 0).children).toHaveLength(0);
  });
});
