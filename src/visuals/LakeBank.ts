import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { getBrushField } from './BrushField';
import type { WaterBounds } from './InteractiveWater';

type Point = [number, number, number];
type Side = { x: number; z: number; dx: number; dz: number; length: number };
type Pocket = { at: number; reach: number; span: number; reeds: number; curb?: boolean; drain?: 'grate' | 'pipe' };

// North, east, south and west in order. Gaps face the island and the climb approach.
const pockets: readonly Pocket[][] = [
  [{ at: .18, reach: .88, span: 1.7, reeds: 38 },
    { at: .54, reach: 1.02, span: 1.9, reeds: 28, curb: true, drain: 'pipe' },
    { at: .91, reach: .63, span: 1.3, reeds: 25 }],
  [{ at: .12, reach: .55, span: 1.24, reeds: 31, curb: true },
    { at: .29, reach: .83, span: 1.7, reeds: 42 },
    { at: .73, reach: 1.13, span: 1.7, reeds: 52, curb: true, drain: 'grate' },
    { at: .94, reach: .67, span: 1.05, reeds: 28 }],
  [{ at: .16, reach: .68, span: 1.35, reeds: 37 },
    { at: .31, reach: .56, span: 1.32, reeds: 25, curb: true },
    { at: .75, reach: .84, span: 1.7, reeds: 46 },
    { at: .92, reach: .56, span: 1.2, reeds: 24 }],
  [{ at: .17, reach: .72, span: 1.55, reeds: 40 },
    { at: .46, reach: .87, span: 1.8, reeds: 30, curb: true },
    { at: .77, reach: .62, span: 1.5, reeds: 29 }],
];

function point(side: Side, along: number, y: number, inward: number): Point {
  return [side.x + side.dx * along - side.dz * inward, y,
    side.z + side.dz * along + side.dx * inward];
}

// Paint each part with per-vertex colour, then submit a single mesh per material.
class Batch {
  private readonly positions: number[] = [];
  private readonly colors: number[] = [];
  private readonly color = new THREE.Color();

  triangle(a: Point, b: Point, c: Point, ca: number, cb = ca, cc = ca): void {
    this.positions.push(...a, ...b, ...c);
    for (const hex of [ca, cb, cc]) {
      this.color.setHex(hex);
      this.colors.push(this.color.r, this.color.g, this.color.b);
    }
  }

  quad(a: Point, b: Point, c: Point, d: Point, top: number, bottom = top): void {
    this.triangle(a, b, c, top, top, bottom);
    this.triangle(a, c, d, top, bottom, bottom);
  }

  mesh(material: THREE.Material, shadows = false, smooth = false): THREE.Mesh {
    const faces = new THREE.BufferGeometry();
    faces.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    faces.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3));
    const geometry = smooth ? mergeVertices(faces) : faces;
    geometry.computeVertexNormals();
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = shadows;
    mesh.receiveShadow = true;
    return mesh;
  }
}

// Both the bank mesh and the still-water contour use these half-metre sections.
function shelfSection(length: number, index: number, u: number) {
  const t = length * u;
  const endFade = Math.sin(Math.PI * u) ** .43;
  const headland = Math.max(...pockets[index].map(({ at, span, reach }) => {
    const distance = (t - at * length) / span;
    return reach * Math.exp(-distance * distance);
  }));
  const corner = THREE.MathUtils.smoothstep(Math.min(t, length - t), 0, 1.35);
  const shore = .18 + headland * .87 * corner + endFade * (.17 * Math.sin(t * 1.07 + index) + .045 * Math.cos(t * 3.2));
  const rise = .029 + headland * .036 * corner;
  return { t, endFade, crest: shore - .28, rise, toe: shore + .08, bed: shore + .43 };
}

const toeDepth = .018;

/** Signed shore clearance in metres for the lake's XZ grid, positive over
 * water. Sample the four profiles once, then take the closest axis at each
 * vertex. The first row of a plane rotated -90 degrees about X is north. */
