import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { meadowHeight } from '../src/physics/MeadowReactions';
import { buildFieldMarkings } from '../src/visuals/FieldMarkings';

function field() {
  const ctx = { fillText: vi.fn(), strokeText() {}, fillRect() {}, translate() {} };
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => ctx }) });
  const group = buildFieldMarkings();
  const [paint, posts] = group.children as [THREE.Mesh<THREE.BufferGeometry, THREE.MeshLambertMaterial>, THREE.InstancedMesh];
  return { group, paint, posts, words: ctx.fillText.mock.calls.map(([text]) => text) };
}

afterEach(() => vi.unstubAllGlobals());

describe('highland field markings', () => {
  it('prints each code once in a shared atlas facing the approach from +Z', () => {
    const { paint, words } = field();
    expect(words.join(' ')).toBe('Z-01 // RANGE Z-03 // SLOPE Z-04 // TOWER Z-05 // LIVE FIRE');
    expect(paint.material.map).toBeInstanceOf(THREE.CanvasTexture);
    expect(paint.material.depthWrite).toBe(false);
    const { position, normal, uv } = paint.geometry.attributes;
    expect(position.count).toBe(24);
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i), z = position.getZ(i);
      expect(position.getY(i) - meadowHeight(x, z)).toBeCloseTo(.005, 4);
      expect(normal.getY(i)).toBeCloseTo(1);
      const row = Math.floor(i / 6);
      const [cx, cz] = [[0, -13.6], [24, 7.4], [32.5, -26.6], [-23, 28.6]][row];
      expect(uv.getX(i)).toBe(x > cx ? 1 : 0);
      expect(uv.getY(i)).toBe(1 - (row + (z > cz ? 1 : 0)) / 4);
    }
  });

  it('batches low verge posts outside the combat lane in a single extra draw', () => {
    const { group, posts } = field();
    expect(group.children).toHaveLength(2);
    expect(posts).toBeInstanceOf(THREE.InstancedMesh);
    expect(posts.count).toBeGreaterThanOrEqual(8);
    expect(posts.geometry.index!.count / 3 * posts.count).toBeLessThan(5000);
    const post = new THREE.Box3().setFromBufferAttribute(posts.geometry.getAttribute('position') as THREE.BufferAttribute);
    expect(post.max.y).toBeLessThan(.85);
    const lane = new THREE.Box3(new THREE.Vector3(-24, 0, 19), new THREE.Vector3(-16, 3, 34));
    const transform = new THREE.Matrix4();
    for (let i = 0; i < posts.count; i++) {
      posts.getMatrixAt(i, transform);
      expect(post.clone().applyMatrix4(transform).intersectsBox(lane)).toBe(false);
    }
  });
});
