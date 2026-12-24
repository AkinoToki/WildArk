import { it, expect, vi } from 'vitest';
import { RainPanel } from '../src/recovery/world/RainPanel';
import { newHomestead } from '../src/recovery/sim/homestead';
import { preset, type StudioHouse } from '../src/recovery/sim/studio';
import { tickRunoff } from '../src/recovery/sim/homeWater';
import { connect } from '../src/recovery/sim/houseWiring';
it('inspects a low pressure shower, boosts on power, wraps pipes, switches heat and installs a battery', () => {
  vi.stubGlobal('document', { createElement: () => ({ innerHTML: '', hidden: false }) });
  try {
    const h = newHomestead(),
      s: StudioHouse = {
        id: 1,
        at: { x: 45, y: 0, z: 4, turn: 1 },
        design: { ...preset(), width: 7, depth: 5, floors: 2 },
        items: [{ kind: 'shower', x: 1, z: 0, level: 1, turn: 0 }],
      };
    h.studios = [s];
    h.cargo.wood = 3;
    h.cargo.metal = 2;
    const p = connect(s);
    p.wind = true;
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
    key(0, -1, false);
    key(0, -1, false);
    expect(a.node.innerHTML).toContain('低压');
    key(1);
    tickRunoff(h, { rain: 0, wind: 1 });
    key(0, 0, false);
    expect(a.node.innerHTML).toContain('畅通');
    expect(a.node.innerHTML).toContain('80 W');
    key(1);
    expect(s.rain!.delivery!.wrapped).toBe(true);
    key(1);
    expect(s.rain!.bath!.thermal!.on).toBe(true);
    key(1);
    expect(p.capacity).toBe(36000);
    key(0, -1, false);
    key(4);
    expect(p.units?.[2].kind).toBe('collector');
    expect(h.cargo.wood).toBe(0);
  } finally {
    vi.unstubAllGlobals();
  }
});
