import {dimensions,chimney,turbine,tower} from '../sim/roofShape';
export {dimensions} from '../sim/roofShape';
import {polygonExterior, polygonSolids, dividerSolids} from './PlanModel';
import { entryFrame } from '../sim/floorPlan';
import { frontRange } from '../sim/openings';
import { hasStairs, studioStairs, upperPanels, studioFloor, upperFloor } from '../sim/studioStairs';
import * as T from 'three';
import type { StudioDesign } from '../sim/studio';
import { PaintedBatch } from './PaintedBatch';

export interface ExteriorSolid {
  convex?: number[];
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  d: number;
  yaw?: number;
  roll?: number;
}

const sides = [-1, 1];
const palettes = [
  [0x1e5257, 0x327974, 0x61aca0, 0xe9d7af],
  [0x793934, 0xbc5139, 0xeb8962, 0xf2dfbd],
  [0x263959, 0x445c88, 0x7899bd, 0xd5d8cc],
  [0x8e5024, 0xce832a, 0xf2b853, 0xffe3ab],
];
const ink = 0x1e303a,
  dark = 0x553529,
  wood = 0x99603f,
  honey = 0xd59a56;
const gold = 0xf5bc58,
  brass = 0xbd7735,
  cream = 0xffe7ac,
  amber = 0xffcc65;
const stone = [0x7e7567, 0x92816d, 0xa8967b, 0x726a60];
const pi = Math.PI;
const wedge = (peak: number) =>
  new T.ExtrudeGeometry(new T.Shape().moveTo(-0.5, 0).lineTo(0.5, 0).lineTo(peak, 1).closePath(), {
    depth: 1,
    bevelEnabled: false,
  }).translate(0, 0, -0.5);
const gable = wedge(0),
  shed = wedge(-0.5);
const cap = new T.CylinderGeometry(0.075, 0.5, 1, 8);
const octagon = new T.CylinderGeometry(0.5, 0.5, 1, 8);
type Shape = Parameters<PaintedBatch['add']>[0];

/** Hermite tangents use a harmonic mean, and vanish at extrema. A segment
 * cannot overshoot its two knots, so the same envelope covers curved paths. */
export function studioPathZ(d: StudioDesign, x: number): number {
  const p = d.path;
  const t = T.MathUtils.clamp(x / d.width + 0.5, 0, 1) * 4;
  if (!p) return d.bend * (1 - Math.abs(t / 2 - 1));
  const i = Math.min(3, Math.floor(t));
  const u = t - i;
  if (!d.smooth) return T.MathUtils.lerp(p[i], p[i + 1], u);
  const slope = (j: number) => {
    if (j === 0) return p[1] - p[0];
    if (j === 4) return p[4] - p[3];
    const a = p[j] - p[j - 1],
      b = p[j + 1] - p[j];
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  };
  return (
    T.MathUtils.lerp(p[i], p[i + 1], u * u * (3 - 2 * u)) +
    u * (1 - u) * ((1 - u) * slope(i) - u * slope(i + 1))
  );
}

export function route(d: StudioDesign) {
  const at = (x: number) => ({ x, z: studioPathZ(d, x) });
  const curved = !!d.path && d.smooth;
  const posts = [at(-d.width / 2)];
  const pieces = d.path ? 4 : 2;
  const samples = curved ? 12 : 1;
  // Arc-length parameterization keeps the light and post spacing uniform even
  // when a player pushes control points to opposite sides of the plot.
  for (let k = 0; k < pieces; k++) {
    const points = Array.from({ length: samples + 1 }, (_, i) =>
      at(d.width * ((k + i / samples) / pieces - 0.5)),
    );
    const distances = [0];
    for (let j = 1; j < points.length; j++) {
      const a = points[j - 1],
        b = points[j];
      distances.push(distances[j - 1] + Math.hypot(b.x - a.x, b.z - a.z));
    }
    const length = distances[samples];
    const count = Math.ceil(length / d.spacing);
    for (let j = 1; j < count; j++) {
      const target = (j * length) / count;
      const end = distances.findIndex((v) => v >= target);
      const t = (target - distances[end - 1]) / (distances[end] - distances[end - 1]);
      posts.push(at(T.MathUtils.lerp(points[end - 1].x, points[end].x, t)));
    }
    posts.push(points[samples]);
  }
  const bays = posts.slice(1).flatMap((to, i) => {
    const from = posts[i];
    const n = curved ? Math.max(2, Math.ceil((to.x - from.x) / 0.35)) : 1;
    return Array.from({ length: n }, (_, j) => {
      const a = at(T.MathUtils.lerp(from.x, to.x, j / n));
      const b = at(T.MathUtils.lerp(from.x, to.x, (j + 1) / n));
      const dx = b.x - a.x,
        dz = b.z - a.z;
      return {
        x: (a.x + b.x) / 2,
        z: (a.z + b.z) / 2,
        dx,
        dz,
        length: Math.hypot(dx, dz),
        yaw: -Math.atan2(dz, dx),
        accent: j === Math.floor(n / 2),
      };
    });
  });
  return { posts, bays };
}
function roofPanels(d: StudioDesign): ExteriorSolid[] {
  const { h, run, rise, pitch } = dimensions(d);
  const split = d.roof === 'gable';
  return (split ? sides : [1]).map((s) => ({
    x: split ? (s * run) / 2 : 0,
    y: h + 0.09 + rise / 2,
    z: 0,
    w: Math.hypot(split ? run : 2 * run, rise),
    h: 0.14,
    d: d.depth + 0.35,
    roll: -s * pitch,
  }));
}

