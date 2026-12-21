import { EAST_SHIFT } from '../east/Horizon';
import { LedgeIvy, swayIvy } from './LedgeIvy';
import { SurfacePaint, weatherSurface } from './Weathering';
import { reflectInLake } from './LakeReflection';
import * as THREE from 'three';
import { landscapeLod } from './LandscapeLod';

type Point = [number, number, number];

const smooth = THREE.MathUtils.smoothstep;
const grassShade = new THREE.Color('#456e53');
const grassSun = new THREE.Color('#a2b270');
const rockFace = new THREE.Color('#3c4b5a');
const rockCleavage = new THREE.Color('#2b3d4d');
const rockCrown = new THREE.Color('#50616a');
const shrubShade = new THREE.Color('#3e6249');
const shrubTip = new THREE.Color('#788b56');

function rimPoint(side: number, along: number, outward: number, height: number): Point {
  return [
    [along, height, -outward],
    [outward + EAST_SHIFT, height, along],
    [-along, height, outward],
    [-outward, height, -along],
  ][side] as Point;
}

// Asymmetric shoulders and a shallow saddle merge the four sides into moorland.
function hill(x: number, z: number): number {
  const dx = x - THREE.MathUtils.clamp(x, 0, EAST_SHIFT);
  const edge = Math.max(Math.abs(dx), Math.abs(z));
  const folds = 1.8 * Math.sin((x + z * 0.7) * 0.084)
    + 2.15 * Math.cos(z * 0.118 - x * 0.076 + Math.sin(x * 0.105))
    + 0.75 * Math.sin(x * 0.21 + z * 0.15);
  const shoulder = 2.8 + smooth(edge, 49.8, 70) * (4.6 + folds)
    + smooth(edge, 56, 83) * (1.4 + 1.3 * Math.sin(x * 0.08 + z * 0.06));
  // Keep the air under the floating islands open from the summit lookout.
  // On the opposite coast, open the saddle below the severed tramway.
  const bay = smooth(x,144,171)*smooth(z,52,69);
  const gap = Math.max(smooth(x,115,137)*smooth(-z,44,51), bay);
  return THREE.MathUtils.lerp(shoulder, 2.8, gap) - smooth(Math.hypot(dx, z), 90, 135) * 29;
}

function moorland(): THREE.Mesh {
  const rings = [49.98, 51.6, 54, 57, ...Array.from({ length: 21 }, (_, i) => 60 + 4 * i)];
  const positions: number[] = [], colors: number[] = [], indices: number[] = [];
  const step = 38;
  const extra = Math.ceil(EAST_SHIFT / 3);
  const stride = 4 * step + 2 * extra;
  const color = new THREE.Color();
  for (let row = 0; row < rings.length; row++) {
    for (let i = 0; i < stride; i++) {
      const r = rings[row];
      // Extend both long sides without stretching the original corner cells.
      const half = stride / 2;
      const k = i % half;
      const run = step + extra;
      const j = i < half ? k : run - k;
      const across = j <= step ? r * (2*j / step - 1) : r + EAST_SHIFT * (j-step) / extra;
      const [x, , z] = k < run
        ? rimPoint(i < half ? 0 : 2, i < half ? across : -across, r, 0)
        : rimPoint(i < half ? 1 : 3, r * (2*(k-run) / step - 1), r, 0);
      positions.push(x, hill(x, z), z);
      const light = 0.48 + 0.32 * Math.sin(x * 0.132 - z * 0.083 + Math.sin(z * 0.13))
        + 0.13 * Math.sin(x * 0.31 + z * 0.25);
      color.lerpColors(grassShade, grassSun, light);
      colors.push(color.r, color.g, color.b);
      if (row) {
        const a = row * stride + i, b = row * stride + ((i + 1) % stride);
        indices.push(a, a - stride, b, b, a - stride, b - stride);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ vertexColors: true }));
  weatherSurface(mesh.material, SurfacePaint.Growth);
  mesh.receiveShadow = true;
  landscapeLod(mesh);
  return mesh;
}

interface Outcrop {
  side: number;
  along: number;
  width: number;
  height: number;
  drift: number;
}

