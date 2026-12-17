import * as THREE from 'three';
import { finishSurface } from '../visuals/SurfaceFinish';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import { meadowHeight } from '../physics/MeadowReactions';
import type { ProceduralMaterialSet } from '../visuals/ProceduralMaterials';
import { SurfacePaint, weatherSurface } from '../visuals/Weathering';
import { castConcrete, concreteFinish, type RuinBlock } from './RuinsConcrete';

type Point = [number, number, number];

// Adjacent colliders share edges and retain the flat climbing and landing planes.
const blocks: RuinBlock[] = [
  { x: 11.55, z: 10, width: 4.5, height: 4.9, depth: 4, kind: 'pier' },
  { x: 8.55, z: 9.3, width: 1.5, height: 2.7, depth: 2.6, kind: 'step' },
  { x: 8.55, z: 11.3, width: 1.5, height: 1.05, depth: 1.4, kind: 'rock' },
  { x: -19.25, z: -28, width: 5.5, height: 8, depth: 6, kind: 'pier' },
  { x: -15.25, z: -29.1, width: 2.5, height: 5.3, depth: 3.8, kind: 'step' },
  { x: -15.25, z: -26.1, width: 2.5, height: 1.9, depth: 2.2, kind: 'rock' },
  // The sill and soffit of this 2.8 m opening clear the tucked capsule.
  { x: 4.5, z: 9.3, width: 1, height: 1.55, depth: 2.6, covered: true, kind: 'step' },
  { x: 5.9, z: 9.3, width: 3.8, height: .63, base: 1.55, depth: 2.6, kind: 'lintel' },
];

const templates = new WeakMap<ProceduralMaterialSet, THREE.Mesh[]>();

export function buildClimbingRuins(physics: PhysicsWorld, mats: ProceduralMaterialSet): void {
  let meshes = templates.get(mats);
  if (!meshes) {
    const details = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    const rock = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .87 });
    weatherSurface(rock, SurfacePaint.MossySlate);
    finishSurface(rock, 'slate');
    const shell = concreteFinish(mats.concretePanel);
    finishSurface(shell, 'concrete');
    meshes = blocks.map((block, i) => {
      const geometry = block.kind === 'rock' ? splitRock(block) : castConcrete(block);
      const mesh = new THREE.Mesh(geometry, block.kind === 'rock' ? rock : shell);
      mesh.castShadow = mesh.receiveShadow = true;
      if (!block.covered) mesh.add(ruinDetails(block, details, 811 + i));
      return mesh;
    });
    templates.set(mats, meshes);
  }
  blocks.forEach(({ x, z, width, height, depth, base = 0, kind }, i) => {
    const half = new THREE.Vector3(width, height, depth).multiplyScalar(.5);
    physics.addStaticBox(new THREE.Vector3(x, base + half.y, z), half, meshes[i].clone(),
      kind === 'rock' ? '苔原岩阶' : kind === 'lintel' ? '低矮检修通道' : '旧高架桥墩', ['ClimbableWall']);
  });
}

