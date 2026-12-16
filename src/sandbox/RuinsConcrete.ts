import * as THREE from 'three';
import { getBrushField } from '../visuals/BrushField';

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
type Course = [height: number, inset: number, fracture: number];

const pierCourses: Course[] = [
  [0, .03, 0], [.045, 0, 0], [.31, 0, 0], [.315, .036, 0],
  [.323, .036, 0], [.328, 0, 0], [.63, 0, 0], [.67, 0, .14],
  [.735, 0, .39], [.774, 0, .36], [.828, 0, .67], [.856, 0, .59],
  [.931, 0, .94], [.965, 0, .88], [1, .043, 1],
];
const stepCourses: Course[] = [
  [0, .02, 0], [.065, 0, 0], [.72, 0, 0], [.81, 0, .22],
  [.87, .027, .64], [.93, 0, .57], [1, .03, 1],
];
const lintelCourses: Course[] = [
  [0, .04, 0], [.12, 0, 0], [.64, 0, .05], [.84, 0, .62], [1, .025, 1],
];

export function castConcrete(block: RuinBlock): THREE.BufferGeometry {
  const w = block.width / 2, h = block.height / 2, d = block.depth / 2;
  const pier = block.kind === 'pier', lintel = block.kind === 'lintel';
  const edge = pier ? .185 : .055;
  const fracture = pier ? (h > 3 ? 1.84 : 1.43) : lintel ? .34 : block.covered ? .12 : .36;
  const courses = pier ? pierCourses : lintel ? lintelCourses : stepCourses;
  const capDrop = Math.min(.125, h * (1 - courses[courses.length - 2][0]));
  const rings = courses.map(([t, inset, cut]): Point[] => {
    const x = w - inset, z = d - inset, y = (t * 2 - 1) * h;
    const notch = fracture * cut;
    const drop = t === 1 ? capDrop : 0;
    const chippedEdge = pier ? edge + cut * (.16 + .06 * Math.sin(t * 61)) : edge;
    return [
      [-x + chippedEdge, y, z],
      [x - edge - notch, y - drop * .52, z],
      [x, y - drop, z - edge - notch * (.77 + Math.sin(t * 38) * .1)],
      [x, y, -z + edge], [x - edge, y, -z], [-x + edge, y, -z],
      [-x, y, -z + edge], [-x, y, z - chippedEdge],
    ];
  });
  const positions: number[] = [], colors: number[] = [], uvs: number[] = [], tones: number[] = [];
  const tint = new THREE.Color();
  function vertex([x, y, z]: Point, face: number, color: number, edgePaint = 0): void {
    positions.push(x, y, z);
    tint.setHex(color);
    colors.push(tint.r, tint.g, tint.b);
    tones.push(edgePaint);
    let tile = 3, u = (x / w + 1) * .5, v = (y / h + 1) * .5;
    if (face < 0) {
      tile = 2;
      v = (z / d + 1) * .5;
    } else if (face === 0 || face === 4) {
      tile = pier && face === 0 ? 0 : lintel ? 3 : 1;
      if (face === 4) u = 1 - u;
    } else if (face === 2 || face === 6) {
      tile = 1;
      u = (1 + (face === 2 ? -z : z) / d) * .5;
    } else {
      tile = 2;
    }
    uvs.push(((tile % 2) * 512 + 3 + u * 506) / 1024,
      1 - (Math.floor(tile / 2) * 512 + 3 + (1 - v) * 506) / 1024);
  }
  const faceColors = [0xa1aab5, 0xeae2c9, 0x8896a9, 0xb9b8ad, 0xc5c5b9, 0xe5dcc7, 0xc5c7bd, 0xddd6c5];
  for (let i = 0; i < rings.length - 1; i++) {
    const lower = rings[i], upper = rings[i + 1];
    const t = (courses[i][0] + courses[i + 1][0]) * .5;
    for (let face = 0; face < 8; face++) {
      const next = (face + 1) % 8;
      const corners = [lower[face], lower[next], upper[next], upper[face]];
      let color = faceColors[face];
      if (t < .06) color = 0x7e8c8d;
      if (pier && i === 3) color = 0x6c798a;
      if (pier && i === 4) color = 0x778493;
      if (lintel && i === 0) color = 0x676f7f;
      if (face === 1 && courses[i + 1][2] > .13) {
        // The cover peels away from an aggregate core. The shared edge
        // stays sharp while each broken course recedes by a different amount.
        const depth = fracture * (i % 3 === 0 ? .105 : .068);
        const core: Point = [
          (corners[0][0] + corners[1][0] + corners[2][0] + corners[3][0]) * .25 - depth,
          THREE.MathUtils.lerp(corners[0][1], Math.min(corners[2][1], corners[3][1]), i % 3 === 0 ? .25 : .61),
          (corners[0][2] + corners[1][2] + corners[2][2] + corners[3][2]) * .25 - depth,
        ];
        const facets = i % 3 === 0 ? [0xa6a59c, 0x989a94, 0xd4c7aa, 0xbbaf9b]
          : [0x9f9d96, 0xb8b09f, 0xc5b79a, 0xd5c9ad];
        for (let k = 0; k < corners.length; k++) {
          for (const p of [corners[k], corners[(k + 1) % 4], core]) vertex(p, face, facets[k], 3);
        }
        continue;
      }
      let paint = 0;
      if (pier && face === 0) paint = 1;
      if (pier && face === 6) paint = 2;
      if (face % 2) paint = 3;
      for (const k of [0, 1, 2, 0, 2, 3]) vertex(corners[k], face, color, paint);
    }
  }
  const top = rings[rings.length - 1], bottom = rings[0];
  for (let j = 0; j < 8; j++) {
    const next = (j + 1) % 8;
    for (const p of [[0, h, 0] as Point, top[j], top[next]]) vertex(p, -1, 0xc6c1a9);
    for (const p of [[0, -h, 0] as Point, bottom[next], bottom[j]]) vertex(p, -1, 0x717d8a);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('edgePaint', new THREE.Float32BufferAttribute(tones, 1));
  geo.computeVertexNormals();
  return geo;
}

export function concreteFinish(source: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  const material = source.clone();
  material.vertexColors = true;
  material.map = material.bumpMap = null;
  material.metalness = .01;
  material.roughness = .94;
  if (typeof document === 'undefined') return material;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1024;
  const ctx = canvas.getContext('2d');
  if (!ctx) return material;

  // Reserve the atlas for painted signs and the few joints that can be read
  // from the approach. The concrete itself is painted in surface space.
  ctx.fillStyle = '#cca84f';
  ctx.fillRect(119, 133, 32, 288);
  ctx.fillStyle = '#f7eabe';
  for (const y of [193, 214]) {
    ctx.fill(new Path2D(`M120 ${y} l15 -10 15 10 v7 l-15 -10 -15 10 Z`));
  }
  ctx.fillStyle = '#9b895eaa';
  ctx.fillRect(23, 129, 463, 4);
  ctx.fillStyle = '#565f6dba';
  ctx.fill(new Path2D('M473 114L435 147 416 179 387 192 380 220 355 244 352 266 347 243 376 215 381 187 411 176 431 143 Z'));
  ctx.fillStyle = '#d7ccb473';
  ctx.fill(new Path2D('M430 146L415 180 387 194 382 220 356 244 379 216 383 190 412 176 Z'));

  for (let tile = 0; tile < 2; tile++) {
    const tx = tile * 512;
    ctx.fillStyle = '#525b6859';
    ctx.fillRect(tx + 289, 106, 1.6, 247);
    ctx.fillRect(tx + 83, 212, 1.2, 129);
    for (const [x, y] of [[68, 117], [189, 117], [323, 117], [435, 117], [101, 359], [283, 359]]) {
      ctx.fillStyle = '#d7c8aa71';
      ctx.fillRect(tx + x - 4, y - 3, 9, 7);
      ctx.fillStyle = '#4c5664b4';
      ctx.fillRect(tx + x - 2, y - 2, 5, 4);
    }
  }
  ctx.fillStyle = '#6f716379';
  ctx.fillRect(255, 522, 2, 483);
  ctx.fillRect(257, 682, 179, 2);
  ctx.fillRect(91, 871, 164, 2);

  ctx.save();
  ctx.translate(512, 512);
  ctx.beginPath();
  ctx.rect(65, 329, 382, 91);
  ctx.clip();
  ctx.fillStyle = '#bd9651';
  ctx.fillRect(65, 329, 382, 91);
  ctx.fillStyle = '#555b65';
  for (let x = 25; x < 470; x += 43) {
    ctx.fill(new Path2D(`M${x} 420 l47 -91 h15 l-47 91 Z`));
  }
  ctx.restore();

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  material.map = texture;
  material.customProgramCacheKey = () => 'ruin-concrete-finish';
  material.onBeforeCompile = shader => {
    shader.uniforms.uPigment = { value: getBrushField() };
    shader.vertexShader = `
      attribute float edgePaint;
      varying vec3 vConcretePosition;
      varying vec3 vConcreteNormal;
      varying float vEdgePaint;
      ${shader.vertexShader}
    `.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      vConcretePosition = position;
      vConcreteNormal = normal;
      vEdgePaint = edgePaint;
    `);
    shader.fragmentShader = `
      uniform sampler2D uPigment;
      varying vec3 vConcretePosition;
      varying vec3 vConcreteNormal;
      varying float vEdgePaint;
      ${shader.fragmentShader}
    `.replace('#include <map_fragment>', '').replace('#include <color_fragment>', `
      #include <color_fragment>
      vec3 p = vConcretePosition;
      vec3 n = normalize(vConcreteNormal);
      float along = p.x + .87 * p.z;
      float roof = smoothstep(.32, .9, n.y);
      vec2 plane = vec2(along, mix(p.y + .19 * p.z, p.z, roof));
      vec4 broad = texture2D(uPigment, plane * vec2(.042, .049) + vec2(.24, .61));
      vec4 dry = texture2D(uPigment, plane * vec2(.153, .169) + vec2(.08, .26));
      float dryEdge = (dry.g - .5) * .38 + (dry.r - .5) * .33;
      float flake = smoothstep(.48, .77, broad.r + dryEdge);
      diffuseColor.rgb *= mix(vec3(.76, .83, .91), vec3(1.05, 1.04, 1.01), broad.r);
      diffuseColor.rgb += flake * mix(.048, .019, roof) * vec3(.98, .96, .82);

      // The ivory cover catches light along the bevel. Wind abrasion eats
      // through its edge and leaves the larger shadow plane uninterrupted.
      float frontCover = smoothstep(-.09, .13, p.x + .57 * p.y - .96 + dryEdge);
      frontCover *= smoothstep(.21, .37, p.y + .51 * p.x + dryEdge * .73);
      float sideCover = smoothstep(-.12, .14, p.z + .29 * p.y - .95 + dryEdge);
      sideCover *= smoothstep(.46, .68, p.y + .07 * p.z + dryEdge * .67);
      float front = 1. - step(.5, abs(vEdgePaint - 1.));
      float side = 1. - step(.5, abs(vEdgePaint - 2.));
      float cover = max(frontCover * front, sideCover * side);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.90, .84, .71) * (.81 + .19 * broad.r), cover * .9);
      float foot = 1. - smoothstep(-1.40, -.71, p.y + .88 * broad.r + dryEdge);
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(.80, .89, .67), foot * (1. - roof) * .52);
      float moss = smoothstep(.67, .83, broad.r + dryEdge) * roof;
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.26, .295, .13), moss * .58);

      vec4 mark = texture2D(map, vMapUv);
      float loss = smoothstep(.54, .81, dry.g * .59 + broad.r * .41);
      float paint = mark.a * (1. - loss * .91);
      diffuseColor.rgb = mix(diffuseColor.rgb, mark.rgb, paint);
    `).replace('#include <lights_fragment_end>', `
      #include <lights_fragment_end>
      // The broken cover and dusty arris take more colour from the sky.
      float arris = step(2.5, vEdgePaint);
      reflectedLight.indirectDiffuse *= 1. + 1.53 * cover + .51 * arris + .37 * paint;
    `);
  };
  return material;
}