export function exteriorSolids(d: StudioDesign): ExteriorSolid[] {
  if (d.kind === 'fence' || d.kind === 'gallery') {
    const { posts, bays } = route(d);
    if (d.kind === 'fence') {
      return bays.map(({ x, z, length, yaw }) => ({
        x,
        y: 0.59,
        z,
        w: length + 0.1,
        h: 1.18,
        d: 0.18,
        yaw,
      }));
    }
    // The canopy is sheared to follow the line. Short strips approximate the
    // oblique footprint without a collidable wall across the passage.
    const out = posts.flatMap(({ x, z }) =>
      sides.map((s) => ({
        x,
        y: 1.32,
        z: z + s * 0.95,
        w: 0.22,
        h: 2.64,
        d: 0.22,
      })),
    );
    for (const b of bays) {
      const n = Math.max(1, Math.ceil(Math.abs(b.dz) / 0.38));
      for (let i = 0; i < n; i++) {
        const t = (i + 0.5) / n - 0.5;
        out.push({ x: b.x + t * b.dx, y: 2.9, z: b.z + t * b.dz, w: b.dx / n, h: 0.52, d: 2.4 });
      }
    }
    return out;
  }
  const { h } = dimensions(d);
  const result = [{ x: 0, y: h / 2, z: 0, w: d.width - 0.16, h, d: d.depth - 0.16 }, ...roofPanels(d)];
  result.push(d.kind === 'lodge' ? tower(d) : chimney(d));
  if (d.kind === 'atelier') result.push(turbine(d));
  return result;
}

const doorHalf = 0.75;
const doorHeight = 2.55;
const wallThickness = 0.18;

/** The closed-door blocker is mounted separately, so opening it never replaces
 * the walls or invalidates contacts with them. Forward is local +Z. */
export function walkableDoor(d: StudioDesign): ExteriorSolid {
  const door=entryFrame(d);
  return { ...door.point(0,-.17), ...(door.yaw ? {yaw:door.yaw} : {}), y: doorHeight / 2, w: doorHalf * 2, h: doorHeight, d: wallThickness };
}

/** Split the front plane around the doorway, including the lintel above it. */
function perimeter(w: number, depth: number, thickness: number, h: number): ExteriorSolid[] {
  const z = (depth - thickness) / 2;
  const wing = w / 2 - doorHalf;
  const walls = [
    { x: 0, y: h / 2, z: -z, w, h, d: thickness },
    { x: 0, y: (doorHeight + h) / 2, z, w: 2 * doorHalf, h: h - doorHeight, d: thickness },
  ];
  for (const side of sides) {
    walls.push(
      { x: (side * (w - thickness)) / 2, y: h / 2, z: 0, w: thickness, h, d: depth - 2 * thickness },
      { x: side * (doorHalf + wing / 2), y: h / 2, z, w: wing, h, d: thickness },
    );
  }
  return walls;
}

// Use one smooth support surface per flight. A separate solid along the inner edge
// follows the rail, keeping the capsule off the vertical sides and out of the void.
function stairSolids(d: StudioDesign): ExteriorSolid[] {
  const { innerX, innerZ, outerX, outerZ, cx, cz, lane, mid, startZ, endX, rise, side } = studioStairs(d);
  const runZ = startZ - innerZ,
    runX = innerX - endX;
  const flight = (upper: boolean): ExteriorSolid => {
    const length = upper ? runX : runZ,
      lift = upper ? rise - mid : mid;
    const angle = Math.atan2(lift, length),
      offset = 0.06 * Math.sin(angle);
    return {
      x: upper ? (innerX + endX) / 2 - offset : cx,
      z: upper ? cz : (innerZ + startZ) / 2 - offset,
      y: studioFloor + (upper ? mid : 0) + lift / 2 - 0.06 * Math.cos(angle),
      w: Math.hypot(length, lift),
      h: 0.12,
      d: lane,
      yaw: upper ? 0 : -Math.PI / 2,
      // Rotation about local Z rises along -X. Reflect only the X flight.
      roll: upper ? -angle * side : -angle,
    };
  };
  const solids: ExteriorSolid[] = [
    flight(false),
    flight(true),
    { x: cx, y: studioFloor + mid - 0.07, z: cz, w: lane, h: 0.14, d: lane },
    { x: innerX, y: 1.98, z: (innerZ + startZ) / 2, w: 0.07, h: 3.82, d: runZ + 0.04 },
    { x: (innerX + endX) / 2, y: 1.98, z: innerZ, w: runX + 0.04, h: 3.82, d: 0.07 },
    { x: cx, y: upperFloor + 0.44, z: startZ, w: lane, h: 0.89, d: 0.07 },
  ];
  // A detached edge needs its own guard, spanning both the corner and flight.
  if (d.stairInset) solids.push({
    x: outerX, y: 1.98, z: (outerZ + startZ) / 2, w: 0.07, h: 3.82, d: startZ - outerZ + 0.04,
  });
  if (d.stairForward) solids.push({
    x: (endX + outerX) / 2, y: 1.98, z: outerZ, w: outerX - endX + 0.04, h: 3.82, d: 0.07,
  });
  for (const solid of solids) solid.x *= side;
  return solids;
}

export function walkableSolids(d: StudioDesign): ExteriorSolid[] {
  if (d.outline) return [
    ...polygonSolids(d),
    ...(d.roof==='flat'?[]:roofPanels(d)),
    ...(hasStairs(d) ? stairSolids(d) : []),
    ...dividerSolids(d),
  ];
  const boxes = exteriorSolids(d);
  if (d.kind === 'fence' || d.kind === 'gallery') return boxes;
  const shell = boxes.shift()!;
  boxes.push(...perimeter(shell.w, shell.d, wallThickness, shell.h));
  // The first floor uses the terrain already verified when placing the house.
  // The second floor and attic need actual ceilings even under pitched roofs.
  for (let i = 1; i <= d.floors; i++) {
    if (i === 1 && hasStairs(d)) {
      boxes.push(
        ...upperPanels(d, -0.08).map((p) => ({ ...p, y: upperFloor - 0.07, h: 0.14 })),
        ...stairSolids(d),
      );
      continue;
    }
    boxes.push({ x: 0, y: i * 3 - 0.07, z: 0, w: shell.w, h: 0.14, d: shell.d });
  }
  return boxes.concat(dividerSolids(d));
}

