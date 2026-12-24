import { it, expect, vi } from 'vitest';
import * as T from 'three';
import { RainPanel } from '../src/recovery/world/RainPanel';
import { indoorDrain } from '../src/recovery/world/IndoorDrain';
import { disposeYardParts } from '../src/recovery/world/YardFinish';
import { preset, type StudioHouse } from '../src/recovery/sim/studio';
import { newHomestead } from '../src/recovery/sim/homestead';
import { createRecoveryWorld, stepRecovery } from '../src/recovery/sim/engine';
it('lays a branch from the HUD, changes tools, remounts mesh, switches the board and selects a room', () => {
  vi.stubGlobal('document', { createElement: () => ({ innerHTML: '', hidden: true }) });
  const room = new T.Group();
  try {
    const state = createRecoveryWorld(),
      h = (state.homestead = newHomestead()),
      s: StudioHouse = {
        id: 1,
        at: { x: 45, y: 0, z: 4, turn: 1 },
        design: { ...preset(), width: 7, depth: 5 },
        items: [],
      };
    h.studios = [s];
    stepRecovery(state);
    const panel = new RainPanel();
    panel.toggle(s);
    const site = { x: 0, z: 0, level: 0 },
      key = (dx = 0, press = false, dy = 0) => panel.update(h, s, dx, press, dy, site, state);
    const draw = indoorDrain(room, s, 0);
    for (let i = 0; i < 4; i++) key(0, false, 1);
    key(1, true);
    expect(s.rain!.pipes?.manual).toEqual([true]);
    key(1, true);
    expect(panel.drawing).toBe(true);
    key(0, true);
    key(0, true, 1);
    panel.toggle(s);
    expect(panel.home).toBe(s);
    expect(panel.drawing).toBe(false);
    key(1, true);
    key(1, true);
    expect(s.rain!.pipes!.tiles).toEqual({ '0:0:0': 'pipe', '0:0:1': 'pipe', '0:1:1': 'stack' });
    draw(0.1);
    expect(room.getObjectByName('回水地漏')?.visible).toBe(true);
    panel.toggle(s);
    key(0, true, 1);
    expect(s.rain!.board?.main).toBe(true);
    key(0, true, 1);
    expect(s.rain!.air![0].fan).toBe('auto');
    expect(panel.node.innerHTML).toContain('舒适度');
  } finally {
    vi.unstubAllGlobals();
    disposeYardParts(room);
  }
});
