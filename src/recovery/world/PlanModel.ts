import { PaintedBatch } from './PaintedBatch';
import { doorway, themes, windowBay } from './StudioInterior';
import { artBays, floorDecor } from '../sim/decor';
import { lerp, outlineArea, type Point } from '../sim/floorPlan';
import * as T from 'three';
import type { StudioDesign } from '../sim/studio';
import { studioFloor, upperFloor, upperPanels } from '../sim/studioStairs';
import { atriums, decks, voidLoop } from '../sim/upperPlan';
import { entrances } from '../sim/floorPlan';
import { hasTrim, gateOffset, panes, type Pane } from '../sim/openings';
import { exposedFaces } from './LevelFaces';
import { addGallery, gallerySolids } from './UpperGallery';
import { doorLeaf, type ExteriorSolid } from './StudioExterior';

const halfOpening = 0.75;
const gateHeight = 2.55;
const dividerHead = 2.32;
const dividerHeight = 2.56;
const both = [-1, 1];

export const floorBoardsByStyle = [
  [0xdb9d61, 0xe2a966, 0xd49359, 0xe0a162],
  [0xb5784e, 0xaf7046, 0xb0734b, 0xbf8357],
  [0xe7d5ac, 0xf3dfb9, 0xdfc99d, 0xe9d8ba],
  [0x6a807f, 0x849794, 0x708583, 0x7a9090],
];

// Origin is the midpoint of the run. +Z points outwards for the plan's positive
// winding, +X runs from b towards a. The entry frame follows its selected run.
function frame(a: Point, b: Point) {
  const dx = a.x - b.x, dz = a.z - b.z;
  const length = Math.hypot(dx, dz);
  const yaw = Math.atan2(-dz, dx);
  const at = (along = 0, outward = 0) => ({
    x: (a.x + b.x) / 2 + (dx * along - dz * outward) / length,
    z: (a.z + b.z) / 2 + (dz * along + dx * outward) / length,
  });
  return { length, yaw, at };
}

function runs(d: StudioDesign, level = 0) {
  const points = (level && d.upperOutline) || d.outline!;
  return points.map((p, i) => frame(p, points[(i + 1) % points.length]));
}

// Trim, skirting, walls and colliders share the exact edges of the door opening.
function wings(w: number, center: number | undefined, paint: (x: number, width: number) => void) {
  if (center === undefined) return paint(0, w);
  for (const side of both) {
    const width = Math.min(w, w / 2 - halfOpening - side * center);
    if (width > 1e-6) paint(side * (w - width) / 2, width);
  }
}

function barrier(run: ReturnType<typeof frame>, floor: number, h: number, thickness: number,
                 center?: number, head = gateHeight) {
  const result: ExteriorSolid[] = [];
  const { yaw, at, length } = run;
  wings(length, center, (x, w) => {
    result.push({ ...at(x), yaw, w, d: thickness, y: floor + h / 2, h });
  });
  if (center !== undefined) {
    const left = Math.max(-length / 2, center - halfOpening);
    const right = Math.min(length / 2, center + halfOpening);
    if (right - left > 1e-6) result.push({
      ...at((left + right) / 2), yaw, w: right - left, d: thickness, y: floor + (h + head) / 2, h: h - head,
    });
  }
  return result;
}

export function dividerSolids(d: StudioDesign): ExteriorSolid[] {
  return (d.dividers ?? []).flatMap(({ a, b, level, door, offset }) =>
    barrier(frame(a, b), level ? upperFloor : studioFloor, dividerHeight, 0.12,
      door ? -(offset ?? 0) : undefined, dividerHead),
  );
}

function triangles(d: StudioDesign, points = d.outline!) {
  const path = points.map(({ x, z }) => new T.Vector2(x, z));
  return T.ShapeUtils.triangulateShape(path, []).map((idx) => idx.map((i) => points[i]));
}

// Intersect the wing-shaped opening's complement with each convex face.
// Clipping a concave outline directly could join disjoint wings with a seam.
// Reuse these exact footprints for slab panels, paint and physics.
function upperFaces(d: StudioDesign, faces: Point[][]) {
  return upperPanels(d).flatMap(({ x, z, w, d: depth }) =>
    faces.map((face) => {
      const strip = clip(clip(face, 'z', z - depth / 2, true), 'z', z + depth / 2, false);
      return clip(clip(strip, 'x', x - w / 2, true), 'x', x + w / 2, false);
    }).filter((f) => f.length >= 3 && Math.abs(outlineArea(f)) > 1e-6),
  );
}