export function shoreDistanceGrid(width: number, depth: number, nx: number, nz: number): THREE.BufferAttribute {
  function profile(length: number, divisions: number, side: number) {
    const samples = new Float32Array(divisions + 1);
    const sections = Math.ceil(length * 2);
    let j = 0, start = 0, previous = 0;
    for (let i = 0; i <= sections; i++) {
      const u = i / sections;
      const { crest, toe, rise } = shelfSection(length, side, u);
      const inset = THREE.MathUtils.lerp(crest, toe, rise / (rise + toeDepth));
      // Undo the miter used by row() before resampling at water vertices.
      const end = THREE.MathUtils.lerp(inset, length - inset, u);
      while (j <= divisions && j * length / divisions <= end) {
        const v = i === 0 ? 1 : (j * length / divisions - start) / (end - start);
        samples[j++] = THREE.MathUtils.lerp(previous, inset, v);
      }
      previous = inset;
      start = end;
    }
    return samples.fill(previous, j);
  }
  const north = profile(width, nx, 0), east = profile(depth, nz, 1);
  const south = profile(width, nx, 2), west = profile(depth, nz, 3);
  const grid = new Float32Array((nx + 1) * (nz + 1));
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
    const x = i * width / nx, z = j * depth / nz;
    grid[j * (nx + 1) + i] = Math.min(z - north[i], width - x - east[j],
      depth - z - south[nx - i], x - west[nz - j]);
  }
  return new THREE.BufferAttribute(grid, 1);
}

function addShelf(batch: Batch, side: Side, y: number, index: number): void {
  const sections = Math.ceil(side.length * 2);
  const dry = new THREE.Color(0x89905c);
  const peat = new THREE.Color(0x384848);
  const verge = new THREE.Color();
  let previous: Point[] | undefined;
  let previousColors: number[] = [];
  for (let i = 0; i <= sections; i++) {
    const u = i / sections;
    const { t, endFade, crest, rise, toe, bed } = shelfSection(side.length, index, u);
    const drift = .5 + .5 * Math.sin(t * 1.39 + index * 3.6);
    const outer = -1.51 - .45 * endFade * drift;
    // Each row shares the two mitered corners with the next side.
    const row = (d: number, h: number) => point(side, THREE.MathUtils.lerp(d, side.length - d, u), h, d);
    const strip = [row(outer, -.013), row(-.61, y - .017), row(crest, y + rise),
      row(toe, y - toeDepth), row(bed, .039)];
    const colors = [0x657544, verge.lerpColors(peat, dry, .62 + .36 * drift).getHex(),
      verge.lerpColors(peat, dry, .28 + .45 * drift).getHex(), 0x28463d, 0x4e7161];
    if (previous) {
      for (let k = 0; k < strip.length - 1; k++) {
        batch.triangle(previous[k], strip[k + 1], strip[k], previousColors[k], colors[k + 1], colors[k]);
        batch.triangle(previous[k], previous[k + 1], strip[k + 1], previousColors[k], previousColors[k + 1], colors[k + 1]);
      }
    }
    previous = strip;
    previousColors = colors;
  }
}

const rockOutline = [[-.48, -.24], [-.29, -.47], [.30, -.49], [.51, -.14], [.43, .29], [.19, .48], [-.33, .44], [-.54, .13]];
const curbOutline = [[-.50, -.40], [-.31, -.48], [.39, -.47], [.50, -.35], [.45, .15], [.51, .43], [-.41, .46], [-.49, .27]];

function addSlab(batch: Batch, side: Side, t: number, v: number, width: number, depth: number,
  top: number, yaw: number, curb: boolean, random: () => number): void {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const outline = curb ? curbOutline : rockOutline;
  const heights = outline.map(() => (random() - .5) * (curb ? .022 : .059));
  const layers: [number, number, number][] = [
    [1, -.038, 0x264541], [1, top * .46, 0x375550],
    [1.02, top * .63, 0x4d665a], [.92, top * .72, 0x465c53], [.87, top, 0x899582],
  ];
  const rings = layers.map(([size, height], layer) => outline.map(([x, z], i) => {
    const a = size * x * width, b = size * z * depth;
    return point(side, t + a * c - b * s, height + heights[i] * layer / 4, v + a * s + b * c);
  }));
  const center = point(side, t, top + .012, v);
  for (let i = 0; i < outline.length; i++) {
    const j = (i + 1) % outline.length;
    for (let level = 1; level < layers.length; level++) {
      const upper = rings[level], lower = rings[level - 1];
      batch.quad(upper[i], upper[j], lower[j], lower[i], layers[level][2], layers[level - 1][2]);
    }
    const cap = rings[rings.length - 1];
    const moss = i >= 5 || (i >= 3 && random() < .42);
    const tint = moss ? (i % 2 ? 0x84934a : 0x9ba658) : curb ? 0xa8ac98 : i % 2 ? 0x9aa18d : 0x8d9889;
    batch.triangle(center, cap[j], cap[i], curb ? 0xa4a78f : 0x95a087, tint, tint);
  }
}