export function doorLeaf(d: StudioDesign, side: number) {
  const b = new PaintedBatch();
  const [deep, mid, pale] = palettes[d.palette];
  const x = side * (doorHalf / 2);
  b.add('box', deep, x, doorHeight / 2, 0, doorHalf, doorHeight, 0.036);
  b.add('box', mid, x, 1.28, 0.023, doorHalf - 0.055, 2.39, 0.019);
  b.add('box', ink, x, 1.735, 0.035, 0.546, 0.904, 0.01);
  b.add('box', d.lamps ? 0xffe8a6 : 0x6ca9b5, x, 1.735, 0.042, 0.445, 0.825, 0.012);
  b.add('box', deep, x, 1.735, 0.052, 0.5, 0.06, 0.01);
  b.add('box', pale, x, 0.64, 0.038, 0.55, 0.785, 0.02);
  b.add('box', deep, x, 0.64, 0.05, 0.455, 0.694, 0.012);
  b.add('round', gold, side * 0.115, 1.14, 0.047, 0.087, 0.045, 0.087, 0, pi / 2);
  const leaf = new T.Mesh(b.bake(), new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.68 }));
  leaf.castShadow = leaf.receiveShadow = true;
  leaf.name = side < 0 ? 'door-left' : 'door-right';
  leaf.userData.slide = side * doorHalf;
  const door=entryFrame(d), pos=door.point(0,-.294);
  leaf.rotation.y=door.yaw;
  leaf.position.x=leaf.userData.originX=pos.x;
  leaf.position.z=leaf.userData.originZ=pos.z;
  if (d.outline) {
    // A corner can be only 1.25 m from a moved door. Telescope the hidden
    // part of the panel once it reaches the jamb rather than piercing the return.
    const { left, right } = frontRange(d);
    leaf.userData.pocket = (d.entryWall
      ? (side<0?door.length-d.entryWall.at:d.entryWall.at)
      : (side < 0 ? leaf.position.x - left : right - leaf.position.x)) - 0.12;
  }

  return leaf;
}

/** The two pocket doors retract behind the trim, staying clear of furniture. */
export function setDoorOpen(root: T.Group, fraction: number, index = 0) {
  const t = Number.isFinite(fraction) ? T.MathUtils.clamp(fraction, 0, 1) : 0;
  for (const part of root.children) {
    const { slide, originX, pocket } = part.userData;
    if (!slide || (part.userData.gate ?? 0) !== index) continue;
    part.position.x = (originX ?? 0) + Math.cos(part.rotation.y) * slide * t;
    part.position.z = part.userData.originZ - Math.sin(part.rotation.y)*slide*t;
    if (pocket !== undefined) part.scale.x = T.MathUtils.clamp(pocket / doorHalf - t, 0, 1);
  }
}

class Exterior {
  readonly batch = new PaintedBatch();
  private readonly lit = new PaintedBatch();
  private readonly colors: number[];
  private state: number;
  private hasLight = false;

  constructor(
    private spec: StudioDesign,
    private walkable = false,
  ) {
    this.colors = palettes[spec.palette];
    this.state = spec.seed;
  }

  private pick(n: number) {
    this.state = (Math.imul(this.state, 1664525) + 1013904223) >>> 0;
    return Math.floor((this.state / 4294967296) * n);
  }