const outcrops: Outcrop[] = [
  { side: 0, along: -42, width: 9.4, height: 5.7, drift: 1.5 },
  { side: 0, along: -24, width: 8.1, height: 4.0, drift: 2.2 },
  { side: 0, along: -8, width: 11.8, height: 7.1, drift: 3.7 },
  { side: 0, along: 12, width: 8.9, height: 4.1, drift: 1.5 },
  { side: 0, along: 33, width: 9.7, height: 5.0, drift: 3.8 },
  { side: 1, along: -36, width: 11.4, height: 5.2, drift: -3.1 },
  { side: 1, along: -12, width: 7.1, height: 4.0, drift: -2.3 },
  { side: 1, along: 15, width: 13.2, height: 7.1, drift: -3.7 },
  { side: 1, along: 37, width: 8.6, height: 4.2, drift: -2.0 },
  { side: 2, along: -30, width: 12.4, height: 5.1, drift: -2.1 },
  { side: 2, along: -8, width: 7.5, height: 5.7, drift: -3.0 },
  { side: 2, along: 21, width: 11.9, height: 6.0, drift: -4.2 },
  { side: 3, along: -39, width: 10.3, height: 4.4, drift: 2.1 },
  { side: 3, along: -17, width: 10.9, height: 6.5, drift: 3.1 },
  { side: 3, along: 8, width: 7.7, height: 4.7, drift: 2.8 },
  { side: 3, along: 29, width: 12.0, height: 5.7, drift: 4.0 },
  { side: 0, along: 75, width: 11, height: 4.2, drift: 2.4 },
  { side: 0, along: 110, width: 12, height: 3.8, drift: -1.7 },
  { side: 2, along: -70, width: 13, height: 3.7, drift: 2.2 },
  { side: 2, along: -102, width: 9, height: 5.7, drift: -3.2 },
  { side: 2, along: -143, width: 15, height: 4.8, drift: 3.1 },
  { side: 2, along: -171, width: 12, height: 4.1, drift: -2.7 },
];

