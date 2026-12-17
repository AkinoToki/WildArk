import * as THREE from 'three';
import { finishSurface } from './SurfaceFinish';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { getBrushField } from './BrushField';

type Point = [x: number, y: number];
type Fault = [x: number, y: number, halfWidth: number][];
const faults: Fault[] = [
  [[-.48, .24, .053], [-1.02, .145, .019], [-1.43, .44, .042], [-2.02, .36, .008], [-2.37, .53, 0], [-3.5, .41, 0]],
  [[.46, .52, .057], [.38, .82, .016], [.91, 1.38, .044], [1.08, 1.9, 0]],
  [[.97, .09, .033], [1.34, -.22, .006], [1.9, -.25, .04], [2.21, -.58, .017], [3.5, -.66, 0]],
  [[-.73, -.5, .04], [-.62, -.78, .011], [-1.11, -1.17, .037], [-1.35, -1.9, 0]],
];
const junction: Point = [.16, .02];
const rims: Point[][] = [
  [[-3.5, 1.35], [-3.22, 1.76], [-2, 1.9], [-1.68, 1.82], [-1.1, 1.88], [.24, 1.79]],
  [[1.53, 1.73], [2.22, 1.84], [3.19, 1.79], [3.5, 1.47], [3.43, .6]],
  [[3.5, -1.69], [3.14, -1.9]],
  [[-3.37, -1.9], [-3.5, -1.64], [-3.47, -.79]],
];

function rockPaint(geometry: THREE.BufferGeometry, tint: number, glow = 0) {
  const count = geometry.getAttribute('position').count;
  const c = new THREE.Color(tint);
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) c.toArray(colors, 3 * i);
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.setAttribute('glow', new THREE.BufferAttribute(new Float32Array(count).fill(glow), 1));
  geometry.deleteAttribute('uv');
  return geometry;
}

// The crystal is a low ridge in the open joint between two bevels. Its two
// faces catch different amounts of light and taper to a point at the rim.
function vein(path: Fault) {
  const positions: number[] = [];
  let prev = junction, spread = .081;
  for (const [x, y, width] of path) {
    const dx = x - prev[0], dy = y - prev[1];
    const length = Math.hypot(dx, dy);
    if (!spread && !width) break;
    for (const face of [-1, 1]) {
      const a = [...prev, face * (.443 + spread)], b = [x, y, face * (.443 + width)];
      for (const side of [-1, 1]) {
        const ux = -dy * side / length, uy = dx * side / length;
        const c = [prev[0] + ux * spread, prev[1] + uy * spread, .432 * face];
        const d = [x + ux * width, y + uy * width, .432 * face];
        if (side === face) positions.push(...a, ...b, ...c);
        else positions.push(...a, ...c, ...b);
        if (width) {
          if (side === face) positions.push(...b, ...d, ...c);
          else positions.push(...b, ...c, ...d);
        }
      }
    }
    prev = [x, y];
    spread = width;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.computeVertexNormals();
  return rockPaint(geo, 0xff8026, .85);
}

function wallGeometry() {
  const parts: THREE.BufferGeometry[] = [];
  const paths = faults.map(fault => fault.map(([x, y]): Point => [x, y]));
  const shell: Point[] = [];
  const depths = [.57, .54, .60, .56];
  const slate = [0x71818e, 0x526478, 0x637483, 0x485a70];
  function slab(outline: Point[], depth: number, tint: number, bevel: number) {
    const shape = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y)));
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: 2 * (depth - bevel), bevelEnabled: !!bevel, bevelSegments: 1,
      bevelOffset: -.16, bevelSize: .104, bevelThickness: bevel,
    });
    parts.push(rockPaint(geo.translate(0, 0, bevel - depth), tint));
  }
  for (let i = 0; i < 4; i++) {
    const path = paths[i];
    shell.push(path[path.length - 1], ...rims[i]);
    const reverse = paths[(i + 1) % paths.length].slice().reverse();
    slab([junction, ...path, ...rims[i], ...reverse], depths[i], slate[i], .096);
    parts.push(vein(faults[i]));
  }
  slab(shell, .412, 0x283445, 0);
  for (const side of [-1, 1]) {
    for (const x of [-2.75, -2.51, -2.27]) {
      const stripe = new THREE.PlaneGeometry(.134, .416).toNonIndexed()
        .rotateZ(-.49).rotateY(side < 0 ? Math.PI : 0).translate(x, 1.175, (depths[0] + .004) * side);
      parts.push(rockPaint(stripe, 0xe9b448));
    }
  }
  return mergeGeometries(parts);
}