  /** Facade-local coordinates. Z points away from the building. */
  private facade(quarter: number, y0: number) {
    const d = this.spec,
      yaw = (quarter * pi) / 2;
    const cs = Math.round(Math.cos(yaw)),
      sn = Math.round(Math.sin(yaw));
    const inset = (quarter % 2 ? d.width : d.depth) / 2 - 0.21;
    const span = (quarter % 2 ? d.depth : d.width) - 0.42;
    const [deep, mid, pale, plaster] = this.colors;
    const stamp = (
      shape: Shape,
      color: number,
      x: number,
      y: number,
      z: number,
      w: number,
      h: number,
      depth: number,
      angle = 0,
      tilt = 0,
      light = false,
    ) => {
      const glow = light && d.lamps;
      if (glow) this.hasLight = true;
      (glow ? this.lit : this.batch).add(
        shape,
        color,
        cs * x + sn * (inset + z),
        y0 + y,
        -sn * x + cs * (inset + z),
        w,
        h,
        depth,
        yaw,
        tilt,
        angle,
      );
    };
    const plank = (
      color: number,
      x: number,
      y: number,
      z: number,
      w: number,
      h: number,
      depth: number,
      angle = 0,
    ) => {
      // Clip stone courses and wainscoting at both jambs. Keep the original
      // stamping order, including the seeded choice of each stone.
      if (this.walkable && front && y < 0.9 && Math.abs(x) < w / 2 + doorHalf) {
        for (const side of sides) {
          const edge = side * x + w / 2;
          if (edge > doorHalf)
            stamp('box', color, (side * (doorHalf + edge)) / 2, y, z, edge - doorHalf, h, depth);
        }
      } else stamp('box', color, x, y, z, w, h, depth, angle);
    };
    const roundel = (color: number, x: number, y: number, z: number, diameter: number, thickness: number) =>
      stamp('round', color, x, y, z, diameter, thickness, diameter, 0, pi / 2);

    const front = quarter === 0 && y0 === 0;
    const machine = d.kind === 'atelier';
    const chalet = d.kind === 'lodge';
    const sill = y0 ? 0.24 : 0.39;
    if (!y0) {
      const n = Math.ceil(span / 0.73);
      for (let i = 0; i < n; i++)
        plank(
          stone[this.pick(4)],
          ((i + 0.5) * span) / n - span / 2,
          0.16,
          0.032,
          span / n - 0.014,
          0.31,
          0.122,
        );
    }
    plank(dark, 0, sill, 0.037, span, 0.15, 0.132);
    plank(honey, 0, sill + 0.068, 0.109, span, 0.023, 0.018);
    plank(machine ? ink : dark, 0, 2.83, 0.043, span + 0.05, 0.188, 0.16);
    plank(mid, 0, 2.963, 0.082, span, 0.084, 0.146);
    const wallTone = machine ? deep : chalet ? wood : plaster;
    plank(wallTone, 0, (sill + 0.82) / 2, 0.017, span - 0.13, 0.82 - sill, 0.041);
    if (!machine) {
      const n = Math.floor(span / 0.235);
      for (let i = 1; i < n; i++) {
        const x = span * (i / n - 0.5);
        if (front && Math.abs(x) < 0.75) continue;
        plank(chalet ? dark : honey, x, (sill + 0.82) / 2, 0.041, 0.016, 0.82 - sill, 0.013);
      }
    }
    plank(machine ? brass : wood, 0, 0.835, 0.073, span, 0.071, 0.064);

    const glass = d.lamps ? amber : 0x6ca9b5;
    const pane = (x: number, width: number, planter: boolean) => {
      const height = machine ? 1.56 : 1.36;
      plank(ink, x, 1.665, 0.048, width, height + 0.12, 0.095);
      plank(wood, x, 1.665, 0.103, width - 0.05, height + 0.051, 0.04);
      stamp('box', glass, x, 1.665, 0.129, width - 0.14, height - 0.13, 0.022, 0, 0, true);
      stamp(
        'box',
        d.lamps ? 0xffedb6 : 0xacd5cf,
        x,
        1.8175 + height / 4,
        0.142,
        width - 0.14,
        height / 2 - 0.36,
        0.006,
        0,
        0,
        true,
      );
      // Layer silhouettes along the lower edge of the pane.
      if (width > 0.83) {
        for (const s of sides) {
          const u = x + s * (width * 0.5 - 0.16);
          stamp(
            'bud',
            d.lamps ? 0xc57b41 : 0x467380,
            u,
            1.811 - height / 2,
            0.149,
            0.138,
            0.416,
            0.016,
            s * 0.284,
          );
        }
      }
      const bars = Math.max(1, Math.floor(width / (machine ? 0.43 : 0.58)));
      for (let i = 1; i < bars; i++)
        plank(deep, x + (i / bars - 0.5) * (width - 0.12), 1.665, 0.16, 0.041, height - 0.07, 0.041);
      plank(deep, x, 1.96, 0.159, width - 0.11, 0.058, 0.06);
      if (machine) plank(deep, x, 1.46, 0.159, width - 0.11, 0.046, 0.06);
      plank(deep, x, 1.665 + height / 2 + 0.083, 0.105, width + 0.08, 0.096, 0.205);
      plank(honey, x, 1.665 - height / 2 - 0.056, 0.132, width + 0.08, 0.115, 0.216);
      if (!planter) return;
      // Two trailing evergreen stems and a dark return below the sill.
      // Analytic offsets preserve the existing seeded facade sequence.
      if(width>=.86 && !machine) for(const side of sides) {
        const u=x+side*(width*.5-.17), len=side===1?4:6;
        for(let i=0;i<len;i++) {
          const shift=(i%2?1:-1)*side, y=1.665-height/2-.035-.089*i;
          stamp('bud',i%3===0?0x8ebf65:0x448162,u+shift*.042,y,.37,.121,.186,.065,-shift*.7);
          if(i<len-1) stamp('box',0x446650,u,y-.043,.361,.021,.105,.019);
        }
      }
      const y = 1.665 - height / 2 - 0.11;
      plank(deep, x, y, 0.191, width - 0.05, 0.198, 0.246);
      plank(mid, x, y + 0.04, 0.31, width - 0.02, 0.147, 0.075);
      plank(gold, x, y + 0.115, 0.311, width, 0.036, 0.08);
      for (let i = 0; i < Math.ceil(width * 4); i++) {
        const u = x - width / 2 + 0.112 + (i * (width - 0.21)) / Math.max(1, Math.ceil(width * 4) - 1);
        stamp('rock', [0x52835a, 0x829f48, 0x356946][this.pick(3)], u, y + 0.175, 0.26, 0.29, 0.22, 0.183);
        stamp('bud', this.pick(2) ? 0xff9e51 : cream, u + 0.025, y + 0.265, 0.298, 0.108, 0.112, 0.115);
      }
    };

    if (front) {
      if (this.walkable) {
        for (const side of sides) {
          plank(dark, side * (doorHalf + 0.05), doorHeight / 2, 0.061, 0.1, doorHeight, 0.13);
          plank(honey, side * (doorHalf + 0.045), doorHeight / 2, 0.146, 0.071, doorHeight, 0.075);
        }
        plank(dark, 0, doorHeight + 0.075, 0.077, 1.7, 0.15, 0.166);
        plank(brass, 0, doorHeight + 0.042, 0.172, 1.65, 0.026, 0.028);
        stamp('bud', gold, 0, doorHeight + 0.105, 0.186, 0.119, 0.181, 0.067);
      } else {
        // The closed doorway is deliberately centred on the exterior F anchor.
        plank(dark, 0, 1.32, 0.061, 1.48, 2.64, 0.13);
        plank(deep, 0, 1.235, 0.139, 1.227, 2.27, 0.047);
        for (const s of sides) {
          plank(mid, s * 0.298, 1.236, 0.169, 0.58, 2.22, 0.037);
          plank(ink, s * 0.296, 1.666, 0.201, 0.462, 0.808, 0.035);
          stamp('box', glass, s * 0.296, 1.666, 0.223, 0.367, 0.718, 0.022, 0, 0, true);
          plank(deep, s * 0.296, 1.666, 0.244, 0.423, 0.064, 0.05);
          plank(pale, s * 0.298, 0.664, 0.207, 0.46, 0.745, 0.037);
          plank(deep, s * 0.298, 0.664, 0.228, 0.383, 0.659, 0.019);
          roundel(gold, s * 0.101, 1.123, 0.259, 0.082, 0.085);
          plank(honey, s * 0.671, 1.254, 0.146, 0.072, 2.486, 0.075);
        }
        plank(ink, 0, 0.073, 0.149, 1.586, 0.146, 0.287);
        plank(brass, 0, 0.145, 0.228, 1.433, 0.03, 0.144);
        plank(ink, 0, 2.4, 0.15, 1.016, 0.326, 0.139);
        for (const s of sides) {
          plank(gold, s * 0.347, 2.403, 0.234, 0.167, 0.025, 0.018);
          stamp('bud', cream, s * 0.1, 2.405, 0.253, 0.11, 0.216, 0.077, -s * 0.72);
        }
        stamp('bud', gold, 0, 2.418, 0.258, 0.094, 0.252, 0.087);
      }
      if (d.awning) {
        const aw = Math.min(span - 0.4, 2.38);
        if (this.walkable && d.lamps && span>3) {
          // Recessed porch beacons clear both moving door leaves.
          for(const sign of sides) {
            const u=sign*(doorHalf+.094);
            plank(ink,u,1.778,.188,.184,.44,.121);
            stamp('box',0xffce77,u,1.79,.262,.119,.302,.05,0,0,true);
            for(const y of [1.61,1.81,1.965]) plank(brass,u,y,.29,.172,.024,.062);
            plank(deep,u,2,.219,.224,.052,.234);
          }
        }
        const lift = this.walkable ? 0.116 : 0;
        for (let i = -4; i <= 4; i++) {
          const color = i % 2 === 0 ? mid : cream;
          stamp('box', color, (i * aw) / 9, lift + 2.728, 0.212, aw / 9, 0.069, 0.48, 0, 0.32);
          plank(color, (i * aw) / 9, lift + 2.576, 0.423, aw / 9, 0.106, 0.038);
          stamp('hex', color, (i * aw) / 9, lift + 2.518, 0.422, aw / 9, 0.037, 0.147, 0, pi / 2);
        }
        plank(ink, 0, lift + 2.824, 0.046, aw + 0.128, 0.081, 0.162);
      }
    }

    const regions = front
      ? sides.map((s) => ({
          center: s * (span / 4 + 0.4),
          w: span / 2 - 0.8,
          n: Math.max(1, Math.min(Math.ceil(d.windows / 2), Math.floor((span / 2 - 0.8) / 0.9))),
        }))
      : [{ center: 0, w: span, n: d.windows }];
    for (const region of regions) {
      const step = region.w / region.n;
      for (let i = 0; i < region.n; i++) {
        const x = region.center + (i + 0.5 - region.n / 2) * step;
        const w = Math.min(step - 0.357, machine ? 2.65 : chalet ? 1.58 : 1.36);
        pane(x, w, !machine && (front || this.pick(4) === 0));
        if (i > 0) {
          plank(machine ? ink : wood, x - step / 2, 1.585, 0.046, 0.121, 2.374, 0.139);
          plank(gold, x - step / 2, 0.79, 0.128, 0.131, 0.056, 0.023);
        }
        if ((chalet || (!machine && this.pick(3) === 1)) && step > 2.04) {
          for (const s of sides) {
            const u = x + s * (w / 2 + 0.121);
            plank(deep, u, 1.69, 0.091, 0.162, 1.406, 0.097);
            for (let j = 0; j < 6; j++) plank(pale, u, 1.19 + j * 0.2, 0.149, 0.125, 0.037, 0.04);
          }
        }
      }
    }
  }

