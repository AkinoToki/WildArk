import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { shadeGround } from './MeadowShade';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import type { ProceduralMaterialSet } from './ProceduralMaterials';

const smooth = THREE.MathUtils.smoothstep;

// Sample the playable verge at 2 m intervals. Keep a full cell of clearance
// between the first raised vertex and every lab, lake curb, road and spawn pad.
function bank(x: number, z: number): number {
  const side = Math.max(
    smooth(x, 38, 48), smooth(-x, 42, 48),
    smooth(-z, 42, 48), smooth(z, 34, 46),
    smooth(x, 8, 21) * smooth(z, 10, 24),
    smooth(-x, 16, 34) * smooth(-z, 20, 36)
  );
  return side * (0.75 + 0.21 * Math.sin(x * 0.23 + z * 0.18) + 0.13 * Math.cos(z * 0.35 - x * 0.12));
}

// Same triangle diagonal and interpolation as PlaneGeometry / Rapier, so roots
// meet the bank even at a crest.
export function meadowHeight(x: number, z: number): number {
  const a = Math.floor(x / 2) * 2;
  const b = Math.floor(z / 2) * 2;
  const u = (x - a) / 2, v = (z - b) / 2;
  const right = bank(a + 2, b), bottom = bank(a, b + 2);
  return u + v <= 1
    ? (1 - u - v) * bank(a, b) + u * right + v * bottom
    : (u + v - 1) * bank(a + 2, b + 2) + (1 - u) * bottom + (1 - v) * right;
}

export function buildMeadow(physics: PhysicsWorld, mats: ProceduralMaterialSet): void {
  const geo = new THREE.PlaneGeometry(100, 100, 50, 50).rotateX(-Math.PI / 2);
  const p = geo.attributes.position;
  const colors = [];
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i);
    const wave = Math.sin(x * 0.34 + z * 0.14) * Math.cos(z * 0.25) + Math.sin(x * 0.27 - z * 0.4) * 0.55;
    colors.push(0.8 + wave * 0.14, 0.91 + wave * 0.07, 0.94 - wave * 0.12);
    p.setY(i, 0.5 + bank(x, z)); // local to the unchanged box at y = -0.5
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const material = mats.meadowGround;
  material.vertexColors = true;
  const meadow = new THREE.Mesh(geo, material);
  meadow.receiveShadow = true;
  const ground = physics.addStaticBox(
    new THREE.Vector3(0, -0.5, 0), new THREE.Vector3(50, 0.5, 50), meadow, '泰拉高原草坡'
  );

  // Reuse the exact render vertices only where the field rises. Flat areas
  // still collide exclusively with the original solid ground box.
  const triangles = geo.index!.array;
  const sloped: number[] = [];
  for (let i = 0; i < triangles.length; i += 3) {
    const a = triangles[i], b = triangles[i + 1], c = triangles[i + 2];
    if (p.getY(a) + p.getY(b) + p.getY(c) > 1.5) sloped.push(a, b, c);
  }
  const desc = RAPIER.ColliderDesc.trimesh(
    new Float32Array(p.array), new Uint32Array(sloped), RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES
  ).setFriction(ground.collider.friction()).setRestitution(ground.collider.restitution());
  const verge = physics.world.createCollider(desc, ground.body);
  physics.bodyByHandle.set(verge.handle, ground);
}

// Past the solid +2.8 m boundary wall, two contour shelves turn into open
// moorland. This entirely scenic strip overlaps the foot of the distant ridges.
function foothill(x: number, z: number): number {
  const r = Math.max(Math.abs(x), Math.abs(z));
  const roll = 2.6 * Math.sin(x * 0.1 + z * 0.06) + 1.9 * Math.cos(z * 0.16 - x * 0.09)
    + 0.7 * Math.sin(z * 0.19 + x * 0.24);
  const hill = 2.8 + smooth(r, 52, 52.4) * (1.24 + roll * 0.19)
    + smooth(r, 56, 56.4) * (1.35 + roll * 0.21) + smooth(r, 57, 74) * (1.2 + roll * 0.9);
  return hill - smooth(Math.hypot(x, z), 91, 130) * 25;
}

function outsideBerm(): THREE.Mesh {
  const rings = [50, 52, 52.4, 56, 56.4, ...Array.from({ length: 25 }, (_, i) => 58 + 3 * i)];
  const positions: number[] = [], colors: number[] = [], indices: number[] = [];
  const step = 48;
  const stride = 4 * step;
  const shadow = new THREE.Color('#427457'), sun = new THREE.Color('#bbcf60');
  const color = new THREE.Color();
  for (let row = 0; row < rings.length; row++) {
    const r = rings[row];
    for (let i = 0; i < stride; i++) {
      const t = r * ((i % step) / step * 2 - 1);
      const x = i < step ? t : i < 2 * step ? r : i < 3 * step ? -t : -r;
      const z = i < step ? -r : i < 2 * step ? t : i < 3 * step ? r : -t;
      const y = foothill(x, z);
      positions.push(x, y, z);
      const light = 0.49 + 0.15 * Math.sin(x * 0.22 - z * 0.1) + 0.23 * Math.cos(z * 0.13 + x * 0.06);
      color.lerpColors(shadow, sun, light);
      if (row === 1 || row === 3) color.multiplyScalar(0.47);
      colors.push(color.r, color.g, color.b);
      if (row) {
        const a = row * stride + i, b = row * stride + ((i + 1) % stride);
        indices.push(a, a - stride, b, b, a - stride, b - stride);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true }));
}

