import { describe, expect, it } from 'vitest';
import { chartBounds } from '../src/recovery/sim/airway';
import type { NetworkPort, Waypoint } from '../src/recovery/sim/distributionTypes';
import {
  editWaypoints,
  flightLabels,
  networkProjection,
  portLabels,
  waypointLabels,
  type NetworkMapOptions,
} from '../src/recovery/view/NetworkMap';

const port = (id: string, name: string, x: number, z: number, kind: NetworkPort['kind'] = 'store'): NetworkPort => ({
  id,
  name,
  at: { x, y: 0, z },
  kind,
  stock: {},
});
const ports = [
  port('depot', '07 检修院', 53.48, 1.32),
  port('post:shore', '寒湖种子库', -9, 5),
  port('post:street', '旧城暖窗', 110, 24),
  port('post:cloud', '逐云采样站', 166, -20),
  port('mill:1:1', '北线 · 破碎机 X2 Z2', 39.5, -10.5, 'mill'),
  port('out:8:1', '北线 · 成品仓 X9 Z2', 46.5, -10.5, 'output'),
  port('mill:1:9', '南线 · 破碎机 X2 Z10', 39.5, -2.5, 'mill'),
  port('out:8:9', '南线 · 成品仓 X9 Z10', 46.5, -2.5, 'output'),
];
const options: NetworkMapOptions = {
  ports,
  feet: ports[0].at,
  routes: [],
  selectedPort: 'depot',
  editing: true,
  plan: { from: 'out:8:9', to: 'depot', item: 'brick', via: [], reserve: 0, batch: 4, target: 10, repeat: true },
  onVia() {},
  onPort() {},
};

describe('north-up logistics chart', () => {
  it.each([
    [760, 309],
    [290, 152],
    [940, 243],
  ])('round-trips the chart at %i × %i with the same scale in both axes', (w, h) => {
    const chart = networkProjection(w, h, 'world');
    const { minX, maxX, minZ, maxZ } = chartBounds;
    const north = { x: minX, z: minZ },
      south = { x: maxX, z: maxZ };
    for (const point of [north, south, { x: 19, z: -33 }]) {
      const screen = chart.project(point);
      expect(chart.visible(screen, 12)).toBe(true);
      expect(chart.unproject(screen)).toEqual(point);
    }
    const start = chart.project(north),
      end = chart.project(south);
    expect((end.x - start.x) / (maxX - minX)).toBeCloseTo((end.y - start.y) / (maxZ - minZ));
    expect(end.y).toBeGreaterThan(start.y);
    expect(chart.inBounds({ x: 0, y: 0 })).toBe(false);
    expect(chart.unproject({ x: 0, y: 0 })).toEqual(north);
  });

  it('focuses outlying stores and snaps to integer world metres through the zoom transform', () => {
    const cloud = ports[3].at;
    const focus = networkProjection(600, 312, 'port', cloud);
    expect(focus.project(cloud)).toEqual({ x: 300, y: 156 });
    expect(focus.unproject({ x: 300 + 1.6 * focus.scale, y: 156 - 0.7 * focus.scale })).toEqual({ x: 168, z: -21 });
    expect(focus.visible(focus.project(ports[0].at))).toBe(false);
  });

  it.each([
    [760, 309],
    [290, 152],
  ])('labels all four nearby industrial sockets at %i × %i without moving pins', (w, h) => {
    const detail = networkProjection(w, h, 'yard');
    const result = portLabels(options, detail, [detail.project(options.feet)]);
    expect(result).toHaveLength(5);
    expect(result.find((p) => p.role === '发')?.port.id).toBe('out:8:9');
    expect(result.find((p) => p.role === '收')?.port.id).toBe('depot');
    const labels = result.map(({ port, point, label }) => {
      expect(point).toEqual(detail.project(port.at));
      expect(label).toBeDefined();
      const { x, y, w, h } = label!;
      expect(detail.visible({ x, y })).toBe(true);
      expect(detail.visible({ x: x + w, y: y + h })).toBe(true);
      return label!;
    });
    for (const [i, a] of labels.entries())
      for (const b of labels.slice(i + 1)) {
        expect(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y).toBe(true);
      }
  });

  it('separates consecutive waypoint numbers at a busy station without altering route vertices', () => {
    const chart = networkProjection(760, 309, 'world');
    const via = [
      { x: 53, z: 1 },
      { x: 54, z: 1 },
      { x: 55, z: 1 },
    ].map(chart.project);
    const original = structuredClone(via);
    const labels = waypointLabels(chart, via, ports);
    expect(via).toEqual(original);
    for (const [i, a] of labels.entries())
      for (const b of labels.slice(i + 1)) {
        expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThanOrEqual(23);
      }
  });

  it('edits up to three vertices in order without mutating the saved plan', () => {
    const via: Waypoint[] = [
      { x: 0, z: 0 },
      { x: 20, z: 14 },
    ];
    const third = editWaypoints(via, 2, { x: 130, z: 22 });
    const moved = editWaypoints(third, 1, { x: 44, z: 33 });
    expect(moved).toEqual([
      { x: 0, z: 0 },
      { x: 44, z: 33 },
      { x: 130, z: 22 },
    ]);
    expect(editWaypoints(third, 3, { x: 12, z: 13 })).toEqual(third);
    expect(editWaypoints(third, 1)).toEqual([
      { x: 0, z: 0 },
      { x: 130, z: 22 },
    ]);
    expect(via).toEqual([
      { x: 0, z: 0 },
      { x: 20, z: 14 },
    ]);
  });
});