  private house() {
    const d = this.spec,
      b = this.batch;
    const { h } = dimensions(d);
    const [deep, mid, pale, plaster] = this.colors;
    const w = d.width - 0.42,
      depth = d.depth - 0.42;
    const color = d.kind === 'atelier' ? 0xabbab2 : plaster;
    if (this.walkable) {
      for (const p of perimeter(w, depth, 0.13, h)) b.add('box', color, p.x, p.y, p.z, p.w, p.h, p.d);
      for (let i = 1; i <= d.floors; i++) {
        if (i === 1 && hasStairs(d)) {
          for (const p of upperPanels(d, -0.21))
            b.add('box', wood, p.x, upperFloor - 0.07, p.z, p.w, 0.14, p.d);
        } else b.add('box', wood, 0, i * 3 - 0.07, 0, w, 0.14, depth);
      }
    } else b.add('box', color, 0, h / 2, 0, w, h, depth);
    for (let i = 0; i < d.floors; i++) {
      for (let j = 0; j < 4; j++) this.facade(j, i * 3);
      for (const sx of sides)
        for (const sz of sides) {
          const x = (sx * w) / 2,
            z = (sz * depth) / 2;
          b.add('box', d.kind === 'atelier' ? ink : dark, x, i * 3 + 1.5, z, 0.225, 3, 0.225);
          b.add('box', mid, x, i * 3 + 1.47, z, 0.246, 2.367, 0.246);
          for (const y of [0.369, 2.57]) {
            b.add('box', deep, x, i * 3 + y, z, 0.276, 0.224, 0.276);
            b.add('box', brass, x, i * 3 + y, z, 0.289, 0.049, 0.289);
          }
          if (!i && d.lamps && sz > 0) {
            b.add('box', ink, x, 2.28, z + 0.18, 0.098, 0.057, 0.336);
            b.add('hex', gold, x, 2.207, z + 0.31, 0.244, 0.092, 0.244);
            this.lit.add('hex', cream, x, 2.04, z + 0.31, 0.191, 0.288, 0.191);
            b.add('hex', deep, x, 1.863, z + 0.31, 0.223, 0.076, 0.223);
          }
          if (d.kind === 'lodge') {
            b.add(
              'box',
              wood,
              x - sx * 0.318,
              i * 3 + 2.492,
              z + sz * 0.058,
              0.888,
              0.134,
              0.093,
              0,
              0,
              -sx * 0.696,
            );
            b.add(
              'box',
              wood,
              x + sx * 0.058,
              i * 3 + 2.492,
              z - sz * 0.318,
              0.888,
              0.134,
              0.093,
              -pi / 2,
              0,
              -sz * 0.696,
            );
          }
        }
      if (this.walkable && (i || d.kind === 'lodge')) {
        // A projecting belt around the slab, never a solid block at ankle height.
        for (const [tint, height, trim, inset] of [
          [deep, 0.181, 0.152, 0.088],
          [pale, 0.238, 0.042, 0.048],
        ]) {
          const y = i * 3 + height;
          const z = (d.depth - inset) / 2 - 0.1;
          const width = d.width - inset;
          const wing = width / 2 - doorHalf;
          b.add('box', tint, 0, y, -z, width, trim, 0.2);
          if (i) b.add('box', tint, 0, y, z, width, trim, 0.2);
          for (const side of sides) {
            if (!i) b.add('box', tint, side * (doorHalf + wing / 2), y, z, wing, trim, 0.2);
            b.add('box', tint, side * (width / 2 - 0.1), y, 0, 0.2, trim, 2 * z - 0.2);
          }
        }
      } else if (i || d.kind === 'lodge') {
        b.add('box', deep, 0, i * 3 + 0.181, 0, d.width - 0.088, 0.152, d.depth - 0.088);
        b.add('box', pale, 0, i * 3 + 0.238, 0, d.width - 0.048, 0.042, d.depth - 0.048);
      }
    }
    this.roof();
  }