function addReed(batch: Batch, side: Side, t: number, v: number, h: number, random: () => number, base = .026): void {
  const angle = random() * Math.PI * 2;
  const width = .033 + random() * .055;
  const bend = h * (.14 + random() * .53);
  const lean = bend * Math.sin(angle), sway = bend * Math.cos(angle);
  const bone = (p: number, edge: number) => point(side, t + lean * p * p + edge * width * Math.cos(angle),
    base + h * p, v + sway * p * p - edge * width * Math.sin(angle));
  const bright = random() < .56;
  const mid = bright ? 0x78943b : 0x608d49;
  const tip = bright ? 0xd7d576 : 0xaec162;
  batch.quad(bone(.53, -.5), bone(.53, .5), bone(0, .24), bone(0, -.24), mid, 0x244c42);
  batch.triangle(bone(.53, -.5), bone(.53, .5), bone(1, 0), mid, mid, tip);
}

function addSeedHead(batch: Batch, side: Side, t: number, v: number, h: number): void {
  for (const cross of [false, true]) {
    const at = (y: number, w: number) => point(side, t + (cross ? 0 : w) + y * .15, y, v + (cross ? w : 0));
    batch.quad(at(h, -.012), at(h, .012), at(.018, .014), at(.018, -.014), 0x928541, 0x2e5743);
    batch.quad(at(h + .12, -.017), at(h + .12, .017), at(h - .036, .028), at(h - .036, -.025), 0xc7a25e, 0x78613c);
    batch.triangle(at(h + .12, -.017), at(h + .12, .017), at(h + .147, 0), 0xc7a25e);
  }
}

function addGrate(batch: Batch, side: Side, t: number, v: number, y: number): void {
  const at = (a: number, h: number, b: number) => point(side, t + a, y + h, v + b);
  batch.quad(at(-.49, 0, -.25), at(-.49, 0, .25), at(.49, 0, .25), at(.49, 0, -.25), 0x263535);
  for (const a of [-.44, -.30, -.16, -.02, .12, .26, .40]) {
    const hue = a < .15 ? 0x7b6853 : 0x60766a;
    batch.quad(at(a, .014, -.21), at(a, .014, .21), at(a + .045, .014, .21), at(a + .045, .014, -.21), hue);
  }
  for (const d of [-.25, .225]) {
    batch.quad(at(-.49, .02, d), at(-.49, .02, d + .028), at(.49, .02, d + .028), at(.49, .02, d), 0x9b8260);
  }
}

function addPipe(batch: Batch, side: Side, t: number, v: number, y: number): void {
  const at = (angle: number, radius: number, d: number) =>
    point(side, t + Math.cos(angle) * radius, y + Math.sin(angle) * radius, v + d);
  const center = point(side, t, y, v - .13);
  for (let i = 0; i < 14; i++) {
    const a = i * Math.PI / 7, b = (i + 1) * Math.PI / 7;
    const trim = i < 7 ? 0x879087 : 0x4d665d;
    batch.quad(at(b, .28, 0), at(a, .28, 0), at(a, .28, -.41), at(b, .28, -.41), trim, 0x5b6b60);
    batch.quad(at(a, .28, 0), at(b, .28, 0), at(b, .218, .02), at(a, .218, .02), trim, 0x5e6253);
    batch.quad(at(a, .218, .02), at(b, .218, .02), at(b, .204, -.13), at(a, .204, -.13), 0x575e51, 0x273e3b);
    batch.triangle(center, at(a, .204, -.13), at(b, .204, -.13), 0x233331);
  }
}

