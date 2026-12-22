import { it, expect } from 'vitest';
import { createLineTrial, createRescueTrial } from '../src/recovery/storage/deliveryTrial';
import { advanceRecovery } from '../src/recovery/sim/engine';
import { toggleRoute, dispatchBoard } from '../src/recovery/sim/distribution';
import { queueReading } from '../src/recovery/view/DispatchStrip';
import { flightReading } from '../src/recovery/view/FlightWatch';

it('follows the same virtual flight on the watch through release, takeoff, cruise and final delivery', () => {
  const s = createLineTrial();
  const order = s.homestead!.distribution!.routes[4];
  const before = JSON.stringify(s);
  expect(flightReading(s, order)).toMatchObject({ queued: true, ratio: 0, visible: false });
  expect(flightReading(s, order)?.label).toContain('5.0 s');
  expect(JSON.stringify(s)).toBe(before);
  advanceRecovery(s, dispatchBoard(s).release);
  const start = flightReading(s, order)!;
  expect(start.label).toContain('起飞');
  expect(start.from).toBe(start.at);
  toggleRoute(s, order.id);
  advanceRecovery(s, Math.floor(order.flight!.duration / 2));
  const cruise = flightReading(s, order)!;
  expect(cruise.label).toContain('巡航');
  expect(cruise.at).not.toBe(start.at);
  expect(cruise.at).not.toBe(cruise.to);
  advanceRecovery(s, order.flight!.duration - order.flight!.elapsed - 1);
  const terminal = flightReading(s, order)!;
  expect(terminal.label).toContain('进场');
  expect(terminal.at).toBe(terminal.to);
  expect(order.delivered).toBe(0);
  advanceRecovery(s, 1);
  expect(order.delivered).toBe(3);
  expect(flightReading(s, order)).toMatchObject({ label: '已暂停', ratio: 1 });
});

it('assigns each queued manifest its own projected slot, and makes no promises beyond the current wave', () => {
  const s = createRescueTrial();
  const b = dispatchBoard(s);
  const routes = s.homestead!.distribution!.routes;
  expect(b.queue.map(id => flightReading(s, routes[id-1])?.label)).toEqual([
    '候发 1 · 断料 · 约 5.0 s', '候发 2 · 补位 · 约 10.0 s',
    '候发 3 · 断料 · 约 11.5 s', '候发 4 · 补位 · 约 16.0 s',
  ]);
  expect(queueReading(b, 7).note).toContain('05 同级补位');
  expect(queueReading({ ...b, queue: [...b.queue, 9] }, 9).detail).toBe('等待下一轮');
  advanceRecovery(s, 50);
  expect(flightReading(s, routes[4])?.label).toBe('候发 1 · 补位 · 约 5.0 s');
});