export function buildHighlandRim(): THREE.Group {
  const group = new THREE.Group();
  group.add(moorland());

  // Set only the outcrops and scrub back behind the spillway. Preserve the
  // moorland perimeter, its first ring and the sequence of random draws.
  function plantPoint(side:number, along:number, outward:number, height:number) {
    const p=rimPoint(side,along,outward,height);
    if (side===2 && p[2]<57) {
      const bank = smooth(p[0],142,148)*(1-smooth(p[0],190,194));
      p[2]+=4.2*bank*(1-smooth(p[2],49,57));
    }
    return p;
  }
  const positions: number[] = [], colors: number[] = [], surfaces: number[] = [];
  const ivy = new LedgeIvy(true);
  const foliage: number[] = [], foliageColors: number[] = [];
  let seed = 4769;
  const roll = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const tint = new THREE.Color();

  function triangle(vertices: number[], paint: number[], a: Point, b: Point, c: Point, color: THREE.Color, light: number) {
    vertices.push(...a, ...c, ...b);
    tint.copy(color).multiplyScalar(light);
    for (let i = 0; i < 3; i++) paint.push(tint.r, tint.g, tint.b);
  }

  function stone(a: Point, b: Point, c: Point, color: THREE.Color, light: number, paint = SurfacePaint.Slate) {
    triangle(positions, colors, a, b, c, color, light);
    surfaces.push(paint, paint, paint);
  }

  function tuft([rootX, y, rootZ]: Point, size: number) {
    for (let i = 0; i < 6; i++) {
      const a = roll() * Math.PI * 2;
      const x = Math.cos(a) * size, z = Math.sin(a) * size;
      const p: Point = [rootX + x * 0.24, y - 0.05, rootZ + z * 0.24];
      const q: Point = [rootX + x * 0.24 - z * 0.18, y - 0.05, rootZ + z * 0.24 + x * 0.18];
      const tip: Point = [rootX + x, y + size * (0.44 + 0.55 * roll()), rootZ + z];
      triangle(foliage, foliageColors, p, q, tip, i % 3 === 0 ? grassShade : grassSun, 0.73 + 0.35 * roll());
    }
  }

  function shrub(side: number, along: number, outward: number, y: number, size: number) {
    const lobes = size < 0.84 ? 3 : 4;
    for (let i = 0; i < lobes; i++) {
      const a = i * 2.4;
      const x = along + Math.cos(a) * size * 0.39;
      const z = outward + Math.sin(a) * size * 0.30;
      const radius = size * (0.32 + 0.27 * roll());
      const crown = plantPoint(side, x + radius * 0.18, z, y + radius * (0.83 + 0.55 * roll()));
      const root = plantPoint(side, x, z, y - 0.11);
      const rim = Array.from({ length: 7 }, (_, j) => {
        const u = a + j * Math.PI * 2 / 7;
        const scatter = radius * (.84 + .21 * roll());
        return plantPoint(side, x + scatter * Math.cos(u), Math.max(48, z + scatter * Math.sin(u)),
          y + radius * (.23 + .22 * roll()));
      });
      for (let j = 0; j < rim.length; j++) {
        const next = rim[(j + 1) % rim.length];
        triangle(foliage, foliageColors, crown, next, rim[j], shrubTip, .92 + .11 * roll());
        triangle(foliage, foliageColors, root, rim[j], next, shrubShade, .83 + .11 * roll());
      }
    }
  }

  function coverWallCap(side: number, along: number, outward: number, width: number) {
    const center = plantPoint(side, along, outward, 2.814);
    const patch = Array.from({ length: 7 }, (_, i) => {
      const angle = i * Math.PI * 2 / 7;
      const x = along + Math.cos(angle) * width * (0.63 + 0.37 * roll());
      const z = THREE.MathUtils.clamp(outward + Math.sin(angle) * (0.33 + 0.51 * roll()), 48.03, 49.99);
      return plantPoint(side, x, z, 2.812);
    });
    for (let i = 0; i < patch.length; i++) {
      triangle(foliage, foliageColors, center, patch[(i + 1) % patch.length], patch[i], shrubShade, 0.86 + roll() * 0.2);
    }
  }

  function foot(side: number, along: number, outward: number): number {
    const [x, , z] = plantPoint(side, along, outward, 0);
    return outward < 50 ? 2.8 : hill(x, z);
  }

  // Oblique slabs share the prevailing dip and part in irregular steps.
  // Keep the broad frontmost planes unbroken by small triangles.
  function buttress(side: number, along: number, outward: number, base: number, w: number, d: number, h: number, moss: boolean) {
    const outline = [[-1, -.32], [-.83, -.79], [-.67, -.96], [.57, -.91], [1, -.26], [.62, .87], [-.53, .84]];
    const phase = (roll() - .50) * .36;
    const tilt = -.25 - .47 * roll();
    const notch = .64 + roll() * .19;
    const profile = outline.map(([x, z]) => ({
      x: (x * Math.cos(phase) - z * Math.sin(phase)) * (.94 + roll() * .13),
      z: (x * Math.sin(phase) + z * Math.cos(phase)) * (.93 + roll() * .12),
      fracture: -.17 * x + (roll() - .5) * .08,
    }));
    const rings = [
      { y: 0, scale: 1.08, shift: 0 },
      { y: notch, scale: 1.02, shift: notch },
      { y: 1, scale: .68 + roll() * .19, shift: 1 },
    ].map(({ y, scale, shift }) => profile.map(({ x, z, fracture }) => plantPoint(
      side, along + x * scale * w + tilt * w * shift,
      Math.max(48.065, outward + z * scale * d + shift * d * .19),
      base + h * (y + fracture * shift),
    )));

    for (let i = 0; i < outline.length; i++) {
      const j = (i + 1) % outline.length;
      const shade = .88 + roll() * .18;
      const fissure = i === 0 || i === 5 ? rockCleavage : rockFace;
      const [a, k, p] = rings.map(ring => ring[i]);
      const [b, l, q] = rings.map(ring => ring[j]);
      stone(a, k, b, fissure, shade * .94);
      stone(b, k, l, fissure, shade * .94);
      const lip = moss && i>0 && i<5 ? SurfacePaint.MossySlate : SurfacePaint.Slate;
      stone(k, p, l, fissure, shade, lip);
      stone(l, p, q, fissure, shade, lip);
    }

    // Only the large, damp shelves. Keep a broad unpainted rock plane
    // either side of each fall and preserve the seeded distribution below.
    if (moss && w>3.15 && outward<54) {
      const into = (i:number) => rings.map(ring => ring[i]);
      ivy.cliff(into(2),into(3),tilt<-.47 ? .04 : .29, .46+.24*Math.abs(tilt));
      if (w>5.7 && tilt<-.42) ivy.cliff(into(3),into(4),.04,.59);
    }
    const peakAlong = along + tilt * w;
    const peakDepth = outward + d * .19;
    const y = base + h * .99;
    const cap = plantPoint(side, peakAlong, peakDepth, y);
    const crown = rings[2];
    for (let i = 0; i < outline.length; i++) {
      const growth = moss && i !== 5;
      stone(cap, crown[(i + 1) % outline.length], crown[i], rockCrown, .82 + roll() * .18,
        growth ? SurfacePaint.MossySlate : SurfacePaint.Slate);
    }
    if (moss) {
      shrub(side, peakAlong, peakDepth, y, Math.min(w, 1.28) * (.49 + roll() * .46));
      for (let i = 1; i <= 3; i++) {
        const edge = crown[i];
        const root = cap.map((v, axis) => v * .43 + edge[axis] * .57) as Point;
        tuft(root, .27 + roll() * .36);
      }
    }
  }

  for (const { side, along, width, height, drift } of outcrops) {
    const end = Math.sign(drift);
    // One dominant face sits between a low shoulder and a thinner cleft.
    for (const [offset, stretch, rise] of [[-.54, .33, .65], [-.07, .51, 1.17], [.43, .32, .87]]) {
      const u = along + offset * width + (roll() - .5) * width * .16;
      const r = 50.20 + (1 + offset * end) * .81 + roll() * .80 + Math.abs(offset) * 2.60;
      const h = 1.4 + rise * height * (.83 + roll() * .25);
      buttress(side, u, r, 1.62 + .24 * roll(), width * stretch,
        2.4 + .92 * roll(), h, stretch > .34 || roll() > .50);
    }
    if (height >= 5.1) {
      const u = along + drift * 1.08;
      const r = 55.5 + roll() * 2.65;
      buttress(side, u, r, foot(side, u, r) - 1.2, width * 0.24, 2.9, height * 0.84, true);
      buttress(side, u - end * width * 0.24, r + 1.6, foot(side, u, r) - 1.35, width * 0.21, 3.0, height * 0.63, false);
    }

    // Boulders and scrub collect on the shoulder and along the wall cap.
    for (let i = 0; i < 14; i++) {
      const spread = roll();
      const u = along + end * width * (0.32 + spread * 0.69) + (roll() - 0.5) * 4.5;
      const r = 48.65 + roll() * (3.1 + spread * 2.7);
      const ground = foot(side, u, r);
      if (i < 8) {
        const size = 0.24 + (1 - spread) * (0.51 + roll() * 0.71);
        buttress(side, u, r, ground - size * 0.42, size * (0.68 + roll()), size * 0.9, size * 1.27, false);
      }
      const cover = 0.36 + roll() * 0.79;
      shrub(side, u, r, ground, cover);
      tuft(plantPoint(side, u + cover * 0.64, r, ground), 0.24 + roll() * 0.35);
    }
    for (const offset of [-0.76, 0.28, 0.87]) {
      const u = along + (offset + roll() * 0.23) * width;
      const r = 48.72 + roll() * 0.45;
      coverWallCap(side, u, r, 1.35 + roll() * 1.8);
      shrub(side, u, r, 2.8, 0.67 + roll() * 0.63);
      shrub(side, u + 0.7 + roll() * 0.71, r + 0.22, 2.8, 0.46 + roll() * 0.42);
      tuft(plantPoint(side, u - 0.84, r, 2.8), 0.38 + roll() * 0.54);
    }
  }

  for (const [vertices, paint, plants] of [[positions, colors, false], [foliage, foliageColors, true]] as const) {
    const geometry = new THREE.BufferGeometry();
    if (plants) ivy.append(geometry,foliage,foliageColors);
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(paint, 3));
    geometry.computeVertexNormals();
    const mesh = new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({
      side: plants ? THREE.DoubleSide : THREE.FrontSide,
      polygonOffset: !plants,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -3,
      vertexColors: true,
    }));
    if (!plants) geometry.setAttribute('surfacePaint', new THREE.Uint8BufferAttribute(surfaces, 1));
    weatherSurface(mesh.material, plants ? SurfacePaint.Growth : 'mixed');
    mesh.castShadow = !plants;
    mesh.receiveShadow = true;
    if (plants) swayIvy(mesh);
    landscapeLod(mesh);
    group.add(mesh);
  }
  reflectInLake(group);
  return group;
}
