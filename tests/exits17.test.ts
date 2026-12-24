import { it, expect } from 'vitest';
import { entryEdge, rectangle, entrances, entryFrame } from '../src/recovery/sim/floorPlan';
import { preset, validDesign, furnishedError } from '../src/recovery/sim/studio';
import { moveDoor, setExit, paneAt, panes } from '../src/recovery/sim/openings';
import { parseDraft } from '../src/recovery/view/StudioDraft';
import { nearestDoor } from '../src/recovery/sim/roomPlan';
import { buildWalkableExterior, setDoorOpen } from '../src/recovery/world/StudioExterior';
import { routeError } from '../src/recovery/sim/roomRoutes';
import { destinations } from '../src/recovery/view/FieldAtlas';
import { newHomestead } from '../src/recovery/sim/homestead';
const d = preset(),
  p = rectangle(d);
const base = { ...d, outline: [...entryEdge(d), ...p.slice(1), p[0]] };
const pair = setExit(base, { x: -3, z: 0 })!;
const three = setExit(pair, { x: 0, z: -2.5 })!;
const four = setExit(three, { x: 3, z: 0 })!;
it('preserves four different approaches and map targets through blueprint transfer', () => {
  expect(validDesign(four)).toBe(true);
  const h = newHomestead();
  h.studios = [{ id: 18, design: four, items: [], at: { x: 12, y: 0, z: 5, turn: 1 } }];
  const marks = destinations(h).filter((m) => m.key.startsWith('studio:'));
  expect(new Set(marks.map((m) => m.key)).size).toBe(4);
  expect(new Set(marks.map((m) => [m.x, m.z].join())).size).toBe(4);
  const draft = parseDraft(JSON.stringify({ format: 'wildark.home.1', design: four, items: [] }));
  expect(draft?.design).toEqual(four);
  expect(setExit(four, { x: 1, z: 0 })).toBeUndefined();
  expect(panes(four).length).toBeLessThan(panes(base).length);
  expect(validDesign({ ...four, windowPlan: [paneAt(base, 0, { x: -3, z: 0 })!] })).toBe(false);
});
it('opens only the selected pair of leaves, including a secondary front entry', () => {
  const a = setExit(moveDoor(base, 0, { x: 3, z: 0 })!, { x: 0, z: 2.5 })!;
  expect(validDesign(a)).toBe(true);
  const shell = buildWalkableExterior(a);
  setDoorOpen(shell, 1, 1);
  for (const obj of shell.children.filter((o) => o.userData.slide)) {
    const gate = entryFrame(entrances(a)[obj.userData.gate]);
    expect(Math.abs(gate.local(obj.position).x)).toBeCloseTo(obj.userData.gate ? 0.75 : 0);
  }
  expect(nearestDoor(a, 0, 3).z).toBe(2.5);
});
it('checks all landings, even behind a partition', () => {
  const shelf = { kind: 'shelf' as const, turn: 1, x: -2.5, z: 0, level: 0 };
  expect(furnishedError(base, [], shelf)).toBe('');
  expect(furnishedError(pair, [], shelf)).toContain('入口');
  expect(
    routeError(
      { ...pair, dividers: [{ a: { x: -1, z: -2.5 }, b: { x: -1, z: 2.5 }, door: false, level: 0 }] },
      [],
      0,
    ),
  ).toContain('通路');
});
it('rejects malformed, duplicate, over-limit or unreachable doors', () => {
  for (const exits of [
    null,
    [null],
    [{ edge: 99, at: 2 }],
    [{ edge: 2, at: '2' }],
    [{ edge: 2, at: 0.5 }],
    [{ edge: 0, at: 0 }],
    [...four.exits!, pair.exits![0]],
  ])
    expect(validDesign({ ...base, exits } as typeof four)).toBe(false);
  expect(validDesign(setExit(pair, { x: -3, z: 1 })!)).toBe(false);
});
