import { EAST_SHIFT } from '../east/Horizon';
import { LedgeIvy, swayIvy } from './LedgeIvy';
import { SurfacePaint, weatherSurface } from './Weathering';
import * as THREE from 'three';
import { LANDSCAPE_DETAIL_SIZE, landscapeLod } from './LandscapeLod';

type Point = [number, number, number];
type BeltGeometry = { positions: number[]; colors: number[]; paint: number[] };

const rock = [0x293846, 0x374957, 0x455663, 0x435159, 0x344452];
const turf = [0x748b4a, 0x627d44, 0xa7b368, 0x638353];
const canopy = [0x4b6540, 0x5b773f, 0x718748, 0x3e6250, 0x889653];
const concrete = 0xb6b7a8;
const shell = [0xa6aaa2, 0xb4b3a4, 0xb9bbad, 0xaaa99c];
const iron = 0x33444d;
const rust = 0x796554;
const amber = 0xc3aa53;
const bark = 0x574f37;

function offset([x, y, z]: Point, dx: number, dy: number, dz: number): Point {
  return [x + dx, y + dy, z + dz];
}

function interpolate(a: Point, b: Point, t: number): Point {
  return [
    THREE.MathUtils.lerp(a[0], b[0], t),
    THREE.MathUtils.lerp(a[1], b[1], t),
    THREE.MathUtils.lerp(a[2], b[2], t),
  ];
}

