import { it, expect, vi } from 'vitest';
import * as T from 'three';
import { RainPanel } from '../src/recovery/world/RainPanel';
import { roomPlant } from '../src/recovery/world/HousePlant';
import { disposeYardParts } from '../src/recovery/world/YardFinish';
import { newHomestead } from '../src/recovery/sim/homestead';
import { preset, type StudioHouse } from '../src/recovery/sim/studio';
import { tickRunoff } from '../src/recovery/sim/homeWater';
import { toggleFilter } from '../src/recovery/sim/domestic';
import { connect } from '../src/recovery/sim/houseWiring';
it('controls two running fixtures, shows their rates, hides the jet on stop and exposes dispatch settings', () => {
  vi.stubGlobal('document', { createElement: () => ({ innerHTML: '', hidden: false }) });
  const room = new T.Group();
  try {
    const h = newHomestead(),
      s: StudioHouse = {
        id: 1,
        at: { x: 45, y: 0, z: 4, turn: 1 },
        design: { ...preset(), width: 7, depth: 5, floors: 2 },
        items: [
          { kind: 'shower', x: 1, z: 0, level: 1, turn: 0 },
          { kind: 'sink', x: 1, z: 0, level: 0, turn: 0 },
        ],
      };
    h.studios = [s];
    connect(s).solar = true;
    s.rain!.gutter = true;
    toggleFilter(s);
    for (let i = 0; i < 100; i++) tickRunoff(h, { rain: 1, wind: 0 });
    const a = new RainPanel();
    a.toggle(s);
    const key = (dx = 0, dz = 0, press = true) => a.update(h, s, dx, press, dz);
    key(0, -1, false);
    key(0, -1, false);
    key(0, -1, false);
    key(0, -1, false);
    key(0, -1, false);
    key(0, -1, false);
    key(0, -1, false);
    key(2);
    expect(a.node.innerHTML).toContain('均衡');
    key(0, -1, false);
    key(2);
    key(-1);
    key(-1);
    key(1);
    const render = roomPlant(room, s, 0);
    for (let i = 0; i < 14; i++) tickRunoff(h, { rain: 0, wind: 0 });
    key(0, 0, false);
    render(0.1);
    const jet = room.getObjectByName('卫浴水流')!;
    expect(jet.visible).toBe(true);
    expect(a.node.innerHTML).toContain('同时用水 2');
    expect(a.node.innerHTML).toContain('32 mL/s');
    expect(a.node.innerHTML).toContain('16 mL/s');
    key();
    render(0.1);
    expect(jet.visible).toBe(false);
    expect(a.node.innerHTML).toContain('同时用水 1');
  } finally {
    vi.unstubAllGlobals();
    disposeYardParts(room);
  }
});
