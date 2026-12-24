import { vi, it, expect } from 'vitest';
import { RainPanel } from '../src/recovery/world/RainPanel';
import { tickRunoff } from '../src/recovery/sim/homeWater';
import { toggleFilter } from '../src/recovery/sim/domestic';
import { newHomestead } from '../src/recovery/sim/homestead';
import { connect } from '../src/recovery/sim/houseWiring';
import { preset, type StudioHouse } from '../src/recovery/sim/studio';
it('arms a floor sensor, isolates an actual test leak and shows the electricity and leak report', () => {
  vi.stubGlobal('document', { createElement: () => ({ innerHTML: '', hidden: false }) });
  try {
    const h = newHomestead(),
      s: StudioHouse = {
        id: 1,
        design: { ...preset(), width: 8, depth: 6 },
        at: { x: 45, y: 0, z: 4, turn: 1 },
        items: [],
      };
    h.studios = [s];
    connect(s).solar = true;
    s.rain!.gutter = true;
    toggleFilter(s);
    const tick = (n: number, rain = 0) => {
      while (n--) tickRunoff(h, { rain, wind: 0 });
    };
    tick(20, 1);
    toggleFilter(s);
    const a = new RainPanel();
    a.toggle(s);
    const key = (x = 0, y = 0, press = true) => a.update(h, s, x, press, y);
    const page = (y: number) => key(0, y, false);
    page(-1);
    page(-1);
    page(-1);
    page(-1);
    expect(a.heading).toContain('全屋能源中心');
    page(-1);
    key(1);
    expect(a.node.innerHTML).toContain('1 / 5 启用');
    page(-1);
    key();
    key(3);
    tick(3);
    page(0);
    expect(a.node.innerHTML).toContain('泄漏已隔离');
    tick(60);
    page(0);
    expect(a.node.innerHTML).toContain('360 J');
    page(1);
    expect(a.node.innerHTML).toContain('触发 1 次');
    page(1);
    key();
    expect(a.node.innerHTML).toContain('检修<strong>360 J');
    key();
    expect(a.node.innerHTML).toContain('漏损 30 mL');
  } finally {
    vi.unstubAllGlobals();
  }
});