it('fits all suppliers, the receiver and detours while retaining metre-accurate inverse projection', () => {
  const points = [{ x: -9, z: 5 }, { x: 166, z: -20 }, { x: 54, z: -30 }, { x: 110, z: 24 }];
  const frame = networkProjection(460, 216, 'route', undefined, points);
  for (const p of points) {
    expect(frame.visible(frame.project(p), 12)).toBe(true);
    expect(frame.unproject(frame.project(p))).toEqual(p);
  }
  expect(networkProjection(400, 210, 'route').zoom).toBe('world');
  const labels = portLabels({ ...options, plan: { ...options.plan, auto: {
    sources: ['out:8:9', 'post:shore'], low: 3, strategy: 'near', urgent: false,
  } } }, frame, []);
  expect(labels.find((l) => l.port.id === 'post:shore')?.role).toBe('供');
  expect(labels.find((l) => l.port.id === 'depot')?.role).toBe('收');
});

describe('flight tabs at shared berths', () => {
  it.each([[812, 296, 400, 135], [290, 152, 94, 80], [313, 147, 9, 10], [320, 165, 310, 151]])(
    'keeps all four clickable IDs clear at %i × %i near %i,%i', (w,h,x,y) => {
      const frame = networkProjection(w,h,'world');
      const flights = [7, 9, 123, 18].map(id => ({id, pt: {x,y}}));
      const blocked = [{x: x + 35, y: y - 2}, {x: x - 20, y: y + 14}];
      const tags = flightLabels(frame, flights, blocked);
      expect(tags.size).toBe(4);
      expect(tags.get(123)!.w).toBeGreaterThan(tags.get(7)!.w);
      const boxes = [...tags.values()];
      for (const [i,a] of boxes.entries()) {
        expect(a.x >= 0 && a.y >= 0 && a.x + a.w <= w && a.y + a.h <= h).toBe(true);
        for (const b of boxes.slice(i+1))
          expect(b.x >= a.x+a.w || a.x >= b.x+b.w || b.y >= a.y+a.h || a.y >= b.y+b.h).toBe(true);
        for (const m of [...blocked, {x,y}])
          expect(m.x + 11 < a.x || m.x - 11 > a.x + a.w || m.y + 11 < a.y || m.y - 11 > a.y + a.h).toBe(true);
      }
      expect(flights.every(f => f.pt.x === x && f.pt.y === y)).toBe(true);
      const docks = portLabels(options, frame, blocked, boxes);
      for (const {label: a} of docks) if (a) for (const b of boxes)
        expect(b.x >= a.x+a.w || a.x >= b.x+b.w || b.y >= a.y+a.h || a.y >= b.y+b.h).toBe(true);
    });
});
