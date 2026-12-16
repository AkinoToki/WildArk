import * as THREE from 'three';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import { meadowHeight } from '../physics/MeadowReactions';
import type { ProceduralMaterialSet } from '../visuals/ProceduralMaterials';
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
    const rock = mats.boulderRock.clone();
    rock.vertexColors = rock.flatShading = true;
    rock.color.setHex(0xffffff);
    const shell = concreteFinish(mats.concretePanel);
    meshes = blocks.map((block, i) => {
      const geometry = block.kind === 'rock' ? splitRock(block) : castConcrete(block);
      const mesh = new THREE.Mesh(geometry, block.kind === 'rock' ? rock : shell);
      mesh.castShadow = mesh.receiveShadow = true;
      if (block.kind === 'lintel' && mats.hazardYellow) {
        const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.8, .18, block.depth + .014), mats.hazardYellow);
        stripe.position.set(.5, -.2, 0);
        stripe.receiveShadow = true;
        mesh.add(stripe);
      }
      if (!block.covered && block.kind !== 'lintel') mesh.add(ruinDetails(block, details, 811 + i));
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

function splitRock({ width, height, depth }: RuinBlock): THREE.BoxGeometry {
  const rock = new THREE.BoxGeometry(width, height, depth, 4, 4, 4);
  const p = rock.getAttribute('position'), colors = [];
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const t = y / height;
    const grain = Math.sin(x * 13 + y * 8 + z * 12);
    const corner = THREE.MathUtils.smoothstep(Math.abs(x / width * z / depth), .10, .25);
    const chip = 1 - corner * (.14 + grain * .1);
    const ledge = Math.abs(t) < .45 ? .11 * Math.sin(x * 3 + z * 2) : 0;
    const layered = 1 - (t === 0 ? .085 : .014) * (1 + grain * .8);
    p.setXYZ(i, x * chip * layered, y + ledge, z * chip * layered);
    const ledgeTint = t > .48 ? 0x9ba477 : t > .14 ? 0x92937b : t > -.21 ? 0x69736c : 0x58675d;
    const tint = new THREE.Color(ledgeTint);
    tint.multiplyScalar(1 + grain * .35);
    colors.push(tint.r, tint.g, tint.b);
  }
  rock.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  return rock;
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
    quad(point, left, tip, ridge, tint < .32 ? 0x58773e : tint < .81 ? 0x809747 : 0xb0ba61);
    quad(point, ridge, tip, right, tint < .32 ? 0x3f6239 : tint < .81 ? 0x5c8045 : 0x869d52);
  }

  if (block.kind === 'pier') {
    const north = h > 3;
    const fracture = north ? 1.34 : .93;
    // The infill has fallen away from one corner. Leftover steel follows the
    // original envelope and leaves the roof's centre clear for the mantle.
    for (let i = 0; i < 4; i++) {
      const t = (i + 1) / 5;
      const x = w - fracture * t * .82;
      const z = d - fracture * (1 - t) * .52;
      const low = h * (.50 + t * .12);
      const tip = h + (i === 1 ? .25 : -.09 + rand() * .14);
      tube([[x, low, z], [x, h - .22, z], [x + .13 * t, tip, z - .08 * t]], .025, .018, i % 2 ? 0x756052 : 0x855947, 5);
    }
    for (let i = 0; i < 3; i++) {
      const y = h * (.66 + i * .125);
      tube([[w - fracture * (i === 2 ? 1.04 : .8), y, d - .075], [w - .07, y, d - .075],
        [w - .07, y - .08, d - fracture * (.54 + i * .23)]], .026, .021, 0x644c42, 11);
    }
    // Socket plates and hex heads at the lifting points of the upper course.
    for (const x of [-w + .84, w * .38]) {
      const y = h * .52;
      quad([x - .14, y - .15, d + .016], [x + .14, y - .15, d + .016],
        [x + .14, y + .15, d + .016], [x - .14, y + .15, d + .016], 0x464d48);
      for (const offset of [-.085, .085]) {
        tube([[x, y + offset, d + .015], [x, y + offset, d + .046]], .033, .032, 0x82745e, 1);
      }
    }

    // One plant starts in the meadow, grips a vertical joint, then fans out
    // laterally along the cap. Branches and ivy remain at the outside corner.
    const rootX = -w + (north ? .5 : .32);
    const earthX = rootX - .27, earthZ = d + .43;
    const earthY = meadowHeight(block.x + earthX, block.z + earthZ) - h;
    const stem: Point[] = [
      [earthX, earthY - .05, earthZ], [rootX - .13, earthY + .17, d + .25],
      [rootX + .22, -h * .76, d + .035], [rootX + .29, -h * .46, d + .043],
      [rootX + .09, -.02, d + .043], [rootX - .23, h * .39, d + .037],
      [rootX + .04, h * .72, d + .029], [rootX + .3, h - .12, d + .028],
      [rootX + .23, h + .03, d - .12], [rootX - .11, h + .018, d - .52],
    ];
    tube(stem, north ? .124 : .109, .022, 0x736548, 36, 7);
    tube(stem.map(([x, y, z], i) => [x - .072 - Math.sin(i * .7) * .055, y, z + .013]),
      .044, .009, 0x88794f, 31, 5);
    for (const side of [-1, 1]) {
      const x = earthX + side * (.3 + rand() * .37), z = earthZ + .34 + rand() * .18;
      const y = meadowHeight(block.x + x, block.z + z) - h;
      tube([[x, y - .028, z], [(x + earthX) / 2, y + .032, (z + earthZ) / 2], stem[1]], .018, .085, 0x4e4a33, 7);
    }
    for (let i = 2; i < 8; i++) {
      const [x, y] = stem[i];
      const side = i % 2 ? -1 : 1;
      const reach = side * (.23 + rand() * .38);
      const rise = (.31 + rand() * .53) * (i === 7 ? -1 : 1);
      tube([[x, y, d + .07], [x + reach * .57, y + rise * .33, d + .087],
        [x + reach, y + rise, d + .029]], .032, .009, 0x56613a, 7, 5);
      for (let j = 0; j < 29; j++) {
        const t = rand();
        leaf(x + reach * t + (rand() - .5) * .16, y + rise * (t * .76 + t ** 4 * .24) + (rand() - .5) * .18,
          d + .051 + rand() * .034, .115 + rand() * .14, Math.PI * (.43 + rand() * 1.28));
      }
    }
    for (const [span, drop] of [[-.21, .6], [.37, 1.06], [.68, .65]]) {
      const runner = new THREE.CatmullRomCurve3([
        new THREE.Vector3(...stem[8]), new THREE.Vector3(rootX + span, h + .023, d - .063),
        new THREE.Vector3(rootX + span * 1.1, h - .14, d + .059),
        new THREE.Vector3(rootX + span * 1.13 - .09, h - drop * .51, d + .053),
        new THREE.Vector3(rootX + span * 1.4 - .1, h - drop, d + .024),
      ]);
      tube(runner.points.map(p => p.toArray()), .034, .008, 0x637247, 12, 5);
      for (let j = 0; j < 46; j++) {
        const [x, y, z] = runner.getPoint(rand()).toArray();
        leaf(x + (rand() - .5) * .18, y + (rand() - .5) * .1, z + rand() * .05,
          .12 + rand() * .17, Math.PI * (.42 + rand() * 1.27));
      }
    }
  }

  // Tufts sit back from the arris and leave bare concrete between patches.
  const patches: [number, number, number][] = block.kind === 'pier'
    ? [[-w + .34, d - .42, .51], [-w + .32, -d + .48, .49], [w - .45, -d + .58, .45]]
    : [[-w + .26, d - .31, .31], [w - .28, -d + .33, .33]];
  for (const [cx, cz, r] of patches) {
    for (let i = 0; i < 84; i++) {
      const angle = rand() * Math.PI * 2, reach = r * Math.sqrt(rand());
      const x = THREE.MathUtils.clamp(cx + Math.cos(angle) * reach, -w + .18, w - .18);
      const z = THREE.MathUtils.clamp(cz + Math.sin(angle) * reach, -d + .18, d - .18);
      const width = .012 + rand() * .018;
      triangle([x - width, h, z], [x + width, h, z + width],
        [x + .07 * Math.cos(angle), h + .043 + rand() * .16, z + .075 * Math.sin(angle)],
        i % 3 ? 0x697e3a : 0x98a956);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, material);
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}
