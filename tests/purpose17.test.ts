import { it, expect } from 'vitest';
import { preset, validDesign } from '../src/recovery/sim/studio';
import { samplePlan } from '../src/recovery/view/StudioPlans';
import {
  assignPurpose,
  paintRoom,
  remapStyles,
  roomsOn,
  roomNameAt,
  missingPieces,
} from '../src/recovery/sim/roomStyles';
import { parseDraft } from '../src/recovery/view/StudioDraft';
const base = samplePlan(preset(), 'suite');
const d = assignPurpose(assignPurpose(base, 0, 0, 'dining'), 0, 1, 'sleep');
it('changes the room cue on crossing a partition and keeps finishes independent', () => {
  const rooms = roomsOn(d, 0);
  expect(roomNameAt(d, 0, rooms[0].center)).toBe('餐厅');
  expect(roomNameAt(d, 0, rooms[1].center)).toBe('卧室');
  expect(roomNameAt(d, 0, rooms[2].center)).toBe('');
  const painted = paintRoom(d, 0, -1, 'floorStyle', 2);
  expect(painted.roomStyles).toEqual(d.roomStyles);
  expect(assignPurpose(painted, 0, 1).roomStyles).toHaveLength(1);
  expect(remapStyles(d, { ...d, dividers: [] }).roomStyles).toHaveLength(1);
});
it('counts the requested number of matching items on just the right floor in the selected room', () => {
  const zones = roomsOn(d, 0);
  const chair = { ...zones[0].center, kind: 'chair' as const, turn: 0, level: 0 };
  expect(
    missingPieces([chair, { ...chair, level: 1 }, { ...chair, ...zones[1].center }], zones, d.roomStyles![0]),
  ).toEqual(['table', 'chair']);
});
it('round trips both purposes but rejects unknown roles in old blueprint format', () => {
  const load = (design: unknown) =>
    parseDraft(JSON.stringify({ format: 'wildark.home.1', design, items: [] }));
  expect(validDesign(d)).toBe(true);
  expect(load(d)?.design).toEqual(d);
  expect(load({ ...d, roomStyles: [{ room: 0, level: 0, purpose: 'edit' }] })).toBeUndefined();
});

it('keeps the authored order when applying an unchanged plan with nonsequential room choices', () => {
  const plan = assignPurpose(assignPurpose(base, 0, 2, 'study'), 0, 0, 'lounge');
  expect(remapStyles(plan, structuredClone(plan))).toEqual(plan);
});