function slabSolids(faces: Point[][], top: number, h: number): ExteriorSolid[] {
  return faces.map((face) => {
    const xs = face.map((p) => p.x), zs = face.map((p) => p.z);
    const w = Math.max(...xs) - Math.min(...xs), depth = Math.max(...zs) - Math.min(...zs);
    const x = Math.min(...xs) + w / 2, z = Math.min(...zs) + depth / 2;
    const convex = both.flatMap((s) => face.flatMap((p) => [p.x - x, s * h / 2, p.z - z]));
    return { x, z, y: top - h / 2, h, w, d: depth, convex };
  });
}

// The room and deck own their patches of the lower roof, even where the
// room is cut away to show the stairs and the atrium. Only cap exposed wings.
function slabs(d: StudioDesign) {
  const ground = triangles(d);
  const upper = d.upperOutline;
  const roof = upper ? triangles(d, upper) : ground;
  const caps = upper ? exposedFaces(d.outline!, upper, ...decks(d).map(voidLoop)) : [];
  const middle = d.floors === 2 ? upperFaces(d,
    upper && d.atrium ? exposedFaces(upper, ...atriums(d).map(voidLoop)) : roof,
  ) : [];
  return { ground, roof, caps, middle };
}

/** Convex prisms preserve re-entrant corners and diagonal cuts. Their local
 * vertices are relative to the body, including when the whole plot rotates. */
export function polygonSolids(d: StudioDesign): ExteriorSolid[] {
  const height = d.floors * upperFloor;
  const wallHeight = d.upperOutline ? upperFloor : height;
  const result = runs(d).flatMap((run, i) => barrier(run, 0, wallHeight, 0.18, gateOffset(d, 0, i)));
  if (d.upperOutline) {
    result.push(...runs(d, 1).flatMap((run, i) =>
      barrier(run, upperFloor, upperFloor, .18, gateOffset(d, 1, i))),
      ...gallerySolids(d));
  }
  const { ground, roof, caps, middle } = slabs(d);
  result.push(...slabSolids(ground, studioFloor, .15), ...slabSolids(roof, height, .14),
    ...slabSolids(caps, upperFloor, .14), ...slabSolids(middle, upperFloor, .14));
  return result;
}

const nut = 0x613a2e, cedar = 0x9e5831, honey = 0xdf9950, brass = 0xf7bc52, ink = 0x253643;
const box = 'box';

function mount(group: T.Group, batch: PaintedBatch, name: string, lit = false) {
  const geometry = batch.bake();
  if (!geometry.attributes.position.count) return;
  const mat = lit
    ? new T.MeshBasicMaterial({ vertexColors: true, toneMapped: false })
    : new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.78 });
  const mesh = new T.Mesh(geometry, mat);
  mesh.name = name;
  mesh.receiveShadow = mesh.castShadow = !lit;
  group.add(mesh);
  return mesh;
}

/** The lower panels read as a solid partition. Glazed transoms and open wood
 * mullions keep the operator visible from either side in the cutaway view. */
export function addDividers(group: T.Group, d: StudioDesign, level: number) {
  const walls = d.dividers?.filter((w) => w.level === level);
  if (!walls?.length) return;
  const b = new PaintedBatch(), light = new PaintedBatch();
  const theme = themes[d.wallStyle ?? d.palette];
  for (const wall of walls) {
    const { at, yaw, length } = frame(wall.a, wall.b);
    function beam(color: number, x: number, y: number, w: number, h: number, depth = .12) {
      const p = at(x);
      b.add(box, color, p.x, y, p.z, w, h, depth, yaw);
    }
    const head = dividerHead, height = dividerHeight;
    beam(nut, 0, height - .055, length, .11);
    beam(honey, 0, height - .017, length, .034, .13);
    const center = -(wall.offset ?? 0);
    wings(length, wall.door ? center : undefined, (x, w) => {
      beam(theme.trim, x, .39, w, .78, .085);
      beam(nut, x, .06, w, .12);
      beam(cedar, x, .76, w, .09);
      beam(brass, x, .805, w, .016, .125);
      beam(theme.wall, x, 2.225, w, .46, .074);
      beam(theme.trim, x, 1.998, w, .07);
      const count = Math.ceil(w / .74);
      for (let i = 0; i <= count; i++) {
        const along = x + (i / count - .5) * (w - .07);
        if (!i || i === count) beam(nut, along, 1.28, .07, 2.56);
        else beam(theme.trim, along, 1.58, .038, 1.68, .106);
        if (i < count) {
          beam(theme.cloth, along + (w - .07) / (2 * count), .416, (w - .07) / count - .04, .51, .095);
        }
      }
      beam(honey, x, 1.815, w, .03, .06);
    });
    if (wall.door) {
      beam(theme.trim, center, (head + height) / 2, 1.5, height - head, .09);
      beam(brass, center, head + .024, 1.5, .048);
      for (const side of both) {
        const p = at(center + side * (halfOpening + .04));
        (d.lamps ? light : b).add(box, 0xffcd67, p.x, 1.28, p.z, .066, .22, .128, yaw);
      }
    }
  }
  mount(group, b, 'divider-' + level);
  mount(group, light, 'divider lights', true);
}

