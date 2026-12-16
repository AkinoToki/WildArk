import * as THREE from 'three';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import type { ProceduralMaterialSet } from '../visuals/ProceduralMaterials';

type Block = { x: number; z: number; width: number; height: number; depth: number; base?: number; covered?: boolean; kind: 'pier' | 'step' | 'rock' | 'lintel' };
type Point = [number, number, number];

// Adjacent solids share edges. Leave the centre of each south face uninterrupted
// from the turf to the lip, and keep the landing clear of protruding metalwork.
const blocks: Block[] = [
  { x: 11.55, z: 10, width: 4.5, height: 4.9, depth: 4, kind: 'pier' },
  { x: 8.55, z: 9.3, width: 1.5, height: 2.7, depth: 2.6, kind: 'step' },
  { x: 8.55, z: 11.3, width: 1.5, height: 1.05, depth: 1.4, kind: 'rock' },
  { x: -19.25, z: -28, width: 5.5, height: 8, depth: 6, kind: 'pier' },
  { x: -15.25, z: -29.1, width: 2.5, height: 5.3, depth: 3.8, kind: 'step' },
  { x: -15.25, z: -26.1, width: 2.5, height: 1.9, depth: 2.2, kind: 'rock' },
  // A 2.8 m wide maintenance opening beside the spawn-side pier. The intact
  // soffit clears the tucked capsule while blocking the standing capsule.
  { x: 4.5, z: 9.3, width: 1, height: 1.55, depth: 2.6, covered: true, kind: 'step' },
  { x: 5.9, z: 9.3, width: 3.8, height: .63, base: 1.55, depth: 2.6, kind: 'lintel' },
];

// Reuse all GPU resources after a sandbox reset.
const templates = new WeakMap<ProceduralMaterialSet, THREE.Mesh[]>();