function stoneGeometry(radius: number) {
  // An even subdivision count includes the six axes, so the stone rests on
  // the sphere at spawn. Shallow chipped planes vary the rolling silhouette.
  const geo = new THREE.IcosahedronGeometry(1, 5);
  const p = geo.getAttribute('position');
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    const { x, y, z } = v.fromBufferAttribute(p, i);
    const fade = x*x*y*y + y*y*z*z + x*x*z*z;
    const size = radius * (1 - fade * (.052 + .046 * Math.sin(9*x + y) * Math.cos(7*z - y)));
    p.setXYZ(i, x * size, y * size, z * size);
  }
  geo.computeVertexNormals();
  const n = geo.getAttribute('normal'), radial = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(n, i).lerp(radial.fromBufferAttribute(p, i).normalize(), .33).normalize();
    n.setXYZ(i, v.x, v.y, v.z);
  }
  return rockPaint(geo, 0x566a7b);
}

function stoneMesh(geometry: THREE.BufferGeometry, rolling: boolean) {
  const paint = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .89 });
  paint.customProgramCacheKey = () => rolling ? 'range-stone' : 'range-wall';
  paint.onBeforeCompile = shader => {
    shader.uniforms.uStoneBrush = { value: getBrushField() };
    shader.vertexShader = `
      attribute float glow;
      varying vec3 vSlate;
      varying float vOreGlow;
    ` + shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      vSlate = position;
      vOreGlow = glow;
    `);
    shader.fragmentShader = `
      uniform sampler2D uStoneBrush;
      varying vec3 vSlate;
      varying float vOreGlow;
      ${rolling ? '#define PAINTED_STONE' : ''}
    ` + shader.fragmentShader.replace('#include <color_fragment>', `
      #include <color_fragment>
      #ifdef PAINTED_STONE
      // Blend projections on the rolling surface so paint strokes stay broad at the poles.
      vec3 gain = vSlate * vSlate;
      gain *= gain;
      gain /= dot(gain, vec3(1.));
      vec2 t = vec2(.16,.23);
      vec4 wash = texture2D(uStoneBrush, vSlate.xy*t)*gain.z
                + texture2D(uStoneBrush, vSlate.zy*t)*gain.x
                + texture2D(uStoneBrush, vSlate.xz*t)*gain.y;
      vec4 drag = texture2D(uStoneBrush, vSlate.xy*t*2.4)*gain.z
                + texture2D(uStoneBrush, vSlate.zy*t*2.4)*gain.x
                + texture2D(uStoneBrush, vSlate.xz*t*2.4)*gain.y;
      #else
      vec2 bed = vec2(vSlate.x + .56*vSlate.z, vSlate.y + .18*vSlate.x + .49*vSlate.z);
      vec4 wash = texture2D(uStoneBrush, bed * vec2(.12,.29));
      vec4 drag = texture2D(uStoneBrush, bed * vec2(.38,.67));
      #endif
      float value = .56*wash.r + .32*wash.g + .12*drag.g;
      float flake = smoothstep(.57,.75,value + .14*drag.a);
      diffuseColor.rgb *= .55 + .83*value + .18*drag.g;
      diffuseColor.rgb += diffuse * vec3(.11,.099,.077) * (flake + .48*drag.a);
      #ifdef PAINTED_STONE
        float split = dot(vSlate, vec3(.36, -.12, .79)) + .18*wash.r;
        diffuseColor.rgb *= .79 + .25 * smoothstep(.04, .14, split) + .29 * smoothstep(.75, .84, split);
        float stripe = dot(normalize(vSlate), normalize(vec3(.39,1.,.19))) - .18 + .042*(drag.g - .5);
        float tape = 1. - smoothstep(.08,.095,abs(stripe));
        tape += 1. - smoothstep(.014,.026,abs(stripe+.152));
        float wear = smoothstep(.50,.69,value + .27*drag.a);
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuse*vec3(.83,.51,.09), tape * (1. - wear));
      #endif
    `).replace('#include <emissivemap_fragment>', `
      #include <emissivemap_fragment>
      totalEmissiveRadiance += diffuseColor.rgb * vOreGlow;
      #if NUM_HEMI_LIGHTS > 0
        totalEmissiveRadiance += diffuseColor.rgb * hemisphereLights[0].skyColor * .18;
      #endif
    `);
  };
  finishSurface(paint, 'slate');
  const mesh = new THREE.Mesh(geometry, paint);
  mesh.name = rolling ? 'Range boulder' : 'Fractured slate';
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.addEventListener('removed', () => paint.dispose());
  return mesh;
}

let wall: THREE.BufferGeometry | undefined;
const boulders = new Map<number, THREE.BufferGeometry>();

export function buildBrittleWall() {
  return stoneMesh(wall ??= wallGeometry(), false);
}

export function buildRangeStone(radius: number) {
  let geometry = boulders.get(radius);
  if (!geometry) boulders.set(radius, geometry = stoneGeometry(radius));
  return stoneMesh(geometry, true);
}