  private roof() {
    const d = this.spec,
      b = this.batch;
    const { h, run, rise, pitch, peak } = dimensions(d);
    const [deep, mid, pale, plaster] = this.colors;
    const split = d.roof === 'gable';
    if (rise) {
      const width = d.width - 0.277;
      const base = h + 0.092 + (run - width / 2) * Math.tan(pitch);
      b.add(split ? gable : shed, plaster, 0, base, 0, width, (rise * width) / (2 * run), d.depth - 0.27);
      b.add('box', dark, 0, (base + h) / 2, 0, width, base - h, d.depth - 0.27);
    }
    for (const p of roofPanels(d)) {
      const angle = p.roll!;
      const onSlope = (
        u: number,
        v: number,
        z: number,
        w: number,
        height: number,
        depth: number,
        color: number,
      ) =>
        b.add(
          'box',
          color,
          p.x + u * Math.cos(angle) - v * Math.sin(angle),
          p.y + v * Math.cos(angle) + u * Math.sin(angle),
          z,
          w,
          height,
          depth,
          0,
          0,
          angle,
        );
      onSlope(0, 0, 0, p.w, p.h, p.d, deep);
      const n = Math.ceil(p.w / 0.435);
      for (let i = 0; i < n; i++) {
        const u = (i / n - 0.5) * p.w;
        onSlope(u + p.w / n / 2, 0.075, 0, p.w / n - 0.01, 0.024, p.d - 0.043, mid);
        onSlope(u, 0.089, 0, 0.033, 0.048, p.d - 0.019, deep);
      }
      for (const s of sides) {
        onSlope(0, -0.007, s * (p.d / 2 - 0.024), p.w + 0.014, 0.189, 0.068, deep);
        onSlope(0, -0.019, s * (p.d / 2 + 0.014), p.w, 0.038, 0.017, gold);
      }
    }
    for (const s of sides) {
      const y = h + 0.1 + (s < 0 && d.roof === 'shed' ? rise : 0);
      b.add('box', deep, s * run, y, 0, 0.106, 0.188, d.depth + 0.425);
      b.add('box', brass, s * run, y + 0.074, 0, 0.129, 0.044, d.depth + 0.434);
    }
    if (split) {
      b.add('box', deep, 0, peak + 0.074, 0, 0.232, 0.128, d.depth + 0.431);
      b.add('box', pale, 0, peak + 0.151, 0, 0.118, 0.041, d.depth + 0.442);
      for (const s of sides) {
        const z = s * (d.depth / 2 - 0.126),
          y = h + 0.085 + rise * 0.419;
        b.add('box', wood, 0, h + rise / 2, z, 0.118, rise, 0.118);
        const dx = Math.min(d.width * 0.26, 1.526),
          dy = rise * 0.414;
        for (const sign of sides) {
          b.add(
            'box',
            wood,
            (sign * dx) / 2,
            h + 0.132 + dy / 2,
            z,
            0.98 * Math.hypot(dx, dy),
            0.101,
            0.083,
            0,
            0,
            -sign * Math.atan2(dy, dx),
          );
          b.add('box', brass, sign * dx * 0.602, h + 0.152, z + s * 0.032, 0.084, dy * 0.83, 0.023);
        }
        b.add('round', dark, 0, y, z, 0.61, 0.146, 0.61, 0, pi / 2);
        b.add('round', brass, 0, y, z + s * 0.079, 0.524, 0.026, 0.524, 0, pi / 2);
        b.add('round', deep, 0, y, z + s * 0.104, 0.446, 0.03, 0.446, 0, pi / 2);
        for (let i = -1; i <= 1; i++)
          b.add('box', gold, 0, y + i * 0.095, z + s * 0.126, 0.303, 0.034, 0.021);
      }
    }
    if (d.roof === 'flat') {
      for (const s of sides) {
        b.add('box', deep, 0, h + 0.249, (s * d.depth) / 2, d.width + 0.12, 0.263, 0.135);
        b.add('box', deep, (s * d.width) / 2, h + 0.249, 0, 0.135, 0.263, d.depth - 0.135);
        b.add('box', gold, 0, h + 0.391, (s * d.depth) / 2, d.width + 0.178, 0.037, 0.151);
        b.add('box', gold, (s * d.width) / 2, h + 0.391, 0, 0.151, 0.037, d.depth - 0.156);
      }
    }
    if (d.kind === 'lodge') {
      const t = tower(d),
        top = h + t.h;
      const { x, z } = t;
      b.add(octagon, deep, x, h + (t.h - 0.48) / 2, z, 1.23, t.h - 0.48, 1.23);
      b.add(octagon, brass, x, top - 0.85, z, 1.31, 0.09, 1.31);
      const r = pi / 8;
      for (let i = 0; i < 8; i++) {
        const a = r + (i * pi) / 4;
        const light = d.lamps ? this.lit : b;
        light.add(
          'box',
          d.lamps ? cream : pale,
          x + 0.566 * Math.sin(a),
          top - 0.627,
          z + 0.566 * Math.cos(a),
          0.342,
          0.294,
          0.018,
          a,
        );
      }
      b.add(octagon, ink, x, top - 0.445, z, 1.67, 0.112, 1.67);
      b.add(octagon, gold, x, top - 0.405, z, 1.694, 0.04, 1.694);
      b.add(cap, mid, x, top - 0.245, z, 1.68, 0.304, 1.68);
      b.add('bud', gold, x, top - 0.093, z, 0.229, 0.186, 0.229);
    } else {
      const c = chimney(d),
        { x, z } = c,
        top = h + c.h;
      if (d.kind === 'atelier') {
        b.add('box', ink, x, h + c.h / 2 - 0.26, z, 0.532, c.h - 0.52, 0.532);
        for (const y of [top - 0.89, top - 0.552]) b.add('box', gold, x, y, z, 0.558, 0.054, 0.558);
        for (let i = 0; i < 3; i++)
          b.add('box', mid, x, top - 0.791 + i * 0.075, z + 0.27, 0.387, 0.044, 0.05);
        for (const s of sides) {
          const u = x + s * 0.154,
            t = top - (s === -1 ? 0.172 : 0);
          b.add('round', brass, u, (h + t) / 2, z, 0.214, t - h, 0.214);
          b.add('round', ink, u, t - 0.063, z, 0.252, 0.092, 0.252);
          b.add('round', pale, u, t - 0.144, z, 0.243, 0.045, 0.243);
        }
        // Warm metal ribs on a contrasting turbine housing.
        const vent = turbine(d),
          ax = vent.x,
          y = h + vent.h - 0.63;
        b.add('box', deep, ax, (h + y + 0.4) / 2, 0.12, 1.236, y + 0.4 - h, 1.226);
        b.add('box', ink, ax, y + 0.407, 0.12, 1.279, 0.113, 1.261);
        b.add('round', brass, ax, y + 0.482, 0.12, 0.946, 0.058, 0.946);
        b.add('round', ink, ax, y + 0.524, 0.12, 0.818, 0.032, 0.818);
        for (let i = 0; i < 5; i++) {
          const angle = (i * 2 * pi) / 5;
          b.add(
            'box',
            pale,
            ax + 0.213 * Math.sin(angle),
            y + 0.568,
            0.12 + 0.213 * Math.cos(angle),
            0.155,
            0.045,
            0.32,
            angle + 0.366,
          );
        }
        b.add('hex', gold, ax, y + 0.592, 0.12, 0.203, 0.124, 0.203);
      } else {
        b.add('box', dark, x, h + c.h / 2, z, c.w, c.h, c.d);
        const count = Math.floor(c.h / 0.14);
        for (let i = 0; i < count; i++) {
          const y = top - 0.084 - i * 0.14;
          b.add('box', i % 2 ? 0xb56345 : 0x944632, x, y, z, c.w + 0.026, 0.131, c.d + 0.028);
          b.add('box', dark, x + (i % 2 ? 0.068 : -0.068), y, z + 0.273, 0.012, 0.132, 0.009);
        }
        b.add('box', ink, x, top - 0.063, z, 0.62, 0.126, 0.643);
        b.add('box', brass, x, top - 0.108, z, 0.634, 0.032, 0.657);
        b.add('box', 0x111c24, x, top + 0.004, z, 0.36, 0.012, 0.381);
      }
    }
  }