export function buildClimbingRuins(physics: PhysicsWorld, mats: ProceduralMaterialSet): void {
  let meshes = templates.get(mats);
  if (!meshes) {
    const trim = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    trim.shadowSide = THREE.BackSide;
    const rock = mats.boulderRock.clone();
    rock.vertexColors = true;
    rock.flatShading = true;
    rock.color.setHex(0xffffff);
    const shell = mats.concretePanel.clone();
    if (typeof document !== 'undefined') {
      shell.map = weatheredConcrete();
      shell.bumpMap = shell.map;
      shell.bumpScale = .012;
    }
    meshes = blocks.map((block, i) => {
      const { width, height, depth, kind } = block;
      const geometry = kind === 'rock' ? splitRock(block) : new THREE.BoxGeometry(width, height, depth);
      // Wrap the broken panel around its corner. Keep decks and buttresses
      // clear of wayfinding paint so the primary approach reads from spawn.
      const uv = geometry.getAttribute('uv'), normal = geometry.getAttribute('normal');
      for (let j = 0; j < uv.count; j++) {
        const u = uv.getX(j);
        if (normal.getY(j)) uv.setXY(j, .3 + .37 * u, .36 + .14 * uv.getY(j));
        else if (kind === 'step' || kind === 'lintel') uv.setX(j, .27 + .38 * u);
        else if (normal.getX(j) > 0) uv.setX(j, 1 - .71 * u);
        else if (normal.getX(j) < 0) uv.setX(j, .33 + .38 * u);
        else if (normal.getZ(j) < 0) uv.setX(j, .26 + .45 * u);
      }
      const mesh = new THREE.Mesh(geometry, kind === 'rock' ? rock : shell);
      mesh.castShadow = mesh.receiveShadow = true;
      if (kind === 'lintel' && mats.hazardYellow) {
        const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.8, .18, depth + .014), mats.hazardYellow);
        stripe.position.set(.5, -.2, 0);
        mesh.add(stripe);
      }
      if (!block.covered) mesh.add(overgrowth(block, trim, 831 + i));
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

// Preserve the flat landing and four contact planes while chipping the corners
// of the stone and varying the mineral colours along shallow seams.
function splitRock({ width, height, depth }: Block): THREE.BoxGeometry {
  const rock = new THREE.BoxGeometry(width, height, depth, 4, 4, 4);
  const p = rock.getAttribute('position'), colors = [];
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const grain = Math.sin(x * 16 + y * 13 + z * 7);
    const corner = Math.abs(x / width * z / depth) > .22;
    const chip = corner ? 1 - (.085 + grain * .044) : 1;
    const ridge = Math.abs(y / height) < .45 ? .105 * Math.sin(x * 3 + z * 2) : 0;
    p.setXYZ(i, x * chip, y + ridge, z * chip);
    const tint = new THREE.Color(y / height > .49 ? 0x8e9566 : y > 0 ? 0x7e8274 : 0x535b59);
    tint.multiplyScalar(.9 + grain * .24);
    colors.push(tint.r, tint.g, tint.b);
  }
  rock.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  return rock;
}

/** Rain-darkened concrete, fractured cover with exposed reinforcement and faded wayfinding paint. */
function weatheredConcrete(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  let seed = 58091;
  const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const wall = ctx.createLinearGradient(0, 0, 0, 512);
  wall.addColorStop(0, '#606954');
  wall.addColorStop(.1, '#b6b6a6');
  wall.addColorStop(.35, '#d6d2c1');
  wall.addColorStop(.79, '#b3b1a5');
  wall.addColorStop(1, '#5a6353');
  ctx.fillStyle = wall;
  ctx.fillRect(0, 0, 512, 512);
  ctx.fillStyle = '#434c4c';
  ctx.fillRect(0, 58, 512, 54);
  ctx.fillStyle = '#d99d28';
  ctx.fillRect(0, 102, 512, 10);
  ctx.fillRect(58, 0, 49, 512);
  ctx.fillStyle = '#f1edcf';
  for (const y of [193, 219]) ctx.fill(new Path2D(`M45 ${y} l37 -21 37 21 v13 l-37 -21 -37 21 Z`));
  for (const x of [0, 167, 333, 510]) {
    ctx.fillStyle = '#575d5688';
    ctx.fillRect(x, 0, 2, 512);
    ctx.fillStyle = '#f1edd588';
    ctx.fillRect(x + 2, 0, 1, 512);
    for (const y of [35, 132, 236, 281, 485]) {
      ctx.fillStyle = '#3d433eaa';
      ctx.beginPath(); ctx.arc(x + 12, y, 2.6, 0, 2 * Math.PI); ctx.fill();
    }
  }
  ctx.fillStyle = '#43494299';
  ctx.fillRect(0, 256, 512, 3);
  for (let i = 0; i < 600; i++) {
    ctx.fillStyle = i % 3 ? '#4b4f3711' : '#edecd81a';
    ctx.fillRect(rand() * 512, i < 240 ? 0 : rand() * 512, 1 + rand() ** 3 * 30, rand() ** 2 * 195);
  }
  // Broken cover reveals the rusted grid beneath, with cracks branching outward.
  const cavity = new Path2D('M327 0 H512 V184 L500 179 480 220 459 207 445 157 428 168 392 113 388 71 360 67 366 26Z');
  ctx.strokeStyle = '#e1dcca';
  ctx.lineWidth = 12;
  ctx.stroke(cavity);
  ctx.strokeStyle = '#50534b';
  ctx.lineWidth = 2;
  ctx.stroke(new Path2D('M397 92L356 154 357 185 324 225 310 282 310 221 350 179 344 148Z M356 154L317 132 305 103 263 95 M481 164L434 263 428 308 378 349 373 387 324 445'));
  ctx.fillStyle = '#505751';
  ctx.fill(cavity);
  ctx.save();
  ctx.clip(cavity);
  for (let i = 0; i < 6; i++) {
    ctx.fillStyle = '#2e3130';
    ctx.fillRect(340 + i * 31, 0, 7, 220);
    ctx.fillRect(325, 15 + i * 37, 187, 8);
    ctx.fillStyle = '#986041';
    ctx.fillRect(340 + i * 31, 0, 3, 220);
    ctx.fillRect(325, 15 + i * 37, 187, 3);
  }
  ctx.restore();
  for (let i = 0; i < 3800; i++) {
    ctx.fillStyle = i % 2 ? '#51544d35' : '#e6dfcd55';
    ctx.fillRect(rand() * 512, rand() * 512, 1 + rand() * 6, 1 + rand() ** 4 * 7);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

// Batch the grass, cascading foliage and bent rods into one static mesh per solid.
function overgrowth(block: Block, material: THREE.Material, seed: number): THREE.Mesh {
  const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const positions: number[] = [], colors: number[] = [];
  const color = new THREE.Color();
  function triangle(a: Point, b: Point, c: Point, hex: number): void {
    positions.push(...a, ...b, ...c);
    color.setHex(hex);
    for (let i = 0; i < 3; i++) colors.push(color.r, color.g, color.b);
  }
  function quad(a: Point, b: Point, c: Point, d: Point, hex: number): void {
    triangle(a, b, c, hex);
    triangle(a, c, d, hex);
  }
  const w = block.width / 2, h = block.height / 2, d = block.depth / 2;
  for (let side = 0; side < 4; side++) {
    const r = side % 2 ? d : w;
    const point = (u: number, v: number, offset: number): Point => {
      if (side === 0) return [u, h + v, d + offset];
      if (side === 1) return [w + offset, h + v, -u];
      if (side === 2) return [-u, h + v, -d - offset];
      return [-w - offset, h + v, u];
    };
    const count = Math.ceil(r * 8);
    let previous = .25;
    for (let i = 0; i < count; i++) {
      const x = r * (2 * i / count - 1), dx = 2 * r / count;
      const t = .16 + .45 * rand();
      quad(point(x, .015, .015), point(x + dx, .015, .015), point(x + dx, .02, -t), point(x, .02, -previous), 0x81933e);
      previous = t;
      for (let j = 0; j < 7; j++) {
        const k = x + rand() * dx, z = -rand() * .2;
        triangle(point(k - .019, 0, z), point(k + .019, 0, z),
          point(k + .13 * rand(), .055 + rand() * .21, z - .1 + rand() * .2), j % 2 ? 0xa5bb45 : 0xbeca59);
      }
    }
    for (let i = 0; i < 6; i++) {
      let x = (side % 2 ? 1 : -1) * (.3 + rand() * .58) * r;
      const drop = Math.min(h, 1.8) * (.2 + rand());
      const width = .075 + rand() * .14;
      const z = .015 + i * .007;
      for (let y = 0; y < drop;) {
        const step = .09 + rand() * .09;
        const a = width * (1 - y / drop), nx = x + (rand() - .5) * .09;
        quad(point(x - a, -y, z), point(x + a, -y, z),
          point(nx + a * .8, -y - step, z), point(nx - a * .8, -y - step, z), 0x495d2e);
        for (const s of [-1, 1]) {
          const u = x + s * a, length = .07 + .115 * rand();
          quad(point(u, -y, z), point(u + s * .1, -y - .01, z + .04),
            point(u + s * length * .63, -y - length, z + .115), point(u - s * .045, -y - .06, z + .06),
            rand() > .45 ? 0x749139 : 0x97ae43);
        }
        x = nx;
        y += step;
      }
    }
  }
  if (block.kind === 'pier') {
    // Thin bent reinforcement at the broken right rim, outside the landing line.
    const rod = (a: Point, b: Point) => {
      const at = ([x, y, z]: Point, t: number): Point => [x + .021 * Math.cos(t), y, z + .021 * Math.sin(t)];
      for (let j = 0; j < 4; j++) {
        const angle = Math.PI * j / 2;
        quad(at(a, angle), at(b, angle), at(b, angle + Math.PI / 2), at(a, angle + Math.PI / 2), 0x694531);
      }
    };
    for (let i = 0; i < 5; i++) {
      const x = w - .13, z = d - .16 - .21 * i;
      const y = h + .23 + rand() * .4;
      rod([x, h, z], [x, y, z]);
      rod([x, y, z], [x - .24 * rand(), y + .3 * rand(), z + .09]);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const result = new THREE.Mesh(geo, material);
  result.castShadow = result.receiveShadow = true;
  return result;
}