/** One static visual batch per compass side, in a local north-facing frame. */
export function createRuinBelt(lamps: THREE.MeshStandardMaterial): THREE.Group {
  const ruins = new THREE.Group();
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  mat.shadowSide = THREE.BackSide;
  weatherSurface(mat, 'mixed');
  let growth = new LedgeIvy(true);
  let seed = 7201;
  const roll = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const batch: BeltGeometry = { positions: [], colors: [], paint: [] };
  const color = new THREE.Color();
  const nearOnly = new Set<number>();
  const lampPositions: Point[] = [];

  function tri(a: Point, b: Point, c: Point, hex: number, shade = 1, paint = SurfacePaint.Concrete): void {
    batch.positions.push(...a, ...b, ...c);
    color.setHex(hex).multiplyScalar(shade);
    for (let i = 0; i < 3; i++) batch.colors.push(color.r, color.g, color.b);
    batch.paint.push(paint, paint, paint);
  }

  function quad(a: Point, b: Point, c: Point, d: Point, hex: number, shade = 1, paint = SurfacePaint.Concrete): void {
    tri(a, b, c, hex, shade, paint);
    tri(a, c, d, hex, shade, paint);
  }

  /** Extrude an X/Y silhouette. Each outline is counterclockwise on its near side. */
  function section(face: Point[], depth: number, hex: number, side = hex): void {
    const back = face.map(p => offset(p, 0, 0, -depth));
    for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(face.map(p => new THREE.Vector2(p[0], p[1])), [])) {
      tri(face[a], face[b], face[c], hex);
      tri(back[c], back[b], back[a], side);
    }
    for (let i = 0; i < face.length; i++) {
      const j = (i + 1) % face.length;
      const shade = face[j][0] > face[i][0] ? 0.68 : 1;
      quad(face[j], face[i], back[i], back[j], side, shade);
    }
  }

  function beam(a: Point, b: Point, height: number, depth: number, hex: number, taper = 1): void {
    const direction = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const rise = new THREE.Vector3(-direction.y, direction.x, 0);
    if (rise.lengthSq() < 0.00001) rise.set(0, 1, 0);
    const across = new THREE.Vector3().crossVectors(direction, rise).setLength(depth / 2);
    rise.setLength(height / 2);
    const corner = (p: Point, t: number, u: number, scale: number): Point => offset(p,
      scale * (rise.x * t + across.x * u),
      scale * (rise.y * t + across.y * u),
      scale * (rise.z * t + across.z * u),
    );
    const start = [corner(a, -1, 1, 1), corner(a, 1, 1, 1), corner(a, 1, -1, 1), corner(a, -1, -1, 1)];
    const end = [corner(b, -1, 1, taper), corner(b, 1, 1, taper), corner(b, 1, -1, taper), corner(b, -1, -1, taper)];
    // The four long faces keep a cable's silhouette at every distance.
    const first = batch.positions.length / 9;
    if (Math.max(height, depth) <= LANDSCAPE_DETAIL_SIZE) nearOnly.add(first).add(first + 1);
    if (Math.max(height, depth) * taper <= LANDSCAPE_DETAIL_SIZE) nearOnly.add(first + 2).add(first + 3);
    quad(start[0], start[1], start[2], start[3], hex, 0.77);
    quad(end[3], end[2], end[1], end[0], hex, 0.77);
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      quad(start[i], end[i], end[j], start[j], hex, i === 3 ? 0.65 : 1);
    }
  }

  function cable(a: Point, b: Point, sag: number, bow: number, width: number, hex: number): void {
    let last = a;
    for (let i = 1; i <= 12; i++) {
      const t = i / 12, drift = 4 * t * (1 - t);
      const next = offset(interpolate(a, b, t), drift * bow, -drift * sag, drift * 0.22);
      beam(last, next, width, width, hex);
      last = next;
    }
  }

  // Offset crown layers break the silhouette around the branch tips.
  function crown(x: number, y: number, z: number, r: number, hex: number, height = 0.47): void {
    const rim: Point[] = [], shoulder: Point[] = [];
    const phase = roll() * Math.PI;
    const count = 8;
    const lean = (roll() - 0.32) * r * 0.58;
    for (let i = 0; i < count; i++) {
      const a = phase + i * 2 * Math.PI / count;
      const d = r * (0.76 + 0.25 * roll());
      const dx = Math.cos(a) * d, dz = Math.sin(a) * d * 0.72;
      rim.push([x + dx, y + (roll() - 0.56) * r * 0.34, z + dz]);
      shoulder.push([x + lean + dx * 0.64, y + r * height * (0.54 + 0.62 * roll()), z + dz * 0.63]);
    }
    const peak: Point = [x + lean, y + r * height * 1.26, z - r * 0.15];
    const foot: Point = [x - lean * 0.27, y - r * 0.29, z + r * 0.09];
    for (let i = 0; i < count; i++) {
      const j = (i + 1) % count;
      quad(rim[i], shoulder[i], shoulder[j], rim[j], hex, 0.77 + roll() * 0.13, SurfacePaint.Growth);
      tri(shoulder[i], peak, shoulder[j], hex, 0.94 + roll() * 0.10, SurfacePaint.Growth);
      tri(rim[j], foot, rim[i], hex, 0.60, SurfacePaint.Growth);
    }
  }

  function tree(x: number, y: number, z: number, h: number, wind: number): void {
    const bend = wind * h;
    const root: Point = [x, y - 0.38, z];
    const fork: Point = [x + 0.10 * bend, y + h * 0.41, z - h * 0.07];
    const neck: Point = [x + 0.49 * bend, y + h * 0.69, z + h * 0.02];
    const top: Point = [x + bend, y + h * 0.97, z - h * 0.14];
    beam(root, fork, h * 0.105, h * 0.082, bark, 0.69);
    beam(fork, neck, h * 0.076, h * 0.057, bark, 0.65);
    beam(neck, top, h * 0.045, h * 0.036, bark, 0.43);
    for (const [dx, dz] of [[-0.28, 0.15], [0.18, 0.21], [0.03, -0.22]]) {
      beam(offset(root, 0, h * 0.15, 0), offset(root, h * dx, 0.08, h * dz), h * 0.072, h * 0.064, bark, 0.30);
    }
    for (const [side, tier, lift, radius] of [[-1, 0, 0.24, 0.34], [1, 0, 0.14, 0.27], [1, 1, 0.13, 0.34], [-1, 1, 0.21, 0.25]]) {
      const joint = tier ? neck : fork;
      const elbow = offset(joint, h * (side * 0.20 + wind * 0.2), h * lift * 0.42, h * (tier ? -0.03 : 0.13));
      const twig = offset(elbow, h * (side * 0.20 + wind * 0.1), h * lift * 0.58, h * (tier ? -0.12 : 0.02));
      beam(joint, elbow, h * 0.057, h * 0.043, bark, 0.62);
      beam(elbow, twig, h * 0.033, h * 0.027, bark, 0.33);
      crown(...twig, h * radius, canopy[Math.floor(roll() * canopy.length)], 0.43);
      crown(...offset(twig, side * h * 0.07, h * 0.12, -h * 0.08), h * radius * 0.56, canopy[2]);
    }
    crown(...top, h * 0.39, canopy[1]);
    crown(...offset(top, h * 0.21 * Math.sign(wind), h * 0.14, -h * 0.08), h * 0.24, canopy[4]);
  }

  function leaf(stem: Point, dx: number, dy: number, r: number, hex: number): void {
    const tip = offset(stem, r * dx, r * dy, r * 0.28);
    const middle = interpolate(stem, tip, 0.52);
    const fold = r * 0.22;
    const ridge = offset(middle, 0, 0, fold);
    const a = offset(middle, -dy * r * 0.26, dx * r * 0.26, r * 0.08);
    const b = offset(middle, dy * r * 0.26, -dx * r * 0.26, 0);
    // Keep the outline at every distance. A single double-sided triangle
    // forms the raised fold without z-fighting at close range.
    tri(stem, a, tip, hex, 1.00, SurfacePaint.Growth);
    if (fold <= LANDSCAPE_DETAIL_SIZE) nearOnly.add(batch.positions.length / 9);
    tri(stem, ridge, tip, hex, 0.76, SurfacePaint.Growth);
    tri(stem, tip, b, hex, 0.76, SurfacePaint.Growth);
  }

  // The vines follow a ledge and then peel away in curved, tapered strands.
  function ivy(x: number, y: number, z: number, width: number, drop: number, strands = 5): void {
    for (let i = 0; i < strands; i++) {
      const u = x + width * (i / Math.max(1, strands - 1) - 0.5) + (roll() - 0.5) * width * 0.20;
      const drape = drop * (0.38 + 0.62 * roll());
      const bend = (roll() - 0.46) * width * 0.69;
      const hex = canopy[Math.floor(roll() * canopy.length)];
      const at = (t: number): Point => [u + bend * t + Math.sin(t * 5 + i) * width * t * 0.12,
        y - t * drape, z + Math.sin(t * Math.PI) * width * 0.10 + 0.018 * i];
      const count = Math.ceil(drape * 1.6) + 3;
      let last = offset(at(0), -0.1, 0.08, -0.45);
      for (let j = 0; j <= count; j++) {
        const t = j / count;
        const p = at(t);
        const size = Math.min(width * 0.28, 0.74) * (1.28 - t) * (0.65 + roll() * 0.47);
        const stemWidth = 0.021 * (1.34 - t);
        quad(offset(last, -stemWidth, 0, 0), offset(p, -stemWidth, 0, 0),
          offset(p, stemWidth, 0, 0), offset(last, stemWidth, 0, 0), canopy[3], 1, SurfacePaint.Growth);
        leaf(p, j % 2 ? -1 : 1, -0.48 - 0.37 * roll(), size, j % 3 ? hex : turf[2]);
        if (j < count * 0.55) leaf(p, j % 2 ? 0.72 : -0.72, -0.63, size * 0.85, canopy[1]);
        last = p;
      }
    }
  }

  // Tabular slabs overlap into one wall. Long, uninterrupted faces give the
  // diagonal bedding room to read between the occasional exposed shelves.
  function crag(x: number, z: number, foot: number, top: number, r: number, stone: number, green = true): void {
    const lean = -(0.28 + roll() * 0.35) * r;
    const phase = (roll() - 0.5) * 0.46;
    const moss = turf[Math.floor(roll() * turf.length)];
    const height = top - foot;
    const outline = [[-.84, -.42], [.18, -.67], [.9, -.41], [1.06, .15], [.72, .57], [-.58, .64], [-.94, .34]];
    const profile = r < 2.7
      ? [[0, 1.13], [.77, .94], [1, .64]]
      : [[0, 1.12], [.36, 1.01], [.43, 1.02], [.91, .82], [1, .74]];
    const rim = outline.map(([u, v]) => [
      (u * Math.cos(phase) - v * Math.sin(phase)) * r * (0.94 + roll() * 0.13),
      (u * Math.sin(phase) + v * Math.cos(phase)) * r * (0.90 + roll() * 0.21),
    ]);
    const rings: Point[][] = profile.map(([t, scale]) => rim.map(([dx, dz]) => [
      x + dx * scale + lean * t,
      foot + height * t - 0.28 * dx + 0.09 * dz,
      z + dz * scale - 0.13 * r * t,
    ]));

    for (let i = 0; i < outline.length; i++) {
      const j = (i + 1) % outline.length;
      const light = 0.86 + 0.16 * roll();
      for (let row = 1; row < rings.length; row++) {
        const [a, b, c, d] = [rings[row - 1][i], rings[row][i], rings[row][j], rings[row - 1][j]];
        const lap = profile.length > 3 && row === 2;
        const ledge = green && r > 2.5 && (i === 4 || i === 5) && row === rings.length - 1;
        quad(a, b, c, d, stone, light * (lap ? 0.75 : 1),
          ledge ? SurfacePaint.MossySlate : SurfacePaint.Slate);
      }
      const rockRim = rings[rings.length - 1];
      const crest: Point = [x + lean, top - r * 0.055, z - 0.14 * r];
      tri(rockRim[i], crest, rockRim[j], stone, light,
        green ? SurfacePaint.MossySlate : SurfacePaint.Slate);
    }
    if (green && r>5.15 && height>6.5) {
      const edge = (i:number) => [rings[2][i],rings[3][i],rings[4][i]];
      growth.cliff(edge(5),edge(4),.05,.55);
    }
    if (green && r > 2.2) {
      const p: Point = [x + lean + .20 * r, top - .10 * r, z + .12 * r];
      crown(...p, r * 0.38, canopy[1]);
      crown(...offset(p, -0.31 * r, -0.03 * r, 0.12 * r), r * 0.24, moss);
    }
  }

  function ridge(x: number, span: number, height: number): void {
    // Shared larger masses keep the ledges rooted. Smaller pieces taper into scree.
    for (const [u, z, h, r] of [[0, -61.5, 0.98, 7.1], [-0.38, -61.2, 0.81, 6.5], [0.29, -60.5, 0.64, 6.4],
      [-0.70, -58.7, 0.47, 4.5], [0.66, -58.9, 0.48, 4.9], [-0.16, -55.8, 0.65, 5.3],
      [0.21, -55.2, 0.39, 4.2], [0.51, -53.6, 0.23, 3.1], [-0.52, -54.2, 0.27, 3.5]]) {
      crag(x + span * u, z, 0.45, 2 + height * h, r, rock[Math.floor(roll() * rock.length)]);
    }
    for (let i = 0; i < 10; i++) {
      const u = (roll() - 0.5) * 2.1;
      crag(x + span * u, -51.7 - roll() * 2.7, 0.43, 1.9 + (1 - Math.abs(u) * 0.69) * height * roll() * 0.17,
        0.75 + roll() * 2.4, rock[i % rock.length], i % 3 !== 1);
    }
    tree(x - 1.6, 2.2 + height * 0.98, -61.2, 3.3 + height * 0.13, -0.46);
    tree(x - span * 0.20 - 1.35, 2.1 + height * 0.65, -55.8, 2.55 + height * 0.10, 0.36);
    tree(x + span * 0.68 - 1.1, 2.1 + height * 0.48, -58.8, 2.3 + height * 0.07, 0.28);
  }

  function viaduct(): void {
    const p = (u: number, v: number, w = 0): Point => [-41 + u, 19.7 + v + 0.015 * u, -56.6 + w];
    const steel = 0x45535b;
    const wallJoint = 0x63747a;

    // Cast concrete crossheads rise from weathered, subtly battered columns.
    function pier(u: number, cap: number, footing: number): void {
      for (const w of [-2.02, 2.51]) {
        const base = footing - 0.04;
        const rise = cap - 2.61;
        section([p(u - 1.55, base, w), p(u + 1.12, base, w), p(u + 1.06, rise - 0.28, w),
          p(u + 0.95, rise + 0.03, w), p(u - 0.97, rise + 0.03, w), p(u - 1.09, rise - 0.21, w)],
        1.48, shell[w > 0 ? 1 : 0], wallJoint);
        section([p(u - 1.16, cap - 2.64, w), p(u + 1.15, cap - 2.64, w), p(u + 2.64, cap - 0.68, w),
          p(u + 2.81, cap - 0.18, w), p(u + 2.54, cap, w), p(u - 2.85, cap, w), p(u - 2.78, cap - 0.59, w)],
        1.65, concrete, wallJoint);
        beam(p(u - 1.53, cap + 0.11, w - 0.69), p(u + 1.52, cap + 0.11, w - 0.69), 0.27, 1.56, iron);
      }
      beam(p(u, cap - 0.55, 2.1), p(u, cap - 0.55, -3.58), 0.85, 1.40, 0x8e9991);
      beam(p(u, footing + 1.25, 3.06), p(u, footing + 1.25, -3.71), 1.24, 3.4, 0x67777a);
    }

    pier(-12.95, -2.51, -17.4);
    pier(-0.75, -2.51, -17.45);
    pier(19.30, -5.20, -17.7);
    const mark = -0.75;
    for (let i = 0; i < 3; i++) {
      const u = mark - 0.66 + i * 0.44;
      quad(p(u, -7.4, 2.54), p(u + 0.20, -7.4, 2.54), p(u + 0.54, -6.68, 2.54), p(u + 0.32, -6.68, 2.54), amber);
    }
    for (const u of [mark - 0.70, mark + 0.72]) {
      beam(p(u, -5.22, 2.64), p(u + 0.16, -12.5, 2.64), 0.12, 0.16, iron);
      for (let v = -11.25; v < -5.8; v += 1.48) {
        beam(p(u - 0.23, v, 2.61), p(u + 0.29, v, 2.61), 0.12, 0.15, rust);
      }
    }

    // Slab joints register across the paired I-girders. The deck tears ahead of the steel.
    const joints = [-22.8, -17.9, -13.4, -8.0, -3.6, 1.2, 5.85];
    for (let i = 1; i < joints.length; i++) {
      const start = joints[i - 1] + 0.021, end = joints[i] - 0.021;
      section([p(start, -1.01, 3.05), p(end - 0.28, -1.01, 3.05), p(end, -0.73, 3.05),
        p(end, 0.20, 3.05), p(start + 0.16, 0.20, 3.05), p(start, 0.03, 3.05)],
      5.87, i === 3 ? shell[0] : shell[1], 0x78827e);
    }
    section([p(5.84, -1.01, 3.05), p(6.49, -0.61, 3.05), p(6.23, -0.31, 3.05), p(7.38, -0.17, 3.05),
      p(7.81, 0.14, 3.05), p(5.84, 0.21, 3.05)], 2.21, 0xa9b6a8, wallJoint);
    section([p(5.84, -1.01, 0.80), p(7.96, -0.63, 0.80), p(9.06, -0.29, 0.80), p(8.34, 0.19, 0.80),
      p(5.84, 0.20, 0.80)], 3.61, 0xaebbaa, wallJoint);

    for (const w of [2.01, -2.11]) {
      const end = w > 0 ? 8.45 : 10.24;
      beam(p(-22.89, -1.57, w), p(5.60, -1.57, w), 1.67, 0.31, steel);
      beam(p(-22.89, -0.79, w), p(end - 0.31, -0.79, w), 0.24, 0.91, 0x5f7970);
      beam(p(-22.89, -2.36, w), p(5.58, -2.36, w), 0.29, 0.97, iron);
      section([p(5.55, -2.42, w + 0.16), p(end - 0.58, -2.53, w + 0.16), p(end, -1.27, w + 0.16),
        p(end - 0.31, -0.80, w + 0.16), p(5.55, -0.73, w + 0.16)], 0.33, steel, iron);
      beam(p(5.51, -2.36, w), p(end - 0.30, -2.38, w), 0.27, 0.95, rust, 0.58);
      for (const u of [-21.7, -18.1, -14.9, -11.2, -7.4, -3.0, 0.97, 4.9]) {
        beam(p(u, -2.31, w + 0.19), p(u, -0.82, w + 0.19), 0.27, 0.16, 0x789287);
        for (const v of [-2.13, -1.14]) {
          beam(p(u - 0.07, v, w + 0.31), p(u + 0.07, v, w + 0.31), 0.13, 0.11, iron);
        }
      }
    }
    for (const u of [-20.2, -16.9, -12.0, -8.2, -4.3, 0.7, 4.2, 7.0]) {
      beam(p(u, -1.59, -2.63), p(u, -1.59, 2.66), 0.48, 0.39, iron);
      beam(p(u, -2.19, -2.10), p(u + 1.72, -1.86, 2.14), 0.19, 0.24, 0x526a60);
    }
    for (const u of [-19.3, -16.2, -13.1, -5.4, -1.8, 1.5, 4.5]) {
      const height = u === 4.5 ? 0.75 : 1.62;
      beam(p(u, 0.17, 2.63), p(u + (u === 4.5 ? 0.40 : 0), height, 2.63), 0.16, 0.15, iron);
    }
    for (const [u, v] of [[-20.3, -12.8], [-5.6, 1.7]]) {
      beam(p(u, 1.61, 2.63), p(v, 1.61, 2.63), 0.145, 0.16, steel);
      beam(p(u + 0.16, 0.83, 2.63), p(v, 0.83, 2.63), 0.11, 0.13, rust);
    }
    beam(p(1.53, 1.62, 2.63), p(4.23, 1.05, 2.85), 0.14, 0.14, iron);
    beam(p(4.23, 1.05, 2.85), p(5.72, 0.63, 3.39), 0.13, 0.13, steel);
    for (const u of [-12.79, -0.71, 4.22]) {
      beam(p(u - 0.85, -1.35, 2.43), p(u - 0.19, -1.35, 2.43), 0.31, 0.24, iron);
      lampPositions.push(p(u - 0.52, -1.37, 2.58));
    }

    // The far fragment rotated down around its surviving pier. End shapes and rebar stagger in depth.
    const q = (u: number, v: number, w = 0): Point => p(u, v - 3.60 + (u - 19.2) * 0.42, w);
    for (const [start, end] of [[13.59, 16.59], [16.66, 20.37], [20.43, 23.63]]) {
      section([q(start, -1.00, 3.02), q(end, -1.00, 3.02), q(end, 0.29, 3.02),
        q(start + (start < 14 ? 0.85 : 0), 0.29, 3.02)], 5.65, concrete, wallJoint);
    }
    for (const w of [2.03, -1.96]) {
      const start = w > 0 ? 12.88 : 14.64;
      beam(q(start, -1.28, w), q(23.48, -1.28, w), 0.89, 0.29, steel);
      beam(q(start - 0.07, -0.82, w), q(23.51, -0.82, w), 0.21, 0.65, rust);
      beam(q(start - 0.32, -1.72, w), q(23.51, -1.72, w), 0.21, 0.65, iron);
    }
    for (let i = 0; i < 6; i++) {
      const w = 2.75 - 0.89 * i;
      const lip = w > 0.8 ? 7.09 : 8.65;
      cable(p(lip, -0.14, w), p(lip + 0.88 + roll() * 1.80, -0.48 - roll() * 1.99, w - 0.37),
        0.15, 0.31, 0.083, i % 3 ? iron : rust);
    }
    cable(p(8.18, -1.71, 1.82), q(19.82, -0.85, 2.23), 2.06, -0.48, 0.095, iron);
    cable(p(9.59, -1.16, -1.97), p(11.14, -6.21, -0.51), 0.77, 0.91, 0.092, iron);
    cable(p(6.82, -1.72, 2.34), p(8.54, -5.22, 2.68), 0.32, 0.72, 0.086, rust);

    // The split slab has a long hanging fringe at one end. The midpoint
    // stays empty to keep the sky and the waterfall framed by the gap.
    for (const [u,width,drop] of [[-17.9,4.7,6.82],[-6.4,3.1,3.5],[4.7,3.64,5.12]]) {
      growth.ledge(...p(u,.21,3.09),width,drop,1,.015);
    }
    growth.ledge(...q(17.6,.29,3.05),3.8,4.94,1,.435);
    // The western abutment has become a seed bed. Leave the central opening clear.
    section([p(-22.5, -12.4, 2.92), p(-18.6, -12.4, 2.92), p(-19.3, -2.48, 2.92),
      p(-21.7, -2.48, 2.92), p(-23.7, -6.0, 2.92)], 6.62, 0x92a497, wallJoint);
    crag(-63.5, -54.3, 1.0, 14.6, 6.05, rock[1]);
    crag(-57.9, -53.6, 0.7, 8.3, 3.96, rock[2]);
    crag(-54.3, -52.8, 0.6, 4.1, 2.25, rock[0]);
    crag(-41.22, -55.2, 0.7, 4.1, 2.22, rock[1]);
    crag(-25.05, -53.9, 0.65, 4.9, 3.12, rock[2]);
    for (const [u, v, w, r] of [[-20.85, 0.71, 1.13, 2.82], [-19.22, 0.49, 2.21, 1.85],
      [-17.18, 0.53, 1.29, 1.15], [-21.41, -1.93, 3.51, 1.55], [-22.0, -3.38, 3.8, 1.25],
      [-22.7, -4.63, 4.02, 1.26], [-23.66, -6.47, 4.32, 1.73], [-20.7, -6.24, 4.13, 0.88],
      [-12.83, 0.42, 2.08, 1.20], [0.78, 0.46, -1.47, 1.35], [20.14, -2.99, 2.23, 1.83]]) {
      crown(...p(u, v, w), r, canopy[Math.floor(roll() * canopy.length)]);
    }
    for (const [u, v, w, width, drop, count] of [[-21.35, 0.43, 3.15, 4.06, 6.48, 9],
      [-20.34, -4.28, 3.43, 2.35, 4.91, 6], [-16.98, 0.31, 3.13, 1.73, 2.66, 4],
      [-13.00, 0.36, 3.09, 1.91, 2.62, 4], [-0.41, 0.28, 3.14, 2.42, 3.71, 5],
      [20.39, -3.23, 3.05, 2.63, 4.75, 6]]) {
      ivy(...p(u, v, w), width, drop, count);
    }
    tree(...p(-20.17, 0.28, -0.8), 5.78, -0.37);
    tree(...p(-17.51, 0.30, -1.92), 2.48, 0.27);
  }

  function finish(side: number): void {
    const geo = new THREE.BufferGeometry();
    growth.append(geo,batch.positions,batch.colors,batch.paint);
    growth = new LedgeIvy(true);
    geo.setAttribute('position', new THREE.Float32BufferAttribute(batch.positions, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(batch.colors, 3));
    geo.setAttribute('surfacePaint', new THREE.Uint8BufferAttribute(batch.paint, 1));
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, mat);
    mesh.rotation.y = side * Math.PI / 2;
    if (side === 3) mesh.position.x = EAST_SHIFT;
    mesh.castShadow = mesh.receiveShadow = true;
    swayIvy(mesh);
    landscapeLod(mesh, nearOnly);
    nearOnly.clear();
    ruins.add(mesh);
    batch.positions.length = batch.colors.length = batch.paint.length = 0;
  }

  for (let side = 0; side < 4; side++) {
    for (let i = 0; i < 6; i++) {
      // Break up the long bare parapet beneath the north viaduct.
      const x = side === 0 ? [-10, 31, -43, -17, 4, -28][i] : Math.sin(i * 2.38 + side) * 45;
      const size = 1.12 + roll() * 0.92;
      crown(x, 2.95, -49.02, size, turf[i % turf.length]);
      crown(x + 0.82 * size, 2.88, -48.58, size * 0.68, canopy[1]);
      // The inner face sits at -48. Keep the stems in front of it.
      ivy(x, 2.84, -47.97, 1.25 + roll() * 2.05, 0.72 + roll() * 1.44, 4);
    }
    switch (side) {
      case 0:
        ridge(-48, 15, 10.2);
        ridge(48, 15, 8);
        viaduct();
        break;
      case 1:
        ridge(10, 22, 15);
        // The intake house reads as a skeletal frame with empty window bays.
        for (const x of [-14, -7, 0, 7]) {
          const h = x < 0 ? 19 : 13;
          beam([x, 1, -57], [x, h, -57], 1.65, 6, concrete);
          beam([x, 1, -53.98], [x, h - 1, -53.98], 0.86, 0.12, 0x607e78);
        }
        for (const h of [8, 13, 18]) {
          const end = h === 18 ? -4 : 9;
          beam([-16, h, -57], [end, h, -57], 0.86, 6.34, 0xa9b8a7);
          beam([-16, h, -53.79], [end, h, -53.79], 0.32, 0.15, iron);
          const x = end - 3;
          crown(x - 0.9, h + 0.53, -54.49, 1.14, canopy[1]);
          crown(x + 0.28, h + 0.50, -53.98, 0.79, turf[2]);
          ivy(x, h + 0.45, -53.61, 2.7, 4.45, 5);
        }
        growth.ledge(-13.18,18.43,-53.71,4.76,7.13);
        growth.ledge(-8.08,13.43,-53.71,3.86,4.92);
        growth.ledge(1.27,13.43,-53.71,3.26,6.25);
        growth.ledge(-14.4,8.43,-53.71,2.61,3.91);
        tree(-11, 18.42, -57, 4.36, 0.72);
        beam([-7, 13, -57], [0, 16, -57], 0.49, 1.62, rust);
        beam([-15.57, 18.32, -58], [-15.57, 24.5, -58], 1.82, 2.2, iron, 0.84);
        beam([-15.57, 23.2, -58], [-15.57, 24.1, -58], 1.96, 2.31, rust);
        ridge(-39, 13, 8);
        break;
      case 2:
        ridge(-24, 24, 11);
        ridge(39, 12, 6);
        break;
      case 3:
        ridge(23, 14, 13);
        ridge(-30, 20, 9);
        break;
    }
    finish(side);
  }

  const bulbs = new THREE.InstancedMesh(new THREE.BoxGeometry(0.72, 0.22, 0.12), lamps, lampPositions.length);
  const lamp = new THREE.Object3D();
  for (const [i, position] of lampPositions.entries()) {
    lamp.position.set(...position);
    lamp.updateMatrix();
    bulbs.setMatrixAt(i, lamp.matrix);
  }
  ruins.add(bulbs);
  return ruins;
}
