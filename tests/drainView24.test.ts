import { it, expect, vi } from 'vitest';
import * as T from 'three';
import { indoorDrain } from '../src/recovery/world/IndoorDrain';
import { RainPanel } from '../src/recovery/world/RainPanel';
import { preset, type StudioHouse } from '../src/recovery/sim/studio';
import { controls } from '../src/recovery/sim/homeWater';
import { newHomestead, tickHomestead } from '../src/recovery/sim/homestead';
import { disposeYardParts } from '../src/recovery/world/YardFinish';
it('switches two valves, shows active drips, changes airflow and treats a dry piece from the panel', () => {
  vi.stubGlobal('document', { createElement: () => ({ innerHTML: '', hidden: true }) });
  const room = new T.Group();
  try {
    const h = newHomestead(),
      s: StudioHouse = {
        id: 1,
        at: { x: 45, y: 0.18, z: 4, turn: 1 },
        design: { ...preset(), width: 7, depth: 5, windows: 2, floors: 2 },
        stairs: 1,
        items: [{ kind: 'chair', x: 1, z: 1, turn: 0, level: 0 }],
      };
    h.studios = [s];
    h.cargo.metal = h.cargo.wood = 1;
    const update = indoorDrain(room, s, 0),
      r = controls(s);
    r.modes.w7 = 'open';
    for (let i = 0; i < 100; i++) tickHomestead(h, true, true);
    update(0.4);
    expect(room.getObjectByName('楼板渗水')?.visible).toBe(true);
    expect(room.getObjectByName('回水地漏')?.visible).toBe(false);
    const panel = new RainPanel();
    panel.toggle(s);
    panel.update(h, s, 0, false, 1);
    panel.update(h, s, 0, true, 1);
    panel.update(h, s, 1, true);
    expect(r.branches).toEqual(['tank', 'tank']);
    expect(panel.node.innerHTML).toContain('跨层漏水');
    update(0.6);
    expect(room.getObjectByName('回水地漏')?.visible).toBe(true);
    panel.update(h, s, 1, true);
    expect(r.air![0].fan).toBe('auto');
    panel.update(h, s, 0, true, 1);
    expect(r.care![0].seal).toBe(0);
    for (let i = 0; i < 100; i++) tickHomestead(h, true, true);
    update(0.9);
    expect(room.getObjectByName('楼板渗水')?.visible).toBe(false);
    expect(r.tankMl).toBeGreaterThan(0);
  } finally {
    vi.unstubAllGlobals();
    disposeYardParts(room);
  }
});
