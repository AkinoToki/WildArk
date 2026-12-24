import { vi, it, expect } from 'vitest';
import { RainPanel } from '../src/recovery/world/RainPanel';
import { tickRunoff } from '../src/recovery/sim/homeWater';
import { toggleFilter } from '../src/recovery/sim/domestic';
import { newHomestead } from '../src/recovery/sim/homestead';
import { connect } from '../src/recovery/sim/houseWiring';
import { preset, type StudioHouse } from '../src/recovery/sim/studio';
it('edits the HUD graph, operates the selected tap and configures a bidirectional link', () => {
  vi.stubGlobal('document', { createElement: () => ({ innerHTML: '', hidden: false }) });
  try {
    const h = newHomestead(),
      s: StudioHouse = {
        id: 1,
        design: { ...preset(), width: 8, depth: 6 },
        at: { x: 45, y: 0, z: 4, turn: 1 },
        items: [{ kind: 'sink', level: 0, x: 1, z: 0, turn: 0 }],
      };
    h.studios = [s];
    connect(s).solar = true;
    s.rain!.gutter = true;
    toggleFilter(s);
    for (let i = 0; i < 20; i++) tickRunoff(h, { rain: 1, wind: 0 });
    toggleFilter(s);
    const a = new RainPanel();
    a.toggle(s);
    const key = (x = 0, y = 0, press = true) => a.update(h, s, x, press, y);
    const page = (y: number) => key(0, y, false);
    page(-1);
    key();
    key();
    key(1);
    key(1);
    expect(s.rain!.link).toMatchObject({ power: 2, water: 1, industrial: true });
    page(-1);
    key(4);
    expect(a.node.innerHTML).toContain('泄漏');
    for (let i = 0; i < 3; i++) tickRunoff(h, { rain: 0, wind: 0 });
    page(0);
    expect(a.node.innerHTML).toContain('漏点隔离');
    key(-2);
    key();
    key();
    expect(a.node.innerHTML).toContain('通水');
    page(-1);
    key(6);
    key(1);
    key(3);
    expect(a.node.innerHTML).toContain('与 AND');
    expect(s.rain!.rules!.slots[0]).toMatchObject({ enabled: true, circuit: { gate: 1, delay: 1 } });
  } finally {
    vi.unstubAllGlobals();
  }
});
