import { fitOutlet, outletAt } from '../src/recovery/sim/plumbing';
import { it, expect } from 'vitest';
import { newHomestead, tickHomestead } from '../src/recovery/sim/homestead';
import { preset, type StudioHouse } from '../src/recovery/sim/studio';
import { controls, validRunoff, remapWater } from '../src/recovery/sim/homeWater';
import { grates, flow, levelWater, plumbing } from '../src/recovery/sim/plumbing';
import { floorTotal } from '../src/recovery/sim/floorWater';
function setup() {
  const h = newHomestead(),
    s: StudioHouse = {
      id: 1,
      at: { x: 45, y: 0.18, z: 4, turn: 1 },
      design: { ...preset(), width: 7, depth: 5, windows: 2, floors: 2 },
      stairs: 1,
      items: [],
    };
  h.studios = [s];
  const r = controls(s),
    ports = grates(s),
    upper = ports.find((g) => g.level === 1)!;
  return { h, s, r, ports, key: upper.pools[0] };
}
it('leaks from a single upstairs window, replays a mid-leak save and checks every water step', () => {
  const { h, s, r, key } = setup();
  r.modes[key] = 'open';
  for (let i = 0; i < 200; i++) {
    tickHomestead(h, true, true);
    expect(validRunoff(h, 0)).toBe(true);
  }
  expect(levelWater(s, 0)).toBeGreaterThan(0);
  expect(flow(s)?.drops.length).toBeGreaterThan(0);
  const copy = structuredClone(h);
  for (const t of [h, copy]) {
    const room = t.studios![0],
      rain = room.rain!;
    rain.branches = ['tank', 'tank'];
    rain.modes[key] = 'closed';
    for (let i = 0; i < 120; i++) {
      tickHomestead(t);
      expect(validRunoff(t, 0)).toBe(true);
    }
    expect(rain.tankMl).toBeGreaterThan(0);
  }
  expect(h).toEqual(copy);
});
it('retains water when full downstairs, transfers without new credit when space opens', () => {
  const { h, s, r } = setup();
  r.film = { '1:0:0': 70, '0:0:0': 80 };
  const b = { input: 150, overflow: 0, drained: 0, dried: 0, watered: 0 };
  h.ledger.rain = b;
  h.ledger.collectedMl = 150;
  expect(plumbing(s, b)).toBe(0);
  r.film['0:0:0']--;
  b.dried++;
  expect(plumbing(s, b)).toBe(1);
  expect(r.film).toEqual({ '1:0:0': 69, '0:0:0': 80 });
  expect(validRunoff(h, 0)).toBe(true);
});
it('enforces branch isolation and shared stack capacity even with a nearly full tank', () => {
  const { s, ports, r } = setup();
  r.branches = ['tank', 'out'];
  expect(ports.filter((x) => x.level === 1).length).toBeGreaterThanOrEqual(2);
  for (const g of ports) r.pools[g.pools[0]] = 100;
  const initial = floorTotal(r),
    b = { input: initial + 5999, overflow: 0, drained: 0, dried: 0, watered: 0 };
  r.tankMl = 5999;
  plumbing(s, b);
  expect(flow(s)?.pipe).toEqual([12, 12]);
  expect(r.tankMl).toBe(6000);
  expect(b.drained).toBe(23);
  r.branches[0] = 'off';
  plumbing(s, b);
  expect(flow(s)?.pipe[0]).toBe(0);
  expect(floorTotal(r) + b.drained + r.tankMl).toBe(b.input);
});
it('does not pump across a sealed divider and rejects bad valve settings', () => {
  const { h, s, r } = setup();
  s.design = {
    ...s.design,
    dividers: [{ level: 0, door: false, a: { x: -2, z: -2.5 }, b: { x: -2, z: 2.5 } }],
  };
  r.branches = ['out', 'off'];
  r.film = { '0:-3:0': 15 };
  const b = { input: 15, overflow: 0, drained: 0, dried: 0, watered: 0 };
  plumbing(s, b);
  expect(b.drained).toBe(0);
  delete r.film;
  r.branches = ['out'];
  expect(validRunoff(h, 0)).toBe(false);
  remapWater(h, s, { ...s.design, floors: 1 });
  s.design = { ...s.design, floors: 1 };
  expect(validRunoff(h, 0)).toBe(true);
  r.branches = ['bad' as 'off'];
  expect(validRunoff(h, 0)).toBe(false);
});
it('adds a local branch beyond the existing grate, removes it, and rejects duplicate and off-floor placements', () => {
  const { s, h, r } = setup();
  const p = { x: 1, z: 1, level: 0 };
  expect(outletAt(s, p)?.mode).toBe('加装');
  r.branches = ['tank', 'off'];
  r.film = { '0:2:2': 18 };
  const b = { input: 18, dried: 0, overflow: 0, watered: 0, drained: 0 };
  h.ledger.rain = b;
  h.ledger.collectedMl = 18;
  plumbing(s, b);
  expect(r.tankMl).toBe(0);
  expect(fitOutlet(s, p)).toContain('已加装');
  plumbing(s, b);
  expect(r.tankMl).toBe(8);
  expect(validRunoff(h, 0)).toBe(true);
  const saved = structuredClone(h);
  expect(fitOutlet(s, p)).toContain('拆除');
  plumbing(s, b);
  expect(r.tankMl).toBe(8);
  expect(fitOutlet(s, { ...p, x: 12 })).toContain('地面');
  const extra = saved.studios![0].rain!.outlets!;
  extra.push(extra[0]);
  expect(validRunoff(saved, 0)).toBe(false);
  extra[1] = '1:90:50';
  expect(validRunoff(saved, 0)).toBe(false);
});
it('limits custom outlets independently by floor and filters the removed floor on remodel', () => {
  const { s, r, h } = setup();
  for (const level of [0, 1]) for (const x of [-1, -0.5, 0, 0.5, 1]) fitOutlet(s, { level, x, z: 1 });
  expect(r.outlets?.length).toBe(8);
  expect(validRunoff(h, 0)).toBe(true);
  const next = { ...s.design, floors: 1 as const };
  remapWater(h, s, next);
  s.design = next;
  expect(r.outlets?.length).toBe(4);
  expect(validRunoff(h, 0)).toBe(true);
});
