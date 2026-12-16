import * as THREE from 'three';

export type RuinBlock = {
  x: number;
  z: number;
  width: number;
  height: number;
  depth: number;
  base?: number;
  covered?: boolean;
  kind: 'pier' | 'step' | 'rock' | 'lintel';
};

type Point = [number, number, number];
// Each course records the height, the recessed arris and the cut at the failed corner.
type Course = [height: number, inset: number, cut: number];

export function castConcrete(block: RuinBlock): THREE.BufferGeometry {
  const w = block.width / 2, h = block.height / 2, d = block.depth / 2;
  const pier = block.kind === 'pier';
  const edge = pier ? .13 : .057;
  const fracture = h > 3 ? 1.34 : .93;
  const courses: Course[] = pier ? [
    [0, .035, .03], [.026, 0, 0], [.12, 0, 0], [.155, .083, 0],
    [.184, .083, 0], [.196, .028, 0], [.417, .028, 0], [.422, .067, 0],
    [.429, .067, 0], [.435, .022, 0], [.71, .022, 0], [.735, 0, .05],
    [.769, 0, .22], [.799, .008, .27], [.837, .008, .53], [.864, 0, .43],
    [.872, 0, .5], [.91, 0, .81], [.963, 0, .73], [1, .043, 1],
  ] : [
    [0, 0, 0], [.08, 0, 0], [.70, .018, 0], [.754, 0, 0],
    [.938, 0, 0], [1, .026, 0],
  ];
  const ring = ([t, inset, cut]: Course): Point[] => {
    const x = w - inset, z = d - inset, y = (t * 2 - 1) * h;
    return [
      [-x + edge, y, z], [x - edge - cut * fracture, y, z],
      [x, y, z - edge - cut * fracture * (.76 + Math.sin(t * 47) * .12)],
      [x, y, -z + edge], [x - edge, y, -z], [-x + edge, y, -z],
      [-x, y, -z + edge], [-x, y, z - edge],
    ];
  };
  const rings = courses.map(ring);
  const positions: number[] = [], colors: number[] = [], uvs: number[] = [];
  const tint = new THREE.Color();
  function vertex(p: Point, face: number, color: number): void {
    const [x, y, z] = p;
    positions.push(...p);
    tint.setHex(color);
    colors.push(tint.r, tint.g, tint.b);
    let tile = 3, u = (x / w + 1) * .5, v = (y / h + 1) * .5;
    if (face < 0) {
      tile = 2;
      v = (z / d + 1) * .5;
    } else if (face === 0 && pier) {
      tile = 0;
    } else if (face === 2 || face === 6) {
      tile = pier ? 1 : 3;
      u = (1 + (face === 2 ? -z : z) / d) * .5;
    } else if (face === 1) {
      u = (d - z + w - x) / (h * 1.5);
    } else if (face === 4) {
      u = 1 - u;
    }
    uvs.push(((tile % 2) * 512 + 2 + u * 508) / 1024,
      1 - (Math.floor(tile / 2) * 512 + 2 + (1 - v) * 508) / 1024);
  }
  for (let i = 0; i < rings.length - 1; i++) {
    const lower = rings[i], upper = rings[i + 1];
    const height = (courses[i][0] + courses[i + 1][0]) * .5;
    for (let face = 0; face < 8; face++) {
      const j = (face + 1) % 8;
      let color = face % 2 ? 0xe8e5d8 : 0xffffff;
      if (pier && height >= .76 && height < .87) color = 0x69787a;
      if (pier && height > .421 && height < .431) color = 0x90928a;
      if (pier && height < .15) color = 0xb5b7a0;
      if (block.kind === 'step' && !block.covered && height > .75 && height < .94) color = 0x87908a;
      if (pier && face === 1 && courses[i + 1][2] > .18) {
        // Split the fracture into aggregate facets with a recessed centre
        // so the cut reads as fractured cover between the steel and shell.
        const cut: Point = [
          (lower[face][0] + lower[j][0] + upper[face][0] + upper[j][0]) * .25 - .07 * fracture,
          THREE.MathUtils.lerp(lower[face][1], upper[face][1], .39 + Math.sin(i * 18) * .18),
          (lower[face][2] + lower[j][2] + upper[face][2] + upper[j][2]) * .25 - .065 * fracture,
        ];
        const edge = [lower[face], lower[j], upper[j], upper[face]];
        const shades = i % 2 ? [0x827e70, 0xb6a990, 0x888981, 0xa59c86] : [0x999085, 0x948c78, 0xa29d8c, 0x9a9483];
        for (let k = 0; k < edge.length; k++) {
          for (const p of [edge[k], edge[(k + 1) % edge.length], cut]) vertex(p, face, shades[k]);
        }
        continue;
      }
      for (const p of [lower[face], lower[j], upper[j], lower[face], upper[j], upper[face]]) {
        vertex(p, face, color);
      }
    }
  }
  const top = rings[rings.length - 1], bottom = rings[0];
  for (let j = 0; j < 8; j++) {
    const next = (j + 1) % 8;
    for (const p of [[0, h, 0] as Point, top[j], top[next]]) vertex(p, -1, 0xf5f5e7);
    for (const p of [[0, -h, 0] as Point, bottom[next], bottom[j]]) vertex(p, -1, 0xa0aa93);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  return geo;
}

export function concreteFinish(source: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  const material = source.clone();
  material.vertexColors = true;
  if (typeof document === 'undefined') return material;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1024;
  const ctx = canvas.getContext('2d')!;
  let seed = 58091;
  const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  for (let tile = 0; tile < 4; tile++) {
    const top = tile === 2;
    ctx.save();
    ctx.translate(tile % 2 * 512, Math.floor(tile / 2) * 512);
    ctx.beginPath();
    ctx.rect(0, 0, 512, 512);
    ctx.clip();
    const wall = ctx.createLinearGradient(0, 0, 0, 512);
    wall.addColorStop(0, top ? '#999e79' : '#929a86');
    wall.addColorStop(.265, top ? '#c6c5af' : '#d0ccba');
    wall.addColorStop(.55, '#b6b7a7');
    wall.addColorStop(.8, '#a0a38f');
    wall.addColorStop(1, top ? '#929779' : '#535c48');
    ctx.fillStyle = wall;
    ctx.fillRect(0, 0, 512, 512);

    if (!top) {
      ctx.fillStyle = '#52574e44';
      ctx.fillRect(0, 359, 512, 1);
      ctx.fillRect(0, 216, 512, 2);
      ctx.fillStyle = '#f3edd04a';
      ctx.fillRect(0, 218, 512, 1);
      for (const x of [46, 164, 317, 464]) {
        ctx.fillStyle = '#696b5e41';
        ctx.fillRect(x, 122, 1.4, 168);
        ctx.fillStyle = '#dbd6bc49';
        ctx.fillRect(x + 1.4, 122, 1, 168);
        for (const y of [130, 194, 259, 310, 346]) {
          ctx.fillStyle = '#e8e1c77b';
          ctx.beginPath(); ctx.arc(x + 11, y + 1, 2.9, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = '#444b43bd';
          ctx.beginPath(); ctx.arc(x + 11, y, 2.1, 0, Math.PI * 2); ctx.fill();
        }
      }
    } else {
      ctx.fillStyle = '#5c615448';
      ctx.fillRect(257, 0, 1.7, 512);
      ctx.fillRect(0, 346, 258, 1.6);
      ctx.fillRect(257, 169, 255, 1.3);
    }
    if (tile === 0) {
      ctx.fillStyle = '#dba82d';
      ctx.fillRect(104, 123, 38, 320);
      ctx.fillRect(0, 121, 512, 5.5);
      for (const y of [172, 196]) {
        ctx.fillStyle = '#f8efbf';
        ctx.fill(new Path2D(`M102 ${y} l21 -14 21 14 v8 l-21 -14 -21 14 Z`));
      }
      const crack = new Path2D('M512 145L471 163 452 196 422 222 423 249 401 273 396 321 M454 196L440 176 417 170 399 156 384 155 M423 249L447 265 437 286 443 322 429 338');
      ctx.shadowColor = '#e0d9bd';
      ctx.shadowOffsetX = -1.4;
      ctx.shadowOffsetY = 1.1;
      ctx.strokeStyle = '#515852c0';
      ctx.lineWidth = 2;
      ctx.stroke(crack);
      ctx.shadowColor = '#00000000';
    }
    if (tile === 1) {
      ctx.fillStyle = '#4f595382';
      ctx.fillRect(141, 157, 2, 127);
      for (let i = 0; i < 8; i++) ctx.fillRect(143, 156 + i * 18, i % 2 ? 11 : 19, 2.5);
      ctx.fillStyle = '#c9a54d';
      ctx.fillRect(139, 191, 28, 3);
      ctx.fillRect(139, 137, 47, 5);
    }
    for (let i = 0; i < 520; i++) {
      const y = rand() * 512;
      ctx.fillStyle = i % 4 ? '#5b564015' : '#efe9d122';
      ctx.fillRect(rand() * 512, y, 1 + rand() ** 4 * 29, 2 + rand() ** 2 * 88);
    }
    for (let i = 0; i < 3800; i++) {
      const x = rand() * 512, y = rand() * 512;
      ctx.fillStyle = i % 2 ? '#51544d27' : '#e6dfcd45';
      ctx.fillRect(x, y, .7 + rand() ** 2 * 4, .5 + rand() ** 4 * 4);
    }
    if (!top) {
      // Capillary stains rise into the footing in irregular damp patches.
      for (let i = 0; i < 78; i++) {
        const x = rand() * 512, y = 495 + rand() * 17, radius = 4 + rand() ** 2 * 29;
        const stain = ctx.createRadialGradient(x, y - 5, 0, x, y - 5, radius);
        stain.addColorStop(0, '#404d2f76');
        stain.addColorStop(1, '#404d2f00');
        ctx.fillStyle = stain;
        ctx.fillRect(x - radius, y - radius - 5, 2 * radius, 2 * radius);
      }
    }
    ctx.restore();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  material.map = material.bumpMap = texture;
  material.bumpScale = .012;
  return material;
}
