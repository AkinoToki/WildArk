import { vi, it, expect } from 'vitest';
import { RainPanel } from '../src/recovery/world/RainPanel';
import { newHomestead } from '../src/recovery/sim/homestead';
import { preset, type StudioHouse } from '../src/recovery/sim/studio';
import { unitsFor } from '../src/recovery/sim/roofPlan';
it('builds and moves equipment through the HUD, switches mixing and edits a separate hot valve', () => {
  vi.stubGlobal('document', { createElement: () => ({ innerHTML: '', hidden: false }) });
  try {
    const h = newHomestead(),
      s: StudioHouse = {
        id: 1,
        at: { x: 45, y: 0, z: 4, turn: 1 },
        design: { ...preset(), width: 7, depth: 5, seed: 2418 },
        items: [],
      };
    h.studios = [s];
    h.cargo.metal = 2;
    h.cargo.wood = 1;
    const panel = new RainPanel();
    panel.toggle(s);
    const key = (x = 0, y = 0, f = true) => panel.update(h, s, x, f, y, { x: 0, z: 0, level: 0 });
    const up = () => key(0, -1, false);
    up();
    up();
    up();
    up();
    up();
    up();
    up();
    up();
    up();
    expect(panel.heading).toContain('水压与储能');
    up();
    expect(panel.heading).toContain('制作与维护');
    const list = unitsFor(s);
    list[0].age = 1800;
    key(1);
    expect(list[0].age).toBe(0);
    key(1);
    expect(unitsFor(s)).toHaveLength(3);
    expect(h.cargo.metal).toBe(0);
    up();
    key(1);
    key();
    expect(panel.node.innerHTML).toContain('冲突');
    key(-8, -5);
    panel.toggle(s);
    key(1);
    expect(unitsFor(s)[2]).toMatchObject({ at: { x: -2, z: -1.25 }, turn: 1 });
    up();
    key(1);
    expect(s.rain!.bath?.boiler?.mix).toBe(1);
    up();
    key(1);
    key(1);
    key(4);
    key();
    key();
    expect(s.rain!.supply!.hot['0:0:0']).toBe('closed');
    expect(s.rain!.supply!.cold).toEqual({});
  } finally {
    vi.unstubAllGlobals();
  }
});