  private path() {
    const d = this.spec,
      b = this.batch;
    const { posts, bays } = route(d);
    const [deep, mid, pale] = this.colors;
    const gallery = d.kind === 'gallery';
    const top = gallery ? 2.66 : 1.132;
    const brace = d.seed % 2;
    const glow = d.lamps ? this.lit : b;
    const trim = [gold, cream, pale][d.seed % 3];
    for (const { x, z } of posts) {
      for (const offset of gallery ? [-0.95, 0.95] : [0]) {
        const u = z + offset;
        b.add('box', ink, x, 0.092, u, 0.321, 0.184, 0.321);
        b.add('box', brass, x, 0.194, u, 0.264, 0.048, 0.264);
        b.add('box', wood, x, (top + 0.2) / 2, u, 0.188, top - 0.2, 0.188);
        b.add('box', honey, x, (top + 0.2) / 2, u + 0.092, 0.039, top - 0.2, 0.024);
        b.add('box', deep, x, top - 0.121, u, 0.232, 0.195, 0.232);
        b.add('box', trim, x, top - 0.169, u, 0.24, 0.037, 0.24);
        if (gallery) {
          b.add('box', mid, x, top - 0.023, u, 0.299, 0.103, 0.327);
          b.limb([x, 2.146, u], [x, 2.62, u - offset * 0.41], 0.089, wood, 'box');
        } else {
          b.add('box', mid, x, top, u, 0.281, 0.11, 0.281);
          if (d.lamps) {
            this.hasLight = true;
            glow.add('hex', cream, x, top + 0.151, u, 0.173, 0.204, 0.173);
            b.add('spire', deep, x, top + 0.302, u, 0.291, 0.118, 0.291);
          } else b.add('spire', brass, x, top + 0.091, u, 0.278, 0.132, 0.278);
        }
      }
      if (gallery) b.add('box', dark, x, top, z, 0.159, 0.12, 2.352);
    }

    for (const { x, z, dx, dz, length, yaw, accent } of bays) {
      if (!gallery) {
        for (const y of [0.326, 0.894]) {
          b.add('box', deep, x, y, z, length, 0.146, 0.097, yaw);
          b.add('box', honey, x, y + 0.066, z, length, 0.041, 0.107, yaw);
        }
        if (brace && length > 0.54) {
          for (const s of sides)
            b.limb(
              [x - dx * 0.445, 0.61 - s * 0.25, z - dz * 0.445],
              [x + dx * 0.445, 0.61 + s * 0.25, z + dz * 0.445],
              0.058,
              wood,
              'box',
            );
        } else {
          const n = Math.max(1, Math.floor(length / 0.346));
          for (let i = 1; i < n; i++)
            b.add('box', mid, x + dx * (i / n - 0.5), 0.61, z + dz * (i / n - 0.5), 0.126, 0.463, 0.074, yaw);
        }
        if (!accent) continue;
        b.add('box', wood, x, 0.61, z, 0.057, 0.518, 0.081, yaw);
        b.add('box', deep, x, 0.61, z, 0.255, 0.255, 0.102, yaw, 0, pi / 4);
        b.add('box', gold, x, 0.61, z, 0.154, 0.154, 0.119, yaw, 0, pi / 4);
        continue;
      }
      // Shear the canopy so consecutive end faces share the exact same line
      // of vertices at the bend. Rotating rigid bays would leave a triangular gap.
      const panel = new T.BoxGeometry(dx, 0.126, 0.158).applyMatrix4(
        new T.Matrix4().makeShear(0, dz / dx, 0, 0, 0, 0),
      );
      const pitch = Math.atan2(0.497, 1.206);
      for (const s of sides) {
        b.add('box', deep, x, 2.717, z + s * 0.95, length, 0.134, 0.122, yaw);
        const roof = new T.BoxGeometry(dx, 0.108, 1.305)
          .rotateX(s * pitch)
          .applyMatrix4(new T.Matrix4().makeShear(0, dz / dx, 0, 0, 0, 0));
        b.add(roof, mid, x, 3.046, z + s * 0.603, 1, 1, 1);
        b.add('box', deep, x, 2.793, z + s * 1.196, length, 0.119, 0.106, yaw);
        b.add('box', brass, x, 2.812, z + s * 1.221, length, 0.038, 0.093, yaw);
        for (let i = 0; i < Math.ceil(dx / 0.37); i++) {
          const t = i / Math.ceil(dx / 0.37) - 0.5;
          b.add('box', pale, x + dx * t, 3.11, z + dz * t + s * 0.603, 0.033, 0.037, 1.285, 0, s * pitch);
        }
        if (d.lamps && accent) {
          this.hasLight = true;
          b.add('box', ink, x, 2.607, z + s * 0.992, 0.033, 0.279, 0.033);
          glow.add('hex', amber, x, 2.363, z + s * 0.992, 0.234, 0.267, 0.234);
          for (const y of [2.211, 2.517]) b.add('hex', deep, x, y, z + s * 0.992, 0.266, 0.052, 0.266);
        }
      }
      b.add(panel, deep, x, 3.337, z, 1, 1, 1);
      b.add('box', trim, x, 3.401, z, length, 0.028, 0.084, yaw);
    }
  }