export function roadX(z: number): number {
  return 2.25 * Math.sin((z + 9) * Math.PI * 2 / 31);
}

// A continuous grouted path from spawn to the driving range. Equal-height
// coplanar decals use depth offset rather than raised, overlapping slabs.
function road(mats: ProceduralMaterialSet) {
  const points: number[] = [], uvs: number[] = [], indices: number[] = [], colors: number[] = [];
  const strip = (from: number, to: number, l: number, r: number, shade: number) => {
    const start = points.length / 3;
    for (const z of [from, to]) {
      for (const x of [l, r]) {
        points.push(roadX(z) + x, .004, z);
        uvs.push(x * 0.09, z * 0.09);
        colors.push(shade, shade, shade * 0.98);
      }
    }
    indices.push(start, start + 2, start + 1, start + 1, start + 2, start + 3);
  };
  for (let i = 0; i < 24; i++) {
    const z = -9 + i * 1.14;
    const seam = 0.24 * Math.sin(i * 4.4);
    strip(z, z + 1.105, -1.82, seam - 0.019, 0.89 + 0.07 * Math.sin(i * 2));
    strip(z, z + 1.105, seam + 0.019, 1.82, 0.83 + 0.09 * Math.cos(i));
    for (const s of [-1, 1]) strip(z, z + 1.12, s * 1.95 - 0.08, s * 1.95 + 0.08, 0.61);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const mat = mats.stonePath.clone();
  mat.vertexColors = mat.polygonOffset = true;
  mat.polygonOffsetFactor = -1;
  mat.polygonOffsetUnits = -4;
  const path = new THREE.Mesh(geo, mat);
  path.receiveShadow = true;
  return path;
}

function wayfinding(group: THREE.Group, mats: ProceduralMaterialSet, time: THREE.IUniform<number>): void {
  const markers = [
    { x: 4.8, z: 16, name: '04   OUTPOST', east: true },
    { x: -5.6, z: 10, name: '02   LAKE', east: false },
    { x: 5.8, z: -5, name: '03   SLIDE', east: true },
  ];
  const block = new THREE.BoxGeometry();
  const steel = new THREE.InstancedMesh(block, new THREE.MeshLambertMaterial(), 72);
  const lamps = new THREE.InstancedMesh(block, mats.nightWindowWarm, 12);
  const transform = new THREE.Object3D();
  steel.count = lamps.count = 0;
  const piece = (x: number, y: number, z: number, w: number, h: number, d: number, color?: number) => {
    const batch = color == null ? lamps : steel;
    transform.scale.set(w, h, d);
    transform.position.set(x, y, z);
    transform.updateMatrix();
    batch.setMatrixAt(batch.count, transform.matrix);
    if (color != null) batch.setColorAt(batch.count, new THREE.Color(color));
    batch.count++;
  };

  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128 * markers.length;
  const ctx = canvas.getContext('2d')!;
  const panels: number[] = [], uvs: number[] = [];
  for (const [i, { x, z, name, east }] of markers.entries()) {
    piece(x, 1.86, z, 0.092, 3.72, 0.092, 0x232938);
    piece(x, 0.44, z, 0.23, 0.88, 0.23, 0xe7ecf2);
    piece(x, 0.68, z, 0.24, 0.16, 0.24, 0xfacc15);
    piece(x, 3.81, z, 0.15, 0.22, 0.15);
    piece(x, 3.95, z, 0.19, 0.06, 0.19, 0x18181b);
    piece(x, 2.04, z, 1.84, 0.48, 0.16, 0x18181b);

    ctx.fillStyle = '#202937';
    ctx.fillRect(0, 0, 512, 128);
    ctx.fillStyle = east ? '#facc15' : '#27c6ff';
    const a = east ? 405 : 0;
    ctx.fillRect(a, 0, 107, 128);
    ctx.fillStyle = '#18181b';
    ctx.font = '900 84px sans-serif';
    ctx.fillText(east ? '›' : '‹', a + 36, 88);
    ctx.fillStyle = '#f8fbff';
    ctx.font = 'bold 48px monospace';
    ctx.fillText(name, east ? 22 : 137, 80);
    ctx.translate(0, 128);
    for (const k of [0, 1, 2, 2, 1, 3]) {
      const u = k % 2, v = k >> 1;
      panels.push(x + 1.78 * (u - 0.5), 2.04 + 0.446 * (v - 0.5), z + 0.086);
      uvs.push(u, 1 - (i + 1 - v) / markers.length);
    }
  }
  const atlas = new THREE.CanvasTexture(canvas);
  atlas.colorSpace = THREE.SRGBColorSpace;
  const labels = new THREE.BufferGeometry();
  labels.setAttribute('position', new THREE.Float32BufferAttribute(panels, 3));
  labels.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  labels.computeVertexNormals();
  group.add(new THREE.Mesh(labels, new THREE.MeshBasicMaterial({ map: atlas })));

  // Windsocks are fixed to the hoist. Ripples travel down the fabric in the
  // same +X, -Z wind as the thickets and the chimney plume.
  const cloth = new THREE.PlaneGeometry(1.86, 0.74, 12, 4);
  const pos = cloth.attributes.position;
  const paint: number[] = [];
  for (let i = 0; i < pos.count; i++) {
    const u = cloth.attributes.uv.getX(i);
    const y = pos.getY(i);
    const notch = (1 - Math.abs(y) / 0.37) * smooth(u, 0.70, 1) * 0.3;
    pos.setXYZ(i, u * 1.86 - notch, y * (1 - 0.32 * u), -u * 0.45);
    const band = u < 0.11 || (u > 0.58 && u < 0.70);
    paint.push(...new THREE.Color(band ? 0x18181b : u > 0.7 ? 0xe7ecf2 : 0xffb900).toArray());
  }
  cloth.setAttribute('color', new THREE.Float32BufferAttribute(paint, 3));
  cloth.computeVertexNormals();
  const flagMat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, vertexColors: true });
  flagMat.onBeforeCompile = shader => {
    shader.uniforms.uWindTime = time;
    shader.vertexShader = 'uniform float uWindTime;\n' + shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      float phase = uv.x * 9.0 - uWindTime * 6.6 + instanceMatrix[3].z;
      vColor.rgb *= 0.72 + 0.23 * cos(phase);
      transformed.z += uv.x * (0.19 * sin(phase) + 0.1 * cos(phase * 0.51));
      transformed.y += uv.x * (0.10 * cos(phase * 0.67) - 0.16);
    `);
  };
  const flags = new THREE.InstancedMesh(cloth, flagMat, markers.length);
  markers.forEach(({ x, z }, i) => flags.setMatrixAt(i, new THREE.Matrix4().makeTranslation(x, 3.26, z)));

  for (let i = 0; i < 8; i++) {
    const z = -7 + i * 3.1;
    const x = roadX(z) + (i % 2 ? -2.42 : 2.42);
    piece(x, 0.25, z, 0.19, 0.5, 0.19, 0x242837);
    piece(x, 0.62, z, 0.15, 0.24, 0.15);
    piece(x, 0.78, z, 0.22, 0.08, 0.22, 0xfacc15);
  }
  steel.castShadow = steel.receiveShadow = true;
  group.add(steel, lamps, flags);
}

export function addLandscape(group: THREE.Group, mats: ProceduralMaterialSet, time: THREE.IUniform<number>): void {
  const path = road(mats);
  shadeGround(mats.meadowGround, time);
  shadeGround(path.material, time);
  group.add(outsideBerm(), path);
  wayfinding(group, mats, time);

  const rock = new THREE.IcosahedronGeometry(1);
  const outcrops = new THREE.InstancedMesh(rock, new THREE.MeshLambertMaterial(), 510);
  const obj = new THREE.Object3D();
  let seed = 4769;
  const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  for (let i = 0; i < outcrops.count; i++) {
    if (i < 330) {
      const z = rand() * 25.5 - 8.5;
      const x = roadX(z) + (i % 2 ? -1 : 1) * (2.05 + rand() ** 2 * 0.7);
      const s = 0.065 + 0.165 * rand();
      obj.position.set(x, 0, z);
      obj.scale.set(s, s * 0.32, s * 0.72);
      obj.rotation.set(0, rand() * 3, 0);
      outcrops.setColorAt(i, new THREE.Color(i % 3 ? 0xb2a998 : 0xddd6bc));
    } else {
      // Large decorative stone is confined beyond the physical boundary.
      const a = Math.floor(i / 4) * 2.4 + rand() * 0.053;
      const r = (54 + rand() * 17) / Math.max(Math.abs(Math.sin(a)), Math.abs(Math.cos(a)));
      const x = Math.sin(a) * r, z = Math.cos(a) * r;
      const s = 2.4 + 4.9 * rand();
      obj.position.set(x, foothill(x, z) - s * 0.31, z);
      obj.scale.set(s, s * (0.65 + rand() * 0.77), s * 0.79);
      obj.rotation.set(rand() * 0.5, a, rand() * 0.41);
      outcrops.setColorAt(i, new THREE.Color(i % 3 ? 0x81958a : 0x687178));
    }
    obj.updateMatrix();
    outcrops.setMatrixAt(i, obj.matrix);
  }
  outcrops.receiveShadow = true;
  group.add(outcrops);
}