function splitRock({ width, height, depth }: RuinBlock): THREE.BufferGeometry {
  const w = width / 2, h = height / 2, d = depth / 2;
  const outline = [[-.9, .7], [.43, 1], [.97, .46], [.88, -.66], [.32, -.97], [-.78, -.87], [-1, -.25]];
  const foot = outline.map(([x, z]): Point => [w * x * .87, -h, d * z * .92]);
  const ledge = outline.map(([x, z], i): Point => [w * x, h * (.08 + .16 * Math.cos(i * 2)), d * z]);
  const crown = outline.map(([x, z], i): Point => [w * x * (.84 + .1 * Math.sin(i * 5)), h - (i % 3) * .025, d * z * .83]);
  const positions: number[] = [], colors: number[] = [];
  const slate = new THREE.Color();
  function face(a: Point, b: Point, c: Point, hex: number): void {
    positions.push(...a, ...b, ...c);
    slate.setHex(hex);
    for (let i = 0; i < 3; i++) colors.push(slate.r, slate.g, slate.b);
  }
  for (let i = 0; i < outline.length; i++) {
    const j = (i + 1) % outline.length;
    face(foot[i], foot[j], ledge[j], i % 2 ? 0x707b87 : 0x778694);
    face(foot[i], ledge[j], ledge[i], 0x80909e);
    face(ledge[i], ledge[j], crown[i], i % 2 ? 0x95a0a5 : 0x8898a5);
    face(ledge[j], crown[j], crown[i], 0xa4a8a4);
    face([0, h, 0], crown[i], crown[j], 0x939d77);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}

/** The cage, hardware and overgrowth share one vertex-coloured draw per block. */
function ruinDetails(block: RuinBlock, material: THREE.Material, seed: number): THREE.Mesh {
  const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const w = block.width / 2, h = block.height / 2, d = block.depth / 2;
  const positions: number[] = [], colors: number[] = [];
  const color = new THREE.Color();
  function triangle(a: Point, b: Point, c: Point, hex: number): void {
    positions.push(...a, ...b, ...c);
    color.setHex(hex);
    for (let i = 0; i < 3; i++) colors.push(color.r, color.g, color.b);
  }
  function quad(a: Point, b: Point, c: Point, d: Point, tint: number): void {
    triangle(a, b, c, tint);
    triangle(a, c, d, tint);
  }
  function tube(points: Point[], start: number, end: number, tint: number, steps: number, sides = 6): void {
    const curve = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)));
    const frames = curve.computeFrenetFrames(steps, false);
    const rings: Point[][] = [];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const center = curve.getPointAt(t);
      const radius = THREE.MathUtils.lerp(start, end, t);
      rings.push(Array.from({ length: sides }, (_, j) => {
        const a = 2 * Math.PI * j / sides;
        return center.clone().addScaledVector(frames.normals[i], radius * Math.cos(a))
          .addScaledVector(frames.binormals[i], radius * Math.sin(a)).toArray();
      }));
    }
    for (let i = 0; i < steps; i++) {
      for (let j = 0; j < sides; j++) {
        const k = (j + 1) % sides;
        quad(rings[i][j], rings[i][k], rings[i + 1][k], rings[i + 1][j], tint);
      }
    }
    for (let j = 1; j < sides - 1; j++) {
      triangle(rings[0][0], rings[0][j + 1], rings[0][j], tint);
      triangle(rings[steps][0], rings[steps][j], rings[steps][j + 1], tint);
    }
  }
  function leaf(x: number, y: number, z: number, length: number, angle: number): void {
    const dx = length * Math.sin(angle), dy = length * Math.cos(angle);
    const lift = length * .29;
    const point: Point = [x, y, z];
    const ridge: Point = [x + dx * .53, y + dy * .53, z + lift];
    const tip: Point = [x + dx, y + dy, z + lift * .4];
    const left: Point = [x + dx * .32 - dy * .36, y + dy * .32 + dx * .36, z + lift * .18];
    const right: Point = [x + dx * .32 + dy * .36, y + dy * .32 - dx * .36, z + lift * .19];
    const tint = rand();
    quad(point, left, tip, ridge, tint < .32 ? 0x687d49 : tint < .81 ? 0x8d9d54 : 0xb3b96c);
    quad(point, ridge, tip, right, tint < .32 ? 0x506540 : tint < .81 ? 0x71844c : 0x93a15c);
  }

  function tuft(cx: number, cy: number, cz: number, radius: number, size: number): void {
    const grass = [0x667948, 0x839451, 0xa0ae63, 0xb5ae67];
    for (let i = 0; i < 53; i++) {
      const angle = rand() * Math.PI * 2;
      const reach = radius * Math.sqrt(rand());
      const x = cx + Math.cos(angle) * reach, z = cz + Math.sin(angle) * reach;
      const width = .012 + rand() * .02;
      const lean = .035 + rand() * .16;
      const rise = size * (.29 + rand() ** 1.4 * .71);
      const stem: Point = [x + lean * .33, cy + rise * .66, z + lean * .17];
      const sideX = Math.cos(angle) * width, sideZ = Math.sin(angle) * width;
      quad([x - sideX, cy, z - sideZ], [x + sideX, cy, z + sideZ],
        [stem[0] + sideX * .51, stem[1], stem[2] + sideZ * .51], stem, grass[i % grass.length]);
      triangle(stem, [stem[0] + sideX * .51, stem[1], stem[2] + sideZ * .51],
        [x + lean, cy + rise, z + lean * .46], grass[(i + 1) % grass.length]);
    }
  }

  if (block.kind === 'pier') {
    const fracture = h > 3 ? 1.84 : 1.43;
    // Four rods and two partly exposed ties follow the concrete envelope.
    // All steel is confined to the failed corner, clear of the mantle.
    for (let i = 0; i < 4; i++) {
      const t = (i + 1) / 5;
      const x = w - fracture * t * .84;
      const z = d - fracture * (1 - t) * .58;
      const y = h * (.26 + t * .24);
      const tip = h + (i === 1 ? .27 : -.18 + rand() * .22);
      tube([[x, y, z], [x - .013, h - .28, z], [x + .24 * t, tip, z - .19 * t]],
        .025, .018, i % 2 ? 0x74635b : 0x835e4d, 7);
    }
    for (const [i, y] of [h * .64, h * .87].entries()) {
      tube([[w - fracture * (.83 + i * .15), y, d - .1], [w - .09, y, d - .1],
        [w - .085, y - .07, d - fracture * (.84 + i * .14)]], .023, .017, 0x684f43, 10);
    }

    // Ivy roots sit in the cap seam. Only the occasional runner reaches
    // down the front face, leaving a clean space for the climbing stripe.
    const rootX = -w + .46;
    for (const [span, drop, fullness] of [[-.21, .89, 22], [.14, 1.3, 33], [.52, .54, 16]]) {
      const sweep = span < 0 ? -.22 : .25;
      const path = new THREE.CatmullRomCurve3([
        new THREE.Vector3(rootX + span - .1, h + .018, d - .49),
        new THREE.Vector3(rootX + span, h + .037, d - .17),
        new THREE.Vector3(rootX + span + .065, h - .15, d + .05),
        new THREE.Vector3(rootX + span - sweep * .4, h - drop * .61, d + .07),
        new THREE.Vector3(rootX + span + sweep, h - drop, d + .033),
      ]);
      tube(path.points.map(p => p.toArray()), .027, .009, 0x65644a, 11, 5);
      for (let j = 0; j < fullness; j++) {
        const t = .2 + rand() ** 1.52 * .8;
        const [x, y, z] = path.getPointAt(t).toArray();
        leaf(x + (rand() - .5) * .37 * (1 - .65 * t), y + (rand() - .5) * .15,
          z + rand() * .045, .095 + rand() * .15 * (1 - .35 * t), Math.PI * (.53 + rand() * 1.02));
      }
    }
    const earthX = rootX - .35, earthZ = d + .31;
    const earthY = meadowHeight(block.x + earthX, block.z + earthZ) - h;
    const shoot = new THREE.CatmullRomCurve3([
      new THREE.Vector3(earthX - .3, earthY - .015, earthZ + .36),
      new THREE.Vector3(earthX, earthY + .13, earthZ),
      new THREE.Vector3(rootX, earthY + .31, d + .04),
      new THREE.Vector3(rootX + .14, earthY + .62, d + .06),
      new THREE.Vector3(rootX + .36, earthY + .84, d + .035),
    ]);
    tube(shoot.points.map(p => p.toArray()), .036, .008, 0x635a41, 9, 5);
    for (let i = 0; i < 19; i++) {
      const [x, y, z] = shoot.getPointAt(.22 + rand() * .78).toArray();
      leaf(x + (rand() - .5) * .23, y, z, .10 + rand() * .11, Math.PI * (rand() - .5));
    }
    tuft(earthX - .21, earthY - .018, earthZ + .25, .36, .25);
  }

  if (block.kind === 'pier') {
    tuft(-w + .43, h - .018, d - .43, .35, .27);
    tuft(-w + .36, h - .022, -d + .46, .28, .19);
    tuft(w - .62, h - .015, -d + .52, .3, .25);
    tuft(-w + .95, h - .015, d - .32, .22, .18);
  } else if (block.kind === 'lintel') {
    tuft(-w + .24, h - .013, d - .27, .18, .14);
    tuft(w - .65, h - .013, -d + .26, .17, .12);
  } else {
    tuft(-w * .36, h - .023, d * .45, Math.min(w, d) * .25, .25);
    tuft(w * .25, h - .023, -d * .34, Math.min(w, d) * .22, .19);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, material);
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}
