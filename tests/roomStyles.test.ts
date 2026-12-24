import { expect, it } from 'vitest';
import { roomsOn, paintRoom, zoneAt, remapStyles } from '../src/recovery/sim/roomStyles';
import { preset, validDesign, validLayout } from '../src/recovery/sim/studio';
import { duplexPlan, samplePlan, fitPlan } from '../src/recovery/view/StudioPlans';
import { makeDraft, parseDraft } from '../src/recovery/view/StudioDraft';
import { buildInterior } from '../src/recovery/world/StudioInterior';
import * as T from 'three';
const d = samplePlan(preset(), 'suite');
it('separates T junction rooms across doorways and merges a free end without losing any floor area', () => {
  const zones = roomsOn(d, 0);
  expect(zones).toHaveLength(3);
  expect(zones.reduce((n, z) => n + z.area, 0)).toBeCloseTo(28.5);
  expect(zoneAt(zones, 0, 1)).toBe(0);
  expect(zoneAt(zones, 2, -1)).not.toBe(zoneAt(zones, -1, -1));
  const changed = structuredClone(d);
  changed.dividers![1].b.z = -2;
  expect(roomsOn(changed, 0)).toHaveLength(2);
  expect(
    roomsOn({ ...preset(), dividers: [{ a: { x: -3, z: -1 }, b: { x: 3, z: 1 }, door: true, level: 0 }] }, 0),
  ).toHaveLength(2);
});
it('edits and merges finishes by location, and whole-house paint clears only one override', () => {
  const s = paintRoom(paintRoom(d, 0, 0, 'wallStyle', 2), 0, 0, 'floorStyle', 1);
  const t = remapStyles(s, { ...s, dividers: s.dividers!.slice(0, 1) });
  expect(t.roomStyles).toEqual(s.roomStyles);
  expect(fitPlan({ ...s, dividers: [] }, makeDraft(s)).error).toBe('');
  expect(paintRoom(t, 0, -1, 'floorStyle', 3).roomStyles).toEqual([{ level: 0, room: 0, wallStyle: 2 }]);
});
it('stores muted lights, lit appliances and finishes in portable plans and rejects bad fields', () => {
  const design = { ...paintRoom(d, 0, 1, 'wallStyle', 3), lighting: 2 as const };
  const items = [{ kind: 'lamp' as const, on: false, x: -2, z: 1, turn: 0, level: 0 }];
  const load = (v: unknown) => parseDraft(JSON.stringify({ format: 'wildark.home.1', design: v, items }));
  expect(load(design)).toEqual({ design, items });
  for (const invalid of [
    { lighting: 3 },
    { roomStyles: null },
    { roomStyles: [{ level: 1, room: 0, floorStyle: 1 }] },
    { roomStyles: [{ level: 0, room: 3, wallStyle: 1 }] },
    { roomStyles: [...design.roomStyles!, ...design.roomStyles!] },
  ])
    expect(load({ ...design, ...invalid })).toBeUndefined();
  expect(validLayout(design, [{ ...items[0], kind: 'rug' }])).toBe(false);
});
it('applies a local finish without affecting other room boards or creating new draw calls', () => {
  const colorAt = (room: T.Group, x: number, z: number) => {
    const floor = room.getObjectByName('floor') as T.Mesh;
    const hit = new T.Raycaster(new T.Vector3(x, 0.1, z), new T.Vector3(0, -1, 0)).intersectObject(floor)[0];
    return floor.geometry.attributes.color.getX(hit.face!.a);
  };
  const old = buildInterior(d, 0),
    next = buildInterior(paintRoom(paintRoom(d, 0, 0, 'floorStyle', 3), 0, 0, 'wallStyle', 1), 0);
  expect(next.children.length).toBe(old.children.length);
  expect(colorAt(next, 1, 1)).toBeLessThan(colorAt(old, 1, 1));
  expect(colorAt(next, 1, -1)).toBeCloseTo(colorAt(old, 1, -1));
});
it('previews a safe duplex with a recessed entry for every allowed plot', () => {
  for (let width = 4; width <= 10; width++)
    for (let depth = 4; depth <= 8; depth++) {
      const design = duplexPlan({ ...preset(), width, depth });
      expect(design, [width, depth].join('x')).toBeDefined();
      expect(validDesign(design!)).toBe(true);
      expect(validLayout(design!, makeDraft(design!).items)).toBe(true);
    }
});

import { routeError } from '../src/recovery/sim/roomRoutes';
import { fitPlanStairs } from '../src/recovery/sim/studio';
it('keeps the rear stair pocket out of automatically selected switch positions while loading older furniture', () => {
  const bay = fitPlanStairs({ ...samplePlan(preset(), 'bay'), floors: 2 })!;
  const items = [{ kind: 'radio' as const, x: 0, z: -2, turn: 0, level: 0 }];
  expect(validLayout(bay, items)).toBe(true);
  expect(routeError(bay, items, 0, undefined, true)).toContain('开关');
  const auto = makeDraft(bay).items;
  for (const level of [0, 1]) expect(routeError(bay, auto, level, undefined, true)).toBe('');
});
