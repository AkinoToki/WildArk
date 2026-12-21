import * as THREE from 'three';
import { meadowHeight } from '../physics/MeadowReactions';
import { cargoPaint, PaintedParts } from './CargoCase';

// Leave the range stones, the last bowling pin and the scorched patch clear.
// Offset the live-fire stencil to the left of the duel's opening sightline.
const fields = [
  { code: 'Z-01', name: 'RANGE', x: 0, z: -13.6 },
  { code: 'Z-03', name: 'SLOPE', x: 24, z: 7.4 },
  { code: 'Z-04', name: 'TOWER', x: 32.5, z: -26.6 },
  { code: 'Z-05', name: 'LIVE FIRE', x: -23, z: 28.6 },
];

function stencils() {
  const canvas = document.createElement('canvas');
  canvas.width = 768;
  const row = 192;
  canvas.height = row * fields.length;
  const ctx = canvas.getContext('2d')!;
  ctx.textAlign = 'center';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#334035';
  ctx.lineWidth = 7;
  const spray = (text: string, x: number, width: number, size: number, color: string) => {
    ctx.font = `900 ${size}px sans-serif`;
    ctx.fillStyle = color;
    ctx.strokeText(text, x, 149, width);
    ctx.fillText(text, x, 149, width);
  };

  let seed = 509;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const positions: number[] = [], uv: number[] = [];
  for (const [i, { code, name, x, z }] of fields.entries()) {
    spray(code, 182, 332, 148, '#f3eddb');
    spray('//', 395, 65, 146, '#ffbf3d');
    spray(name, 595, 308, 108, '#f3eddb');
    // A bridge through the stencil, followed by small flakes of missing paint.
    ctx.globalCompositeOperation = 'destination-out';
    ctx.fillRect(8, 80, 348, 5);
    for (let k = 0; k < 600; k++) {
      ctx.fillRect(random() * canvas.width, 20 + random() * 130, 1 + random() ** 3 * 21, 1 + random() * 3);
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.translate(0, row);

    // Canvas top points north (-Z). Stretch the letters along the viewing axis.
    for (const k of [0, 2, 1, 1, 2, 3]) {
      const u = k % 2, v = k >> 1;
      positions.push(x + (u - .5) * 6.4, .005, z + (v - .5) * 2.5);
      uv.push(u, 1 - (i + v) / fields.length);
    }
  }

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.computeVertexNormals();
  const paint = new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({
    map, transparent: true, opacity: .89, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4,
  }));
  paint.receiveShadow = true;
  return paint;
}

// Sparse broken curbs run along the sidelines, away from the entrances.
// Entries are world x, z and quarter turns of the curb away from its post.
const corners = [
  [-10.5, -9.5, 1], [10.5, -9.5, 2], [10.5, -26.5, 2],
  [16.5, 8.5, 0], [31.5, 8.5, 1], [31.5, -22.5, -1],
  [18.5, -39.5, 0], [37.5, -39.5, -1], [37.5, -24.5, 2],
  [-27.5, 16.4, 0], [-8.5, 16.5, 2], [-8.5, 31.3, 2],
  [-12, 18, -1], [-12, 25, 1], [-6, 25, 2],
];

function vergePosts() {
  const parts = new PaintedParts();
  const rubber = 0x1a2430;
  parts.bevel([.4, .14, .4], [0, .06, 0], 0x495a61, .035);
  parts.cylinder(.108, .65, [0, .45, 0], rubber);
  for (const y of [.32, .57]) parts.cylinder(.112, .13, [0, y, 0], 0xf5b72d);
  parts.cylinder(.116, .04, [0, .72, 0], 0xf3eddb);
  parts.bevel([1.12, .19, .31], [.84, .085, 0], 0xabb1a3, .035);
  parts.bevel([.49, .14, .30], [1.73, .055, .04], 0x818e8b, .032);
  for (const [x, z, r] of [[1.34, -.24, .11], [2.07, .17, .15], [2.36, -.07, .08]]) {
    parts.add(new THREE.IcosahedronGeometry(r).scale(1, .65, .8), [x, .025, z], 0x91988b, x);
  }

  const posts = new THREE.InstancedMesh(parts.merge(), cargoPaint(), corners.length);
  const matrix = new THREE.Matrix4();
  corners.forEach(([x, z, turn], i) => {
    matrix.makeRotationY(turn * Math.PI / 2).setPosition(x, meadowHeight(x, z), z);
    posts.setMatrixAt(i, matrix);
  });
  posts.castShadow = posts.receiveShadow = true;
  return posts;
}

export function buildFieldMarkings(): THREE.Group {
  const group = new THREE.Group();
  group.add(stencils(), vergePosts());
  return group;
}