/** The weathered shoreline dresses the meadow above its original wading floor. */
export function buildLakeBank({ minX, maxX, minZ, maxZ, surfaceY }: WaterBounds): THREE.Group {
  const w = maxX - minX, d = maxZ - minZ;
  const sides: Side[] = [
    { x: minX, z: minZ, dx: 1, dz: 0, length: w }, { x: maxX, z: minZ, dx: 0, dz: 1, length: d },
    { x: maxX, z: maxZ, dx: -1, dz: 0, length: w }, { x: minX, z: maxZ, dx: 0, dz: -1, length: d },
  ];
  const earth = new Batch(), stone = new Batch(), reeds = new Batch(), iron = new Batch();
  let seed = 23041;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;

  sides.forEach((side, index) => {
    addShelf(earth, side, surfaceY, index);
    for (const pocket of pockets[index]) {
      const t = pocket.at * side.length;
      if (pocket.curb) {
        addSlab(stone, side, t - .72, .03, 1.45, .63, .31, -.045, true, random);
        addSlab(stone, side, t + .62, .15, 1.06, .67, .27, .085, true, random);
      }
      if (pocket.drain === 'grate') {
        addSlab(stone, side, t + .48, .58, 1.31, .77, .352, .035, true, random);
        addGrate(iron, side, t + .48, .58, .378);
      }
      if (pocket.drain === 'pipe') {
        addSlab(stone, side, t + .25, .75, 1.27, .84, .31, -.12, true, random);
        addPipe(iron, side, t + .22, 1.26, .287);
      }
      // Split shelves slump toward the lake and get thinner at the ends of each pocket.
      for (let i = 0; i < 8; i++) {
        const spread = (i / 7 - .5) * 3.1;
        const wet = i % 3 !== 0;
        const offset = wet ? pocket.reach * .79 + random() * .34 : -.45 + random() * .32;
        const width = .34 + .7 * random() + .32 * (1 - Math.abs(spread) / 1.55);
        const height = wet ? .16 + .125 * random() : .24 + .095 * random();
        addSlab(stone, side, t + spread + (random() - .5) * .38, offset, width,
          .34 + .48 * random(), height, (random() - .5) * .65, false, random);
      }
      // Reed heads flank the masonry and leave space around the exposed ironwork.
      for (let i = 0; i < pocket.reeds; i++) {
        const clump = i % 3;
        const u = (clump - 1) * .84 + (random() - .5) * .78;
        const spread = u + (pocket.drain && u >= 0 ? .83 : 0);
        const v = (clump === 1 ? -.65 : .38) + (random() - .5) * .66;
        const h = .29 + random() ** 1.65 * (.48 + pocket.reach * .42);
        addReed(reeds, side, t + spread, v, h, random);
        if (i % 9 === 0) addSeedHead(reeds, side, t + spread, v, h * .85 + .11);
      }
      for (let i = 0; i < 18; i++) {
        const u = (random() - .5) * pocket.span * 2.25;
        const v = -.72 + (random() - .5) * .76;
        addReed(reeds, side, t + u, v, .16 + random() * .25, random, .058);
      }
    }
  });

  // Break the bank into dark wet slate and dry ochre, keeping the same
  // shared strip and the same number of draws along all four shores.
  const soil = new THREE.MeshLambertMaterial({ vertexColors: true });
  soil.onBeforeCompile = shader => {
    shader.uniforms.uPigment = { value: getBrushField() };
    shader.vertexShader = 'varying vec2 bankXZ;\n' + shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      bankXZ = position.xz;
    `);
    shader.fragmentShader = 'varying vec2 bankXZ; uniform sampler2D uPigment;\n' +
      shader.fragmentShader.replace('#include <color_fragment>', `
        #include <color_fragment>
        vec4 wash = texture2D(uPigment, bankXZ * vec2(.086,.15));
        vec4 chip = texture2D(uPigment, bankXZ.yx * vec2(.46,.37));
        float peat = smoothstep(.32,.52, .6*wash.r + .22*wash.g + .18*chip.g);
        diffuseColor.rgb *= .35 + .54 * peat + .32 * chip.g;
        diffuseColor.rgb += vec3(.109,.11,.09) * (chip.a + .78*wash.a) * peat;
      `);
  };
  const group = new THREE.Group();
  group.name = 'Frost Lake shoreline';
  group.add(
    earth.mesh(soil, false, true),
    stone.mesh(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .84 }), true),
    reeds.mesh(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, emissive: 0x172209 })),
    iron.mesh(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .68, metalness: .25 }), true)
  );
  return group;
}
