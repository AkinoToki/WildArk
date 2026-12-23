import { describe, expect, it } from 'vitest';
import * as T from 'three';
import { preset, studioSize, type StudioDesign } from '../src/recovery/sim/studio';
import { buildExterior, exteriorSolids, studioPathZ } from '../src/recovery/world/StudioExterior';

function checkModel(d: StudioDesign, height: number, overhang = 0) {
  const group = buildExterior(d);
  expect(group.children).toHaveLength(d.lamps ? 2 : 1);
  expect(group.getObjectByName('warm glazing') != null).toBe(d.lamps);
  const bounds = new T.Box3().setFromObject(group, true);
  const size = studioSize(d, 0);
  expect(Math.max(Math.abs(bounds.min.x), bounds.max.x)).toBeLessThanOrEqual(size.x + overhang);
  expect(Math.max(Math.abs(bounds.min.z), bounds.max.z)).toBeLessThanOrEqual(size.z + overhang);
  expect(bounds.min.y).toBeCloseTo(0, 5);
  expect(bounds.max.y).toBeLessThanOrEqual(height);
  let triangles = 0;
  for (const child of group.children) {
    const { geometry, material } = child as T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>;
    expect(material.vertexColors).toBe(true);
    expect(material.map).toBeNull();
    for (const attr of ['position', 'normal', 'color'])
      expect(geometry.attributes[attr].array.every(Number.isFinite)).toBe(true);
    const indices = geometry.index!;
    expect(indices.array.every((i) => i < geometry.attributes.position.count)).toBe(true);
    triangles += indices.count / 3;
    geometry.dispose();
    material.dispose();
  }
  expect(triangles).toBeLessThan(22000);
}

describe('Studio painted exteriors', () => {
  it.each(['cabin', 'atelier', 'lodge'] as const)(
    'fits both extremes of the %s envelope, including lights and roof trim',
    (kind) => {
      for (const roof of ['flat', 'gable', 'shed'] as const) {
        checkModel({ ...preset(kind), roof, width: 4, depth: 4, windows: 3, seed: 999999 }, 5.3, 0.25);
        checkModel(
          { ...preset(kind), roof, width: 10, depth: 8, windows: 3, floors: 2, lamps: false, seed: 0 },
          8.3,
          0.25,
        );
      }
    },
  );
  it('rebuilds the same seed exactly and owns resources independently', () => {
    const d = preset();
    const body = (design: StudioDesign) => buildExterior(design).children[0] as T.Mesh;
    const a = body(d),
      b = body(d),
      c = body({ ...d, seed: d.seed + 1 });
    expect(a.geometry === b.geometry).toBe(false);
    expect(a.material === b.material).toBe(false);
    for (const key of ['color', 'position']) {
      const attr = a.geometry.attributes[key].array;
      expect(attr.every((x, i) => x === b.geometry.attributes[key].array[i])).toBe(true);
      expect(attr.every((x, i) => x === c.geometry.attributes[key].array[i])).toBe(false);
    }
  });

  it('keeps the roof collision aligned with each slope', () => {
    for (const roof of ['flat', 'gable', 'shed'] as const) {
      const d = { ...preset(), roof },
        model = buildExterior(d);
      model.updateMatrixWorld();
      const panels = exteriorSolids(d).slice(1, roof === 'gable' ? 3 : 2);
      for (const box of panels) {
        const ray = new T.Raycaster(new T.Vector3(box.x, 8, -0.27), new T.Vector3(0, -1, 0));
        const hit = ray.intersectObject(model, true)[0];
        const height = box.y + box.h / 2 / Math.cos(box.roll!);
        expect(Math.abs(hit.point.y - height)).toBeLessThan(0.065);
      }
    }
  });
  it('preserves the legacy bend and both endpoint values, with no cubic overshoot', () => {
    const d = { ...preset('gallery'), bend: -2, width: 8 };
    expect([-4, -2, 0, 2, 4].map((x) => studioPathZ(d, x))).toEqual(
      [-0, -1, -2, -1, -0],
    );
    const path = [-0.25, 1.5, 2, -1.25, 1];
    for (const smooth of [true, false]) {
      const design = { ...d, smooth, path };
      for (let j = 0; j < 4; j++) {
        expect(studioPathZ(design, 2 * j - 4)).toBe(path[j]);
        for (let i = 0; i <= 40; i++) {
          const z = studioPathZ(design, 2 * j - 4 + i / 20);
          expect(z).toBeGreaterThanOrEqual(Math.min(path[j], path[j + 1]) - 1e-8);
          expect(z).toBeLessThanOrEqual(Math.max(path[j], path[j + 1]) + 1e-8);
        }
      }
      expect(studioPathZ(design, 4)).toBe(path[4]);
    }
    expect(studioPathZ({ ...d, path, smooth: true }, 0.5)).not.toBe(studioPathZ({ ...d, path }, 0.5));
  });
  it.each(['gallery', 'fence'] as const)(
    'connects every %s path segment and adapts spacing and fixtures',
    (kind) => {
      const d = { ...preset(kind), path: [-2, 2, -2, 2, -2], width: 4, smooth: true, spacing: 1 };
      const height = kind === 'gallery' ? 3.8 : 1.55;
      checkModel(d, height);
      checkModel({ ...d, lamps: false, smooth: false, spacing: 3 }, height);
      const boxes = exteriorSolids(d);
      expect(boxes.length).toBeGreaterThan(exteriorSolids({ ...d, spacing: 3 }).length);
      if (kind === 'gallery') {
        const posts = boxes.filter((b) => b.y < 2);
        for (const p of posts) expect(Math.abs(p.z - studioPathZ(d, p.x))).toBeCloseTo(0.95);
      } else {
        let x = -d.width / 2;
        for (const b of boxes) {
          const dx = ((b.w - 0.1) / 2) * Math.cos(b.yaw!);
          const dz = (-(b.w - 0.1) / 2) * Math.sin(b.yaw!);
          expect(b.x - dx).toBeCloseTo(x);
          expect(b.z - dz).toBeCloseTo(studioPathZ(d, x));
          x = b.x + dx;
          expect(b.z + dz).toBeCloseTo(studioPathZ(d, x));
        }
        expect(x).toBeCloseTo(d.width / 2);
      }
    },
  );
});