  build(roofOnly=false) {
    const group = new T.Group();
    group.name = 'studio_' + this.spec.kind;
    if(roofOnly)this.roof();
    else if (this.spec.kind === 'gallery' || this.spec.kind === 'fence') this.path();
    else this.house();
    const body = new T.Mesh(
      this.batch.bake(),
      new T.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.76,
        metalness: 0.063,
      }),
    );
    body.castShadow = body.receiveShadow = true;
    body.name = 'painted structure';
    group.add(body);
    if (this.hasLight) {
      const lights = new T.Mesh(
        this.lit.bake(),
        new T.MeshStandardMaterial({
          vertexColors: true,
          roughness: 0.3,
          emissive: 0xff932e,
          emissiveIntensity: 0.86,
        }),
      );
      lights.name = 'warm glazing';
      group.add(lights);
    }
    return group;
  }
}

// Editing an existing rectangular shell keeps its original pitched roof.
function customExterior(d:StudioDesign,walkable:boolean){
  const shell=polygonExterior(d,walkable);
  if(d.roof!=='flat')shell.add(new Exterior(d).build(true));
  return shell;
}
export function buildExterior(d: StudioDesign): T.Group {
  return d.outline ? customExterior(d,false) : new Exterior(d).build();
}

/** Keep workshop thumbnails batched. Only placed dwellings need moving doors. */
export function buildWalkableExterior(d: StudioDesign): T.Group {
  if (d.kind === 'fence' || d.kind === 'gallery') return buildExterior(d);
  if(d.outline)return customExterior(d,true);
  const group = new Exterior(d, true).build();
  for (const side of sides) group.add(doorLeaf(d, side));
  return group;
}

/** Survey palette shared across distinct house profiles. Keep the warm
 * interior linings, but give large exterior planes a cool mineral ground. */
export const villageFinishes={
  industrialConcrete: {wall:0xbec3bf, upper:0x909ea3, slate:0x536574, rim:0x81919b, lining:0x805f47, sash:0x544331},
  weatheredSlate: {wall:0xabaeaa, upper:0xbab4a8, slate:0x56616b, rim:0x939da1, lining:0x775d4c, sash:0x514239},
  warmTimberIndustrial: {wall:0xd3cab7, upper:0xcabd9d, slate:0x6a747d, rim:0x9ca5aa, lining:0x926442, sash:0x654834},
};

export const villageGable = gable;