// Single watertight extrusion for each slab, with no convex hull across a notch.
function plate(d: StudioDesign, faces?: Point[][]) {
  const footprint = (faces ?? [d.outline!]).map((loop) =>
    new T.Shape(loop.map(({ x, z }) => new T.Vector2(x, -z))),
  );
  return new T.ExtrudeGeometry(footprint, { depth: 1, bevelEnabled: false }).rotateX(-Math.PI / 2);
}

function windows(list: Pane[], edge: number, level: number) {
  return list.filter(p => p.level === level && p.edge === edge);
}

/** A flat rain roof, folded fascia and clerestory glazing follow each run.
 * All fixed details share one opaque draw plus a separate warm-light pass. */
export function polygonExterior(d: StudioDesign, walkable: boolean) {
  const root = new T.Group(), b = new PaintedBatch(), light = new PaintedBatch();
  root.name = 'studio-polygon';
  const slab = plate(d);
  const { trim } = themes[d.palette];
  b.add(slab, ink, 0, -.12, 0, 1, .23, 1);
  const { roof, caps, middle } = slabs(d);
  const lid = d.upperOutline ? plate(d, [d.upperOutline]) : slab;
  b.add(lid, trim, 0, upperFloor * d.floors - .14, 0, 1, .14, 1);
  if (caps.length) b.add(plate(d, caps), 0x48656a, 0, upperFloor - .14, 0, 1, .14, 1);
  if (middle.length) b.add(plate(d, middle), cedar, 0, upperFloor - .14, 0, 1, .14, 1);
  finish(b, d, true, roof);
  for (let level = 0; level < d.floors; level++) facade(d, runs(d, level), level, b, light);
  if (d.upperOutline) addGallery(root, d, upperFloor, true);
  // The preview and live doorway share a single leaf profile.
  for (const [index,site] of entrances(d).entries()) for (const s of both) {
    const leaf = doorLeaf(site, s);
    leaf.userData.gate=index;
    if (!walkable) delete leaf.userData.slide;
    root.add(leaf);
  }
  mount(root, b, 'painted structure');
  mount(root, light, 'warm glazing', true);
  return root;
}

