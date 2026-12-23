import { expect, it } from 'vitest';
import { newHomestead } from '../src/recovery/sim/homestead';
import { preset, validDesign, validLayout, needPlan } from '../src/recovery/sim/studio';
import { DraftHistory, alternatives, parseDraft, makeDraft } from '../src/recovery/view/StudioDraft';
it('offers six repeatable drafts without changing the bounding dimensions or spending stock', () => {
  const h = newHomestead(),
    original = structuredClone(h);
  for (const k of ['gallery', 'cabin', 'fence'] as const) {
    const d = preset(k),
      set = alternatives(h, d);
    expect(set).toEqual(alternatives(h, d));
    expect(new Set(set.map((s) => s.seed)).size).toBe(6);
    for (const choice of set) {
      expect(validDesign(choice)).toBe(true);
      expect(needPlan(h, choice)).toBeUndefined();
      expect(choice.width).toBe(d.width);
      expect(validLayout(choice, makeDraft(choice).items)).toBe(true);
    }
  }
  expect(h).toEqual(original);
});
it('can undo room and shell changes then branch without stale redos', () => {
  const t = new DraftHistory();
  const prev = t.value;
  t.push(makeDraft(preset('atelier')));
  t.push({ ...t.value, items: [] });
  t.travel(false);
  expect(t.value.items.length).toBeGreaterThan(0);
  t.travel(false);
  expect(t.value).toEqual(prev);
  t.travel(true);
  expect(t.value.design.kind).toBe('atelier');
  t.push(prev);
  expect(t.canRedo).toBe(false);
});
it('shares dimensions and furniture only, rejecting hostile, out-of-range or overlapping inputs', () => {
  const draft = makeDraft(preset('lodge'));
  const raw = { format: 'wildark.home.1', ...draft, at: { x: 0 }, plans: ['lodge'], cargo: { wood: 200 } };
  const loaded = parseDraft(JSON.stringify(raw))!;
  expect(loaded).toEqual(draft);
  expect(needPlan(newHomestead(), loaded.design)).toBe('lodge');
  expect(parseDraft('oops')).toBeUndefined();
  expect(parseDraft(JSON.stringify({ ...raw, items: [draft.items[0], draft.items[0]] }))).toBeUndefined();
  expect(parseDraft(JSON.stringify({ ...raw, design: { ...draft.design, width: 900 } }))).toBeUndefined();
});
