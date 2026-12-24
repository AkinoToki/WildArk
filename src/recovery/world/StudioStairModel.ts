import * as T from 'three';
import type { StudioDesign } from '../sim/studio';
import { hasStairs, studioStairs } from '../sim/studioStairs';
import { PaintedBatch } from './PaintedBatch';

const timber = [0xe8ac69, 0xd79859, 0xe3a569, 0xc9854d];
const walnut = 0x683d2e, oak = 0xb76a3c, steel = 0x253641, brass = 0xf4b75f;
const enamel = [0x29605c, 0x934638, 0x334868, 0x87512e];
type Point = [number, number, number];

/** Floor-local, with the same midpoint and clear landings as the two Rapier slopes. */
export function buildStairModel(d: StudioDesign, level: number) {
  const root = new T.Group();
  root.name = 'studio-stairs-' + level;
  if (!hasStairs(d) || (level !== 0 && level !== 1)) return root;
  const { lane, cx, cz, startZ, endX, innerX, innerZ, outerX, outerZ, rise, mid, side } = studioStairs(d);
  root.scale.x = side;
  const trim = enamel[d.palette];
  const b = new PaintedBatch(), light = new PaintedBatch();
  const half = lane / 2;
  function mount(batch: PaintedBatch, name: string, lit = false) {
    const mesh = new T.Mesh(batch.bake(), lit
      ? new T.MeshBasicMaterial({ vertexColors: true, toneMapped: false })
      : new T.MeshStandardMaterial({ vertexColors: true, roughness: .78 }));
    mesh.name = name;
    mesh.castShadow = mesh.receiveShadow = !lit;
    root.add(mesh);
  }

  // The newels double as warm marker lamps at each end of the route.
  function marker(x: number, z: number) {
    b.add('box', trim, x, .45, z, .104, .9, .104);
    b.add('box', steel, x, .1, z, .144, .2, .144);
    b.add('box', brass, x, .223, z, .127, .047, .127);
    b.add('box', walnut, x, .91, z, .172, .056, .172);
    if (d.lamps) {
      light.add('hex', 0xffdf8e, x, 1.021, z, .134, .18, .134);
      b.add('hex', brass, x, 1.113, z, .164, .028, .164);
      b.add('spire', steel, x, 1.171, z, .192, .101, .192);
    } else b.add('box', brass, x, .952, z, .14, .035, .14);
  }

  // Both runs use the local -Z axis. Rotate the upper flight by 90°.
  function flight(upper: boolean) {
    const run = upper ? innerX - endX : startZ - innerZ;
    const climb = upper ? rise - mid : mid;
    const base = (upper ? mid : 0) - level * rise;
    const yaw = upper ? Math.PI / 2 : 0;
    const point = (x: number, y: number, t: number): Point =>
      upper ? [innerX - t, base + y, cz - x] : [cx + x, base + y, startZ - t];
    // Keep each nosing within half a riser of the character's foot plane.
    const count = Math.max(Math.ceil(climb / .183), Math.round(run / .34));
    const step = run / count, height = climb / count;
    const first = level ? Math.max(0, count - Math.floor(1.21 / height)) : 0;
    for (let i = first; i < count; i++) {
      const t = (i + .5) * step, y = (i + .5) * height;
      const wood = timber[(i + d.seed) % timber.length];
      b.add('box', wood, ...point(0, y - .026, t), lane, .052, step - .003, yaw);
      b.add('box', i === 0 || i === count - 1 ? brass : 0xffd597,
        ...point(0, y - .015, i * step + .013), lane, .031, .029, yaw);
      const drop = i ? height : height / 2;
      b.add('box', walnut, ...point(0, y - drop / 2, i * step + .03), lane - .052, drop, .036, yaw);
      for (const side of [-1, 1])
        b.add('hex', steel, ...point(side * (half - .107), y, t), .031, .005, .031);
    }
    b.add('box', walnut, ...point(0, climb - height / 4, run - .012), lane, height / 2, .024, yaw);

    const start = first * step;
    const slope = climb / run;
    for (const side of [-1, 1]) {
      const x = side * (half - .065);
      const foot = upper ? start : .18 / slope;
      b.limb(point(x, foot * slope - .126, foot), point(x, climb - .126, run), .134, trim, 'box');
    }
    if (level) return;
    const detached = upper ? d.stairForward : d.stairInset;
    const posts = Math.ceil(run / .62);
    for (const rail of detached ? [-half + .045, half - .045] : [-half + .045]) {
      for (let i = 1; i < posts; i++) {
        const t = run * i / posts;
        b.add('box', trim, ...point(rail, t * slope + .37, t), .048, .97, .048);
        b.add('box', brass, ...point(rail, t * slope + .756, t), .058, .06, .058);
      }
      for (const [y, size, color] of [[.365, .034, trim], [.843, .084, oak]]) {
        b.limb(point(rail, y, 0), point(rail, y + climb, run), size, color, 'box');
      }
      if (rail > 0) {
        // Continue along the now-exposed outer edge of the level turn.
        for (const t of [0, run, run + lane / 2, run + lane - .045])
          b.add('box', trim, ...point(rail, (t ? climb : 0) + .43, t), .061, .86, .061);
        for (const [y, size, color] of [[.365, .034, trim], [.843, .084, oak]]) {
          b.limb(point(rail, y + climb, run), point(rail, y + climb, run + lane - .045), size, color, 'box');
        }
      }
    }
  }

  if (level === 0) {
    flight(false);
    flight(true);
    b.add('box', steel, cx, mid - .135, cz, lane, .14, lane);
    for (let j = 0; j < 5; j++) {
      b.add('box', timber[j % 4], cx, mid - .035, cz + (j - 2) * lane / 5, lane, .07, lane / 5 - .005);
    }
    for (const x of [innerX + .06, cx + half - .06]) {
      for (const z of [innerZ - .06, cz - half + .06]) {
        b.add('box', trim, x, mid / 2 - .055, z, .104, mid - .11, .104);
        b.add('box', steel, x, .085, z, .124, .17, .124);
      }
    }
    b.add('box', trim, innerX + .045, mid + .44, innerZ - .045, .098, .9, .098);
    b.add('box', brass, innerX + .045, mid + .908, innerZ - .045, .122, .049, .122);
    b.add('box', trim, endX + .04, rise + .355, innerZ - .045, .08, .99, .08);
    marker(innerX + .045, startZ - .05);
  } else {
    flight(true);
    // In the isolated upper diorama the lower storey is absent. Recess a
    // dark timber liner behind the top steps to keep the canvas out of view.
    const well = (left: number, right: number, back: number, front: number) => {
      const w = right - left, z = (front + back) / 2;
      b.add('box', 0x332630, (left + right) / 2, -1.345, z, w, .04, front - back);
      for (const edge of [left, right])
        b.add('box', walnut, edge, -.665, z, .04, 1.33, front - back);
    };
    well(endX, outerX, outerZ, innerZ);
    well(innerX, outerX, innerZ, startZ);
    for (const [left, right, z] of [[endX, outerX, outerZ], [endX, innerX, innerZ], [innerX, outerX, startZ]])
      b.add('box', 0x493337, (left + right) / 2, -.665, z, right - left, 1.33, .04);
    mount(b, 'stair-descent');
    // Extend the balustrade wherever the walls no longer guard the opening.
    const path = [[endX, innerZ], [innerX, innerZ], [innerX, startZ], [cx + half, startZ]];
    if (d.stairInset || d.stairForward) path.push([cx + half, cz - half]);
    if (d.stairForward) path.push([endX, cz - half]);
    for (let i = 1; i < path.length; i++) {
      const [x, z] = path[i - 1], [u, v] = path[i];
      const n = Math.ceil(Math.hypot(x - u, z - v) / .65);
      for (let j = i === 1 ? 1 : 0; j < n; j++) {
        const px = x + (u - x) * j / n, pz = z + (v - z) * j / n;
        b.add('box', trim, px, .44, pz, .057, .88, .057);
        b.add('box', brass, px, .776, pz, .066, .055, .066);
      }
      for (const [y, size, color] of [[.053, .107, walnut], [.423, .046, trim], [.866, .089, oak]]) {
        b.limb([x, y, z], [u, y, v], size, color, 'box');
      }
    }
    const [lastX, lastZ] = path[path.length - 1];
    b.add('box', trim, lastX, .44, lastZ, .069, .88, .069);
    marker(endX, innerZ);
  }
  mount(b, 'stair-frame');
  if (d.lamps) mount(light, 'stair-marker', true);
  return root;
}