function facade(d: StudioDesign, edges: ReturnType<typeof runs>, level: number, b: PaintedBatch, light: PaintedBatch) {
  const { trim, wall, cloth, lining } = themes[d.palette];
  const base = upperFloor * level;
  const deck = decks(d).length > 0, list = panes(d);
  for (const [i, { length, yaw, at }] of edges.entries()) {
    function bar(color: number, x: number, y: number, z: number, w: number, h: number, t: number, lit = false) {
      const p = at(x, z);
      (lit ? light : b).add(box, color, p.x, base + y, p.z, w, h, t, yaw);
    }
    const gate = gateOffset(d, level, i);
    wings(length, gate, (x, w) => {
      bar(wall, x, 1.5, 0, w, 2.78, .18);
      bar(ink, x, .25, .028, w, .46, .15);
      bar(trim, x, .643, .036, w, .345, .146);
      bar(honey, x, .826, .04, w, .056, .18);
    });
    if (gate === undefined || Math.abs(-length / 2 - gate) >= 1.2) {
      const post = at(-length / 2);
      b.add('round', trim, post.x, base + 1.495, post.z, .26, 2.99, .26);
      b.add('round', brass, post.x, base + .833, post.z, .276, .09, .276);
    }
    bar(ink, 0, 2.68, 0, length, .13, .211);
    bar(trim, 0, 2.84, 0, length, .22, .274);
    bar(cloth, 0, 2.861, .14, length, .084, .035);
    bar(ink, 0, !level && deck ? 2.958 : 2.968, 0, length, .064, .346);
    bar(honey, 0, 2.94, .164, length, .051, .034);
    if (level || !deck) bar(0x426568, 0, 3.009, -.074, length, .018, .163);
    if (gate !== undefined && (level || hasTrim(d,i))) {
      bar(trim, gate, 2.64, 0, 1.5, .18, .21);
      for (const side of both) {
        bar(nut, gate + side * .81, gateHeight / 2, 0, .12, gateHeight, .29);
        bar(honey, gate + side * .8, gateHeight / 2, .146, .083, gateHeight, .037);
        bar(ink, gate + side * 1.008, 1.94, .133, .188, .456, .126);
        bar(d.lamps ? 0xffda7f : lining, gate + side * 1.008, 1.94, .2, .143, .326, .053, d.lamps);
        bar(brass, gate + side * 1.008, 2.108, .19, .202, .042, .095);
      }
      bar(brass, gate, 2.583, .144, 1.74, .066, .092);
      if (!level && !d.balcony && !d.sideDecks?.length && d.awning) for (let j = -4; j <= 4; j++) {
        const color = j % 2 ? wall : cloth;
        bar(color, gate + j * .244, 2.786, .33, .244, .091, .486);
        bar(color, gate + j * .244, 2.712, .552, .244, .125, .045);
      }
    }
    windows(list, i, level).forEach(({ at: along, width: w }, index) => {
      const x = length / 2 - along, seed = d.seed + (i + level * edges.length) * 31 + index;
      bar(ink, x, 1.65, .102, w + .13, 1.561, .047);
      bar(d.lamps ? 0xffd189 : 0x73b0c2, x, 1.66, .131, w, 1.395, .024, d.lamps);
      bar(ink, x, 1.929, .16, w, .051, .042);
      bar(trim, x, 1.66, .161, .049, 1.407, .045);
      bar(honey, x, .887, .159, w + .265, .096, .161);
      bar(trim, x, 2.455, .15, w + .18, .1, .177);
      if ((seed + d.palette) % 3 !== 0) return;
      bar(ink, x, .8, .17, w + .074, .209, .23);
      bar(cloth, x, .821, .282, w, .117, .058);
      for (let j = 0; j < Math.floor(w / .22); j++) {
        const p = at(x - w / 2 + .15 + .22 * j, .218);
        b.add('rock', j % 2 ? 0x67934b : 0x42694b, p.x, base + .98, p.z, .278, .252, .269, yaw);
        b.add('bud', (seed + j) % 2 ? 0xf49646 : 0xffedb4, p.x, base + 1.097, p.z, .115, .117, .117);
      }
    });
  }
}

// Clip each floor board or roof panel against the same triangles used by
// physics. Corners of a board may lie inside while its middle crosses a notch.
function clip(path: Point[], axis: keyof Point, limit: number, keepAbove: boolean) {
  const result: Point[] = [];
  for (let i = 0; i < path.length; i++) {
    const a = path[i], b = path[(i + 1) % path.length];
    const start = (a[axis] >= limit) === keepAbove, end = (b[axis] >= limit) === keepAbove;
    if (start) result.push(a);
    if (start !== end) result.push(lerp(a, b, (limit - a[axis]) / (b[axis] - a[axis])));
  }
  return result;
}

function finish(b: PaintedBatch, d: StudioDesign, roof = false, tris = triangles(d), level = 0) {
  const stain = roof
    ? [0x44545d, 0x4d6269, 0x54656d, 0x41555f]
    : floorBoardsByStyle[d.floorStyle ?? level];
  const surfaces = stain.map(() => [] as number[]);
  const rows = Math.ceil(d.depth / (roof ? .66 : .32)), step = d.depth / rows;
  const half = d.width / 2, gap = roof ? .012 : .005;
  for (let j = 0; j < rows; j++) {
    const z = j * step - d.depth / 2;
    const slices = tris.map((tri) => clip(clip(tri, 'z', z + gap, true), 'z', z + step - gap, false))
      .filter((tri) => tri.length >= 3);
    let x = -half;
    for (let i = 0; x < half; i++) {
      const right = roof ? half : Math.min(half, x + (i ? 2.36 : 1.08 + ((d.seed + j * 5) % 11) * .113));
      if (right > x + 2 * gap) {
        const pos = surfaces[(d.seed + i * 17 + j * 31) % stain.length];
        for (const slice of slices) {
          const shape = clip(clip(slice, 'x', x + gap, true), 'x', right - gap, false);
          // +Y faces the viewer, whereas the plan's positive winding faces down.
          for (let k = 2; k < shape.length; k++)
            for (const p of [shape[0], shape[k], shape[k - 1]]) pos.push(p.x, 0, p.z);
        }
      }
      x = right;
    }
  }
  surfaces.forEach((pos, i) => {
    if (!pos.length) return;
    const geo = new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    geo.computeVertexNormals();
    b.add(geo, stain[i], 0, roof ? upperFloor * d.floors + .004 : 0, 0, 1, 1, 1);
  });
}

