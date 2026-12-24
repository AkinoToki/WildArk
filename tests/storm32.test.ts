import { it, expect } from 'vitest';
import { createHomeTrial, RainOrder, stormStatus, trialHome } from '../src/recovery/world/StormContract';
import { stepRecovery, verifyConservation } from '../src/recovery/sim/engine';
import { branchAction, outlets } from '../src/recovery/sim/branchService';
import { cycleLink } from '../src/recovery/sim/intertie';
import { RecoveryStore, validateSnapshot } from '../src/recovery/storage/store';
import { parseDraft } from '../src/recovery/view/StudioDraft';
for (const auto of [false, true])
  for (const pump of [false, true]) {
    it(
      'completes once via ' + (auto ? 'automatic' : 'manual') + ' repair and ' + (pump ? 'pump' : 'roof'),
      () => {
        const state = createHomeTrial('storm'),
          o = new RainOrder(state),
          s = trialHome(state)!,
          key = outlets(s)[0];
        const ticks = (n: number) => {
          let count = 0;
          while (n--) {
            stepRecovery(state);
            if (o.tick()) count++;
            expect(verifyConservation(state).ok).toBe(true);
          }
          return count;
        };
        expect(ticks(48)).toBe(0);
        expect(stormStatus(state).batches).toBe(0);
        expect(o.blueprint()).toBeUndefined();
        if (auto) branchAction(s, key, 'auto');
        else for (let i = 0; i < 3; i++) branchAction(s, key, 'repair');
        expect(ticks(40)).toBe(0);
        expect(stormStatus(state).fixed).toBe(true);
        if (pump) o.restorePumps();
        else {
          cycleLink(s, 'water');
          cycleLink(s, 'water');
          cycleLink(s, 'industrial');
        }
        expect(o.tick()).toBe(false);
        expect(ticks(300)).toBe(1);
        expect(stormStatus(state)).toMatchObject({
          source: pump ? '工业泵站' : '屋檐雨水',
          repair: auto ? '自动检修' : '手动检修',
        });
        expect(parseDraft(o.blueprint()!)).toBeTruthy();
        expect(validateSnapshot(state).valid).toBe(true);
        const copy = createHomeTrial('storm', new RecoveryStore(null).exportJson(state));
        expect(new RainOrder(copy).tick()).toBe(false);
      },
    );
  }
it('cannot bypass the fault with factory production or a removed shower', () => {
  const state = createHomeTrial('storm'),
    o = new RainOrder(state);
  o.restorePumps();
  for (let i = 0; i < 300; i++) stepRecovery(state);
  expect(stormStatus(state).brick).toBe(true);
  expect(o.tick()).toBe(false);
  const s = trialHome(state)!;
  const key = outlets(s)[0];
  for (let i = 0; i < 3; i++) branchAction(s, key, 'repair');
  s.items.shift();
  expect(o.tick()).toBe(false);
});
