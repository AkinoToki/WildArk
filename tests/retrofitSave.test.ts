import { it, expect } from 'vitest';
import { newHomestead } from '../src/recovery/sim/homestead';
import { createIrrigatedTrial, RecoveryStore } from '../src/recovery/storage/store';
import { buildStudio, preset, studioCost, studioDoor } from '../src/recovery/sim/studio';
import { entryEdge, rectangle } from '../src/recovery/sim/floorPlan';
import { moveDoor, paneAt } from '../src/recovery/sim/openings';
import { fitPlan } from '../src/recovery/view/StudioPlans';

it.each([false, true])(
  'rehydrates a pre-retrofit v1 house, modifies door and windows and re-exports without charging (offset %s)',
  (offset) => {
    const state = createIrrigatedTrial();
    const h = newHomestead();
    state.homestead = h;
    const store = new RecoveryStore(null);
    const original = preset();
    const poly = rectangle(original);
    const outline = [...entryEdge(original), ...poly.slice(1), poly[0]];
    const spec = offset ? { ...original, roof: 'flat' as const, outline, entryX: -1 } : original;
    expect(
      buildStudio(h, spec, { x: 35, y: 0, z: 32, turn: 1 }, { x: 35, y: 0, z: 27 }, [
        { kind: 'chair', x: 0, z: 0, level: 0, angle: 32, turn: 1 },
      ]),
    ).toBe('');
    const prior = store.exportJson(state);
    const loaded = store.importJson(prior).snapshot!;
    const home = loaded.homestead!.studios![0];
    const first = studioDoor(home);
    const moved = moveDoor({ ...home.design, outline }, 0, { x: -3, z: 0 })!;
    moved.windowPlan = [paneAt(moved, 0, { x: 0, z: -2.5 })!];
    const draft = fitPlan(moved, home);
    expect(draft.error).toBe('');
    home.design = draft.design;
    home.items = draft.items;
    const next = store.importJson(store.exportJson(loaded)).snapshot!;
    const reopened = next.homestead!.studios![0];
    expect(reopened).toEqual(home);
    expect(reopened.items).toEqual(h.studios![0].items);
    expect(reopened.design.roof).toBe(spec.roof);
    expect(studioDoor(reopened)).not.toEqual(first);
    expect(studioCost(reopened.design)).toEqual(studioCost(spec));
    expect(next.homestead!.cargo).toEqual(h.cargo);
    expect(store.importJson(prior).snapshot!.homestead!.studios![0].design).toEqual(spec);
  },
);
