import { it, expect, vi } from 'vitest';
import { sections, alarms, execution } from '../src/recovery/world/HomeNavigator';
import { RainPanel } from '../src/recovery/world/RainPanel';
import { newHomestead } from '../src/recovery/sim/homestead';
import { outlets, branchAction } from '../src/recovery/sim/branchService';
import { preset, type StudioHouse } from '../src/recovery/sim/studio';
import { defaults } from '../src/recovery/sim/homeRules';
import { breaker } from '../src/recovery/sim/homePower';
import { toggleFilter } from '../src/recovery/sim/domestic';
import { tickRunoff } from '../src/recovery/sim/homeWater';
function setup() {
  const h = newHomestead(),
    s: StudioHouse = {
      id: 1,
      design: { ...preset(), floors: 2, width: 8, depth: 6 },
      at: { x: 45, y: 0, z: 4, turn: 1 },
      items: [
        { kind: 'sink', level: 0, x: 1, z: 0, turn: 0 },
        { kind: 'sink', level: 1, x: 1, z: 0, turn: 0 },
      ],
    };
  h.studios = [s];
  toggleFilter(s);
  s.rain!.gutter = true;
  s.rain!.plant!.solar = true;
  const tick = (n = 1) => {
    while (n--) tickRunoff(h, { rain: 1, wind: 0 });
  };
  tick(30);
  return { h, s, tick };
}
it('keeps all pages addressable and locates the actual upstairs tap after a manual closure', () => {
  vi.stubGlobal('document', { createElement: () => ({}) });
  try {
    expect(new Set(sections.flat())).toEqual(new Set(Array.from({ length: 24 }, (_, i) => i)));
    const { h, s, tick } = setup(),
      key = outlets(s)[1];
    branchAction(s, key, 'leak');
    tick(3);
    const p = new RainPanel();
    p.toggle(s);
    const click = (cmd: string) => {
      p.nav.queue(cmd);
      return p.update(h, s, 0, false);
    };
    click('alarm');
    expect(p.heading).toContain('23/24');
    expect(p.node.innerHTML).toContain('2F');
    expect(p.node.innerHTML).toContain('漏点隔离');
    for (let i = 0; i < 3; i++) click('use');
    expect(alarms(s)).toEqual([]);
    branchAction(s, key, 'clog');
    click('alarm');
    expect(click('use')).toContain('关阀');
    click('alarm');
    for (let i = 0; i < 3; i++) click('use');
    expect(alarms(s)[0].label).toContain('待开阀');
    click('alarm');
    click('use');
    expect(alarms(s)).toEqual([]);
    click('go23');
    click('star');
    click('menu');
    click('pick');
    expect(p.heading).toContain('24/24');
  } finally {
    vi.unstubAllGlobals();
  }
});
it('distinguishes a command from paid demand and names an open breaker', () => {
  const { s, tick } = setup();
  const a = { ...defaults()[1], enabled: true, active: true };
  expect(execution(s, a)).toContain('60 W · 25 mL / 步');
  breaker(s);
  tick();
  expect(execution(s, a)).toContain('断开');
  expect(execution(s, a)).not.toContain('mL');
  expect(alarms(s)[0].page).toBe(5);
});
