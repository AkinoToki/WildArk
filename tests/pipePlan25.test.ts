import { it, expect } from 'vitest';
import { preset, type StudioHouse } from '../src/recovery/sim/studio';
import { controls } from '../src/recovery/sim/homeWater';
import { plumbing } from '../src/recovery/sim/plumbing';
import { layPipe, pathToStack, switchPipes, validPipes, trimPipes } from '../src/recovery/sim/pipePlan';
function fixture() {
  const s: StudioHouse = {
    id: 1,
    at: { x: 45, y: 0.18, z: 4, turn: 1 },
    design: { ...preset(), width: 7, depth: 5 },
    items: [],
  };
  const r = controls(s);
  r.branches = ['tank'];
  r.film = { '0:0:0': 70 };
  const b = { input: 70, overflow: 0, drained: 0, dried: 0, watered: 0 };
  switchPipes(s, 0);
  layPipe(s, '0:0:0', 'inlet');
  layPipe(s, '0:2:0', 'stack');
  return { s, r, b };
}
it('meters routed intake only through an unbroken open branch and preserves all tokens', () => {
  const { s, r, b } = fixture();
  plumbing(s, b);
  expect(r.tankMl).toBe(0);
  for (const [tool, n] of [
    ['valve', 8],
    ['valve', 8],
    ['filter', 12],
    ['erase', 12],
    ['pipe', 20],
  ] as const) {
    layPipe(s, '0:1:0', tool);
    plumbing(s, b);
    expect(r.tankMl).toBe(n);
    expect(r.tankMl + r.film!['0:0:0']).toBe(70);
  }
});
it('bypasses a closed or saturated segment via a loop and never crosses a sealed partition', () => {
  const { s, r } = fixture();
  for (const i of [0, 1, 2]) layPipe(s, '0:' + i + ':1', 'pipe');
  layPipe(s, '0:1:0', 'pipe');
  const net = r.pipes!;
  const route = () => pathToStack(s.design, net, '0:0:0', new Map([['0:1:0', 12]]));
  expect(route()?.path.length).toBe(5);
  s.design = {
    ...s.design,
    dividers: [{ level: 0, door: false, a: { x: 0.25, z: -2.5 }, b: { x: 0.25, z: 2.5 } }],
  };
  expect(route()).toBeUndefined();
});
it('rejects invalid plans, keeps dormant designs and prunes outside cells', () => {
  const { s, r } = fixture();
  switchPipes(s, 0);
  expect(validPipes(s)).toBe(true);
  expect(r.pipes!.tiles['0:0:0']).toBe('inlet');
  r.pipes!.tiles['1:0:0'] = 'pipe';
  expect(validPipes(s)).toBe(false);
  trimPipes(r, s.design);
  expect(validPipes(s)).toBe(true);
  r.pipes!.tiles['0:0:0'] = 'fake' as 'pipe';
  expect(validPipes(s)).toBe(false);
});
