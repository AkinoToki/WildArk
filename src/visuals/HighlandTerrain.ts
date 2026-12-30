import { finishSurface } from './SurfaceFinish';
import { highlandWind } from './HighlandWind';
import { fieldWeather } from './WeatherGround';
import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { buildHighlandRim } from './HighlandRim';
import { meadowGrowth, shadeGround } from './MeadowShade';
import { bank, roadX } from '../physics/MeadowReactions';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import type { ProceduralMaterialSet } from './ProceduralMaterials';

export { meadowHeight } from '../physics/MeadowReactions';

const smooth = THREE.MathUtils.smoothstep;

export function buildMeadow(physics: PhysicsWorld, mats: ProceduralMaterialSet): void {
  const geo = new THREE.PlaneGeometry(100, 100, 50, 50).rotateX(-Math.PI / 2);
  const p = geo.attributes.position;
  const colors = [];
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i);
    const growth = meadowGrowth(x, z);
    colors.push(.86 + .14 * growth, .91 + .09 * growth, .96 - .11 * growth);
    p.setY(i, 0.5 + bank(x, z)); // local to the unchanged box at y = -0.5
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const meadow = new THREE.Mesh(geo, mats.meadowGround);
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
    { x: 2.45, z: 15.65, name: '04   OUTPOST', east: true },
    // Put the sign at the fork. On the old line beside the pier its
    // windsock cut through the third-person view of the seed stall.
    { x: -2.82, z: 7.35, name: '02   LAKE', east: false },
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
    shader.uniforms.uFieldWeather = fieldWeather;
    shader.vertexShader = highlandWind + 'uniform float uWindTime; uniform vec4 uFieldWeather;\n' + shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      vec2 flow = highlandFlow(instanceMatrix[3].xz, uFieldWeather.w);
      float phase = uv.x * 9.0 - (uWindTime + uFieldWeather.w) * 3.3 + instanceMatrix[3].z;
      vColor.rgb *= 0.72 + 0.23 * cos(phase);
      transformed.z += uv.x * flow.x * (0.19 * sin(phase) + 0.1 * cos(phase * 0.51));
      transformed.y += uv.x * (0.10 * cos(phase * 0.67) - 0.25 + .12 * flow.x);
      transformed.xyz += uv.x * uFieldWeather.x * vec3(-.18, .15, -.37 + .06 * sin(phase));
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

export function addLandscape(group: THREE.Group, mats: ProceduralMaterialSet, time: THREE.IUniform<number>,
                             reactions: THREE.DataTexture, lean: THREE.DataTexture, openWorld=false): void {
  const path = road(mats);
  shadeGround(mats.meadowGround, time, { reactions, lean });
  shadeGround(path.material, time);
  finishSurface(path.material,'paving');
  group.add(path);
  if (!openWorld) group.add(buildHighlandRim());
  wayfinding(group, mats, time);

  const rock = new THREE.IcosahedronGeometry(1, 1);
  const outcrops = new THREE.InstancedMesh(rock, new THREE.MeshLambertMaterial(), 330);
  const obj = new THREE.Object3D();
  let seed = 4769;
  const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  for (let i = 0; i < outcrops.count; i++) {
    const z = rand() * 25.5 - 8.5;
    const x = roadX(z) + (i % 2 ? -1 : 1) * (2.05 + rand() ** 2 * 0.7);
    const s = 0.065 + 0.165 * rand();
    obj.position.set(x, 0, z);
    obj.scale.set(s, s * 0.32, s * 0.72);
    obj.rotation.set(0, rand() * 3, 0);
    outcrops.setColorAt(i, new THREE.Color(i % 3 ? 0xb2a998 : 0xddd6bc));
    obj.updateMatrix();
    outcrops.setMatrixAt(i, obj.matrix);
  }
  outcrops.receiveShadow = true;
  group.add(outcrops);
}
