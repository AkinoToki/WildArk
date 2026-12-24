import { expect, it } from 'vitest';
import { firstHome } from '../src/recovery/sim/firstHome';
import { wallPoint } from '../src/recovery/sim/hangings';
import { preset } from '../src/recovery/sim/studio';
import { samplePlan, twinPlan } from '../src/recovery/view/StudioPlans';
import { blueprintDrawing } from '../src/recovery/view/BlueprintSheet';
import { blueprintVariant, readBlueprint, writeBlueprint } from '../src/recovery/view/Blueprint';

it('draws the selected floor and reflected furniture without changing the portable draft', () => {
  const draft = firstHome(false), before = structuredClone(draft);
  const original = blueprintDrawing(draft, 0);
  const mirrored = blueprintDrawing(blueprintVariant(draft, true, 0)!, 0);
  expect(original).toContain('#ffda62');
  expect(mirrored).not.toBe(original);
  expect(draft).toEqual(before);
  const two = { design: twinPlan(preset()), items: [] };
  const upstairs = blueprintDrawing(two, 1);
  expect(upstairs).toContain('2 层平面图');
  expect(upstairs).not.toMatch(/NaN|undefined|Infinity/);
  expect(upstairs.match(/#568680/g)).toHaveLength(2);
  expect(upstairs.match(/#0c1d23/g)).toHaveLength(2);
  expect(blueprintDrawing(two, 0)).not.toContain('#568680');
});

it('mirrors divider sconces without losing their beam or mounting face', () => {
  const design = samplePlan(preset(), 'suite');
  design.hangings = [{ kind: 'sconce', level: 0, edge: -1, at: 12, height: 18, beam: { tone: 3, power: 2, range: 3 } }];
  const src = readBlueprint(writeBlueprint({ design, items: [] }))!;
  const other = blueprintVariant(src, true, -1)!;
  const before = wallPoint(design, design.hangings[0])!;
  const after = wallPoint(other.design, other.design.hangings![0])!;
  expect(after.x).toBeCloseTo(-before.x);
  expect(after.z).toBeCloseTo(before.z);
  expect(other.design.hangings![0].beam).toEqual(design.hangings[0].beam);
  expect(blueprintVariant(other, true, -1)).toEqual(src);
});

it('renders untrusted text only after projection onto recognised numeric fields', () => {
  const unsafe = '"><svg/onload=demo>';
  const draft = firstHome(false);
  const raw = JSON.stringify({ format: 'wildark.home.1', ...draft, design: { ...draft.design, tooltip: unsafe } });
  const clean = readBlueprint(raw)!;
  expect(blueprintDrawing(clean, 0)).not.toContain('onload');
  expect(writeBlueprint(clean)).not.toContain('onload');
});