function lining(d: StudioDesign, run: ReturnType<typeof frame>, edge: number, open: boolean, level: number,
                list: Pane[], art?: { edge: number; index: number }) {
  // The lining faces inward: its local X is the opposite of the facade frame.
  const exterior = gateOffset(d, level, edge);
  const gate = exterior === undefined ? undefined : -exterior;
  const trim = gate !== undefined && (level || hasTrim(d,edge));
  const i = edge + level * (d.upperOutline ?? d.outline!).length;
  const wall = new T.Group(), solid = new PaintedBatch(), light = new PaintedBatch();
  const { length, at, yaw } = run;
  const theme = themes[d.wallStyle ?? d.palette];
  const { x, z } = at();
  wall.position.set(x, 0, z);
  wall.name = 'wall-' + (trim && !edge ? 0 : i);
  wall.rotation.y = yaw + Math.PI;
  wall.userData.wall = yaw / (Math.PI / 2);
  wings(length, open || level ? gate : undefined, (u, w) => {
    solid.add(box, theme.wall, u, 1.4, -.1, w, 2.8, .2);
    solid.add(box, theme.trim, u, .38, .023, w, .76, .046);
    const panels = Math.ceil(w / .515);
    for (let k = 0; k < panels; k++) {
      const dx = u + ((k + .5) / panels - .5) * w;
      solid.add(box, theme.cloth, dx, .4, .046, w / panels - .027, .61, .023);
      solid.add(box, theme.trim, dx, .4, .06, w / panels - .081, .54, .022);
    }
    solid.add(box, nut, u, .071, .048, w, .142, .129);
    solid.add(box, honey, u, .153, .067, w, .037, .097);
    solid.add(box, cedar, u, .737, .061, w, .09, .131);
    solid.add(box, brass, u, .795, .061, w, .028, .141);
  });
  if (trim) {
    if (open || level) {
      solid.add(box, theme.wall, gate, 2.675, -.1, 1.5, .25, .2);
      solid.add(box, cedar, gate, 2.61, 0, 1.7, .12, .334);
      for (const side of both) solid.add(box, nut, gate + side * .803, 1.275, 0, .106, 2.55, .34);
    } else doorway(solid, light, theme, d.lamps, gate);
  }
  windows(list, edge, level).forEach(({ at: along, width }, index) => {
    const seed = d.seed + i * 31 + index;
    windowBay(solid, light, along - length / 2, width, theme, seed,
      d.awning, seed % 3 === 0, floorDecor(d, level), art?.edge === edge && art.index === index, wall);
  });
  solid.add(box, nut, 0, 2.695, -.01, length, .148, .216);
  solid.add(box, honey, 0, 2.782, -.087, length, .036, .341);
  for (const side of both) {
    const end = side * (length / 2 - .038);
    if (gate === undefined || Math.abs(end - gate) > 1.18) {
      solid.add(box, nut, end, 1.39, -.038, .088, 2.78, .245);
      solid.add(box, brass, end, .809, .052, .092, .108, .127);
    }
    if (d.lamps && trim) {
      solid.add(box, ink, gate + side * 1.034, 1.857, .07, .174, .416, .129);
      light.add(box, 0xffda7f, gate + side * 1.034, 1.857, .153, .132, .319, .087);
    }
  }
  for (const mesh of [mount(wall, solid, 'panelling'), mount(wall, light, 'window light', true)]) {
    if (!mesh) continue;
    mesh.scale.z = .43;
    mesh.position.z = -.043;
  }
  return wall;
}

export function polygonInterior(d: StudioDesign, open: boolean, level = 0) {
  const faces = level ? slabs(d).middle : triangles(d);
  const panels = level ? faces : undefined;
  const room = new T.Group(), floor = new PaintedBatch(), base = plate(d, panels);
  room.name = 'studio-room-' + level;
  floor.add(base, nut, 0, -.31, 0, 1, .137, 1);
  floor.add(base, brass, 0, -.173, 0, 1, .027, 1);
  floor.add(base, cedar, 0, -.146, 0, 1, .14, 1);
  finish(floor, d, false, faces, level);
  mount(room, floor, 'floor');
  const edges = runs(d, level);
  const list = panes(d), decor = floorDecor(d, level);
  const slots = decor?.art ? artBays(d, level) : [];
  const art = slots[(decor?.slot ?? 0) % slots.length];
  for (const [i, run] of edges.entries()) {
    room.add(lining(d, run, i, open, level, list, art));
  }
  if (level && d.upperOutline) addGallery(room, d, 0, false);
  return room;
}
