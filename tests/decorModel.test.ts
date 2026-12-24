import { describe, expect, it } from 'vitest';
import * as T from 'three';
import { preset, type StudioDesign } from '../src/recovery/sim/studio';
import { artBays, dressFloor } from '../src/recovery/sim/decor';
import { parseDraft } from '../src/recovery/view/StudioDraft';
import { samplePlan } from '../src/recovery/view/StudioPlans';
import { buildInterior, buildFurniture } from '../src/recovery/world/StudioInterior';

function panes(d: StudioDesign, level: number) {
  const room = buildInterior(d, level, true);
  const walls = room.children.filter(w => w.userData.wall !== undefined);
  return walls.map(wall => wall.children.reduce((verts, mesh) => {
    if (!(mesh instanceof T.Mesh)) return verts;
    expect(mesh.material.map).toBeNull();
    expect(mesh.geometry.attributes.position.array.every(Number.isFinite)).toBe(true);
    return mesh.material instanceof T.MeshBasicMaterial ? verts + mesh.geometry.attributes.position.count : verts;
  }, 0));
}

describe('Fitted decoration', () => {
  it('round-trips both levels without admitting arbitrary decoration keys', () => {
    const d = dressFloor(dressFloor({ ...preset(), floors: 2 }, 0, 'frame3'), 1, 'art2');
    const draft = { design: d, items: [], format: 'wildark.home.1' };
    expect(parseDraft(JSON.stringify(draft))?.design).toEqual(d);
    expect(parseDraft(JSON.stringify({ ...draft, design: { ...d, decor: { lower: { stock: 123 } } } })))
      .toBeUndefined();
  });

  it('replaces a single lit recess at a time without leaving a backlit picture or changing the other floor', () => {
    const d = { ...preset(), floors: 2 as const, lamps: false, windows: 1 };
    const initial = panes(d, 0);
    const first = dressFloor(d, 0, 'art1');
    const shifted = dressFloor(dressFloor(first, 0, 'next'), 0, 'art2');
    expect(panes(first, 0)).toEqual([0, 0, 0, initial[3]]);
    expect(panes(shifted, 0)).toEqual([0, 0, initial[2], 0]);
    expect(panes(first, 1)).toEqual(panes(d, 1));
    expect(panes(dressFloor(d, 0, 'curtain3'), 0)).toEqual([0, 0, 0, 0]);
  });

  it('uses the independent upper wall run IDs and leaves the balcony doorway clear', () => {
    const d = { ...samplePlan({ ...preset(), floors: 2 }, 'suite'), dividers: undefined, lamps: false,
      upperOutline: samplePlan(preset(), 'bay').outline!, balcony: 1.5, windows: 1 };
    const edge = artBays(d, 1)[0].edge;
    const before = panes(d, 1);
    expect(before[edge]).toBeGreaterThan(0);
    expect(panes(dressFloor(d, 1, 'art3'), 1)).toEqual(before.map((v,i) => i === edge ? 0 : v));
    for (const curtain of [1, 2, 3]) {
      const style = dressFloor(dressFloor(d, 1, 'curtain' + curtain), 1, 'frame' + curtain);
      const room = buildInterior(style, 1, true);
      room.updateMatrixWorld(true);
      const wall = room.getObjectByName('wall-0')!;
      const ray = new T.Raycaster(new T.Vector3(0, 1.35, 0), new T.Vector3(0,0,1));
      expect(ray.intersectObject(wall)).toHaveLength(0);
    }
  });

  it('swaps woven dyes without modifying placement, geometry, or the contact plane', () => {
    const d = { ...preset(), floors: 2 as const };
    const original = (buildFurniture('rug').children[0] as T.Mesh).geometry.attributes;
    for (const tone of [1, 2, 3]) {
      const decor = dressFloor(d, 1, 'rug' + tone).decor;
      const upper = (buildFurniture('rug', decor, 1).children[0] as T.Mesh).geometry.attributes;
      const lower = (buildFurniture('rug', decor, 0).children[0] as T.Mesh).geometry.attributes;
      expect(upper.position.array).toEqual(original.position.array);
      expect(upper.color.array).not.toEqual(original.color.array);
      expect(lower.color.array).toEqual(original.color.array);
    }
  });
});
