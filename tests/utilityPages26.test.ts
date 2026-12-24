import { it, expect, vi } from 'vitest';
import * as T from 'three';
import { RainPanel } from '../src/recovery/world/RainPanel';
import { roomPlant, rooftop } from '../src/recovery/world/HousePlant';
import { buildFurniture } from '../src/recovery/world/StudioInterior';
import { disposeYardParts } from '../src/recovery/world/YardFinish';
import { preset, type StudioHouse } from '../src/recovery/sim/studio';
import { newHomestead } from '../src/recovery/sim/homestead';
import { tickRunoff } from '../src/recovery/sim/homeWater';
it('routes all four utility pages with keyboard navigation and displays the energy equipment', () => {
  vi.stubGlobal('document', { createElement: () => ({ innerHTML: '', hidden: false }) });
  const shell = new T.Group(),
    room = new T.Group();
  try {
    const h = newHomestead(),
      s: StudioHouse = {
        id: 1,
        at: { x: 45, y: 0, z: 4, turn: 1 },
        design: { ...preset(), width: 7, depth: 5 },
        items: [],
      };
    h.studios = [s];
    const panel = new RainPanel();
    panel.toggle(s);
    const move = (dx = 0, dy = 0, f = true) => panel.update(h, s, dx, f, dy, { level: 0, x: 0, z: 0 });
    for (let i = 0; i < 14; i++) move(0, -1, false);
    move(1);
    expect(s.rain?.air?.[0].condition).toBe('auto');
    move(0, -1);
    expect(s.rain?.bath?.purify).toBe(true);
    move(0, -1);
    move(1);
    tickRunoff(h, { rain: 0, wind: 1 });
    const update = rooftop(shell, s, new Set());
    update(0.1, 1);
    expect(shell.getObjectByName('风轮')!.rotation.z).toBeLessThan(0);
    expect(shell.getObjectByName('屋顶光伏')!.visible).toBe(true);
    move(0, -1, false);
    move(1);
    move(1);
    move();
    panel.toggle(s);
    move(2);
    move(1);
    expect(panel.node.innerHTML).toContain('接通插座 1');
    roomPlant(room, s, 0)(0.1);
    expect(room.getObjectByName('地面配电')).toBeDefined();
  } finally {
    vi.unstubAllGlobals();
    disposeYardParts(shell, room);
  }
});
it('builds each sanitary fixture with a distinct solid model', () => {
  for (const k of ['sink', 'wc', 'shower'] as const) {
    const piece = buildFurniture(k);
    expect(new T.Box3().setFromObject(piece).max.y).toBeGreaterThan(k === 'wc' ? 0.8 : k === 'sink' ? 1 : 2);
    disposeYardParts(piece);
  }
});
