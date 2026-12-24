import { RainShelter, RoofPatch, type SitePoint } from '../../physics/RainShelter';
import { builtTiles, span, levelHeight } from '../sim/architecture';
import type { HomesteadState, Location } from '../sim/homestead';
import { decks } from '../sim/upperPlan';
import { dimensions, route } from './StudioExterior';

const box = (w: number, d: number, x = 0, z = 0) => [
  { x: x + w / 2, z: z + d / 2 },
  { x: x - w / 2, z: z + d / 2 },
  { x: x - w / 2, z: z - d / 2 },
  { x: x + w / 2, z: z - d / 2 },
];
// World-space roof planes are independent of invisible walls and cutaway ceilings.
export function houseRain(h: HomesteadState) {
  const result = new RainShelter();
  let seed = 183;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  function add(
    at: Location,
    points: SitePoint[],
    base: number,
    rise = 0,
    run = 1,
    shed = false,
    edges?: number[],
  ) {
    const a = (at.turn * Math.PI) / 2,
      c = Math.round(Math.cos(a)),
      s = Math.round(Math.sin(a));
    const corners = points.map((p) => ({ x: at.x + c * p.x + s * p.z, z: at.z + c * p.z - s * p.x }));
    const roof = new RoofPatch(corners, (x, z) => {
      const t = ((x - at.x) * c - (z - at.z) * s) / run;
      return at.y + base + rise * (shed ? (1 - t) / 2 : 1 - Math.abs(t));
    });
    result.roofs.push(roof);
    const area = corners.reduce((sum, p, i) => {
      const q = corners[(i + 1) % corners.length];
      return sum + p.x * q.z - q.x * p.z;
    }, 0);
    corners.forEach((p, i) => {
      if (edges && !edges.includes(i)) return;
      const q = corners[(i + 1) % corners.length],
        dx = q.x - p.x,
        dz = q.z - p.z,
        len = Math.hypot(dx, dz);
      const n = Math.floor(len / 0.39);
      for (let j = 0; j < n; j++) {
        const t = (j + 0.23 + 0.54 * random()) / n,
          side = (Math.sign(area) * 0.065) / len;
        const x = p.x + t * dx + side * dz,
          z = p.z + t * dz - side * dx;
        result.drops.push({ x, z, y: roof.height(x, z) - 0.09, floor: at.y + 0.03, seed: random() });
      }
    });
  }
  for (const { design: d, at } of h.studios ?? []) {
    if (d.kind === 'fence') continue;
    if (d.kind === 'gallery') {
      for (const b of route(d).bays) {
        const left = b.x - b.dx / 2,
          right = b.x + b.dx / 2,
          z = b.z - b.dz / 2,
          end = b.z + b.dz / 2;
        add(
          at,
          [
            { x: right, z: end + 1.22 },
            { x: left, z: z + 1.22 },
            { x: left, z: z - 1.22 },
            { x: right, z: end - 1.22 },
          ],
          2.96,
          0,
          1,
          false,
          [0, 2],
        );
      }
      continue;
    }
    const { h: height, run, rise } = dimensions(d);
    if (d.outline && d.roof === 'flat') {
      add(at, d.upperOutline ?? d.outline, height);
      if (d.upperOutline) {
        add(at, d.outline, 3);
        for (const deck of decks(d)) add(at, box(deck.w, deck.d, deck.x, deck.z), 3);
      }
    } else {
      add(
        at,
        box(2 * run, d.depth + 0.35),
        height + 0.15,
        rise,
        run,
        d.roof === 'shed',
        d.roof === 'shed' ? [3] : rise ? [1, 3] : undefined,
      );
      if (d.awning && !d.outline)
        add(at, box(Math.min(d.width - 0.4, 2.38), 0.45, 0, d.depth / 2 + 0.22), 2.75, 0, 1, false, [0]);
    }
  }
  for (const p of h.pieces)
    if (p.kind === 'shelter' && p.at) add(p.at, box(3.8, 3), 2.46, 0.88, 1.9, false, [1, 3]);
  for (const t of builtTiles(h))
    for (const [i, l] of [t, t.upper].entries()) {
      if (!l?.roof) continue;
      const pitched = l.roof === 'roof';
      add(
        { ...t.at, turn: l.ridge },
        box(span, span),
        0.16 + (i + 1) * levelHeight,
        pitched ? 1 : 0,
        span / 2,
        false,
        pitched ? [1, 3] : undefined,
      );
    }
  // Suppress internal seams. Upper drops stop on exposed lower caps and decks.
  for (let i = result.drops.length - 1; i >= 0; i--) {
    const p = result.drops[i],
      y = result.top(p.x, p.z);
    if (y >= p.y - 0.12) result.drops.splice(i, 1);
    else p.floor = Math.max(p.floor, y + 0.025);
  }
  return result;
}
