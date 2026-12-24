import { expect, it } from 'vitest';
import { blueprintTerms, blueprintVariant, readBlueprint, writeBlueprint } from '../src/recovery/view/Blueprint';
import { DraftHistory, makeDraft, parseDraft, type Draft } from '../src/recovery/view/StudioDraft';
import { firstHome } from '../src/recovery/sim/firstHome';
import { newHomestead } from '../src/recovery/sim/homestead';
import { buildStudio, preset, studioCost, type StudioDesign } from '../src/recovery/sim/studio';
import { entryEdge, entryFrame, rectangle } from '../src/recovery/sim/floorPlan';
import { moveDoor, panes } from '../src/recovery/sim/openings';
import { furnitureDegrees } from '../src/recovery/sim/furniturePose';
import { assignPurpose, roomsOn, roomNameAt } from '../src/recovery/sim/roomStyles';
import { duplexPlan, samplePlan, twinPlan } from '../src/recovery/view/StudioPlans';

it('round-trips old plans, stripping location, switches, utility states and undeclared fields', () => {
  const draft = firstHome(false);
  const lamp = draft.items.find(f => f.kind === 'lamp')!;
  lamp.on = false;
  const raw = {
    format: 'wildark.home.1', at: { x: 9 }, rain: { energy: 12 }, plans: ['upper'],
    design: { ...draft.design, cargo: { wood: 200 } },
    items: draft.items.map(f => ({ ...f, credit: 600 })),
  };
  const clean = writeBlueprint(raw);
  for (const key of ['cargo', 'rain', 'at', 'plans', 'credit', 'on']) expect(clean).not.toContain('"'+key+'"');
  expect(parseDraft(clean)).toEqual(firstHome(false));
  expect(readBlueprint(JSON.stringify(raw))).toEqual(firstHome(false));
  expect(lamp.on).toBe(false);
  expect(readBlueprint(JSON.stringify({ ...raw, items: [lamp, lamp] }))).toBeUndefined();
  expect(readBlueprint(' '.repeat(65536) + clean)).toBeUndefined();
  expect(readBlueprint(JSON.stringify({ snapshot: raw }))).toBeUndefined();
  expect(readBlueprint(JSON.stringify({ ...raw, design: { ...draft.design, kind: '<svg>' } }))).toBeUndefined();
});

it('reflects all entrances and authored panes on their own wall, and keeps the original immutable', () => {
  const base: StudioDesign = { ...preset(), width: 8, depth: 6 };
  const corners = rectangle(base);
  base.outline = [...entryEdge(base), ...corners.slice(1), corners[0]];
  const design = moveDoor(base, 0, { x: 4, z: .5 })!;
  design.exits = [{ edge: 0, at: -1 }];
  design.windowPlan = panes(design);
  const src = { design, items: [] };
  const before = structuredClone(src);
  const flipped = blueprintVariant(src, true, -1)!;
  expect(entryFrame(flipped.design).x).toBe(-4);
  expect(entryFrame(flipped.design).z).toBe(.5);
  expect(flipped.design.exits).toEqual([{ edge: 0, at: 1 }]);
  expect(flipped.design.windowPlan!.length).toBeGreaterThan(0);
  expect(src).toEqual(before);
  expect(blueprintVariant(flipped, true, -1)!.design.entryWall).toEqual(design.entryWall);
  expect(readBlueprint(writeBlueprint(flipped))).toEqual(flipped);
});

it('moves purposes with rooms and preserves clearances in two-storey mirrored houses', () => {
  const suite = assignPurpose(samplePlan(preset(), 'suite'), 0, 1, 'sleep');
  const { x, z } = roomsOn(suite, 0)[1].center;
  const mirrored = blueprintVariant({ design: suite, items: [] }, true, 1)!;
  expect(roomNameAt(mirrored.design, 0, { x: -x, z })).toBe('卧室');
  for (const design of [twinPlan(preset()), duplexPlan(preset())!]) {
    const result = blueprintVariant({ design, items: [] }, true, 0)!;
    expect(result.design.stairMirror).toBe(!design.stairMirror);
    expect(studioCost(result.design)).toEqual(studioCost(design));
    expect(readBlueprint(writeBlueprint(result))).toEqual(result);
    if (design.sideDecks) {
      expect(result.design.sideDecks![0].side).toBe(1);
      expect(result.design.atrium!.x).toBe(-design.atrium!.x);
      expect(result.design.extraVoids![0].x).toBe(-design.extraVoids![0].x);
    }
  }
});

it('mirrors angled sets and tabletop objects relative to their host, while preserving bundle identity', () => {
  const draft: Draft = { design: preset(), items: [
    { kind: 'table', level: 0, x: -1, z: -1, turn: 0, angle: 33, bundle: 1,
      surface: [{ kind: 'cup', u: 3, v: 0, turn: 1 }] },
    { kind: 'lamp', level: 0, x: -2, z: 1, turn: 0, bundle: 1 },
  ] };
  const flipped = blueprintVariant(draft, true, -1)!;
  expect(furnitureDegrees(flipped.items[0])).toBe(327);
  expect(flipped.items[0].surface![0]).toMatchObject({ u: -3, turn: 3 });
  expect(blueprintVariant(flipped, true, -1)).toEqual(draft);
});

it('previews without granting research or stock and charges once at placement', () => {
  const h = newHomestead(), original = structuredClone(h);
  const d: Draft = { design: preset('lodge'), items: [{ kind: 'bench', level: 0, x: 0, z: -1, turn: 0 }] };
  const feet = { x: 14, y: 0, z: 32 }, at = { ...feet, turn: 0, z: 28 };
  const notices = blueprintTerms(h, d).notices.join(' ');
  expect(notices).toContain('解锁');
  expect(notices).toContain('窗边长凳');
  expect(buildStudio(h, d.design, at, feet, d.items)).toContain('解锁');
  const history = new DraftHistory();
  history.reset(makeDraft(preset()));
  const home = blueprintVariant(firstHome(false), true, 1)!;
  history.push(home);
  history.travel(false);
  expect(history.value).toEqual(makeDraft(preset()));
  history.travel(true);
  expect(h).toEqual(original);
  expect(buildStudio(h, home.design, at, feet, home.items)).toBe('');
  expect(h.cargo.wood).toBe(original.cargo.wood - 6);
  expect(buildStudio(h, home.design, at, feet, home.items)).not.toBe('');
  expect(h.cargo.wood).toBe(original.cargo.wood - 6);
});
