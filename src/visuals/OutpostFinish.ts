import * as THREE from 'three';
import { finishSurface } from './SurfaceFinish';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { getBrushField } from './BrushField';

type Point = [number, number, number];
type Outline = readonly (readonly [number, number])[];

export function outpostCladding(): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86 });
  material.customProgramCacheKey = () => 'outpost-cladding';
  material.onBeforeCompile = shader => {
    shader.uniforms.uOutpostBrush = { value: getBrushField() };
    shader.vertexShader = `
      varying vec3 vOutpostPosition;
      varying vec3 vOutpostNormal;
      ${shader.vertexShader}
    `.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      vOutpostPosition = position;
      vOutpostNormal = normal;
    `);
    shader.fragmentShader = `
      uniform sampler2D uOutpostBrush;
      varying vec3 vOutpostPosition;
      varying vec3 vOutpostNormal;
      ${shader.fragmentShader}
    `.replace('#include <color_fragment>', `
      #include <color_fragment>
      vec3 p = vOutpostPosition;
      float horizontal = abs(normalize(vOutpostNormal).y);
      vec2 plane = mix(vec2(p.x + .78 * p.z, p.y), p.xz, horizontal);
      vec4 wash = texture2D(uOutpostBrush, plane * vec2(.132, .096) + vec2(.40, .28));
      vec4 tooth = texture2D(uOutpostBrush, plane * vec2(.48, .35));
      float washAmount = smoothstep(.33, .68, wash.r + (wash.g - .5) * .15);
      float stroke = smoothstep(.52, .71, wash.r) * (tooth.g - .5);
      diffuseColor.rgb *= mix(vec3(.83, .86, .88), vec3(1.08, 1.06, 1.01), washAmount);
      diffuseColor.rgb += diffuseColor.rgb * (.14 * stroke + .04 * (tooth.b - .5));
    `).replace('#include <lights_fragment_maps>', `
      #if defined( RE_IndirectDiffuse )
        float paleCladding = smoothstep(.21, .68, dot(diffuseColor.rgb, vec3(.299, .587, .114)));
        irradiance *= 1.0 + .27 * paleCladding;
      #endif
      #include <lights_fragment_maps>
    `);
  };
  finishSurface(material, 'concrete');
  return material;
}

export function coat(geometry: THREE.BufferGeometry, tint: number): THREE.BufferGeometry {
  const color = new THREE.Color(tint);
  const count = geometry.attributes.position.count;
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) color.toArray(colors, i * 3);
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geometry;
}

function outlineShape(points: Outline): THREE.Shape {
  const shape = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
  shape.closePath();
  return shape;
}

/** A cast horizontal slab with an open fracture in its plan outline. */
export function castSlab(plan: Outline, thickness: number): THREE.BufferGeometry {
  const raw = new THREE.ExtrudeGeometry(outlineShape(plan.map(([x, z]) => [x, -z])), {
    depth: thickness, bevelEnabled: false,
  });
  const indexed = mergeVertices(raw.rotateX(-Math.PI / 2));
  raw.dispose();
  return indexed;
}

export function paintPatch(outline: Outline): THREE.ShapeGeometry {
  return new THREE.ShapeGeometry(outlineShape(outline));
}

export interface LedgeGrowth {
  /** Tip of the slab on the windward edge. */
  lip: Point;
  /** Width along the edge and depth into the slab. */
  strip: [number, number];
  yaw: number;
  fall: number;
}

/** Batch grass silhouettes, the rooted mat and a few branched hanging creepers. */
export function outpostGrowth(ledges: readonly LedgeGrowth[]): THREE.Mesh {
  const positions: number[] = [];
  const colors: number[] = [];
  const palette = [0x344a2d, 0x526b3c, 0x6e854c, 0x879653, 0xa6ae69].map(tint => new THREE.Color(tint));
  let seed = 52493;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;

  for (const { lip, strip: [span, depth], yaw, fall } of ledges) {
    const sin = Math.sin(yaw);
    const cos = Math.cos(yaw);
    const triangle = (color: THREE.Color, ...vertices: [Point, Point, Point]) => {
      for (const [x, y, z] of vertices) {
        positions.push(lip[0] + x * cos + z * sin, lip[1] + y, lip[2] - x * sin + z * cos);
        colors.push(color.r, color.g, color.b);
      }
    };

    const sections = Math.ceil(span * 5);
    let edge: Point = [-span / 2, 0.013, -0.05];
    let back: Point = [-span / 2, 0.016, -0.08];
    let fringe: Point = [-span / 2, 0.012, -0.04];
    for (let i = 1; i <= sections; i++) {
      const x = span * (i / sections - 0.5);
      const hump = Math.sin(Math.PI * i / sections);
      const nextEdge: Point = [x, 0.018 + hump * random() * 0.061, -0.05 + hump * (random() - 0.35) * 0.20];
      const nextBack: Point = [x, 0.02, -0.08 - depth * hump * (0.74 + random() * 0.28)];
      const nextFringe: Point = [x, -hump * (0.065 + random() ** 2 * 0.23), nextEdge[2] + 0.049 * hump];
      triangle(palette[1], edge, back, nextEdge);
      triangle(palette[2], nextEdge, back, nextBack);
      triangle(palette[1], edge, fringe, nextEdge);
      triangle(palette[i % 3 === 0 ? 2 : 1], nextEdge, fringe, nextFringe);
      edge = nextEdge;
      back = nextBack;
      fringe = nextFringe;
    }

    for (let i = 0; i < Math.floor(span * 36); i++) {
      const x = (random() - 0.5) * span;
      const z = -0.06 - random() * depth * Math.cos(Math.PI * x / span);
      const height = 0.1 + random() ** 2 * 0.39;
      const lean = (random() - 0.34) * height;
      const angle = random() * Math.PI;
      const width = 0.022 + random() * 0.035;
      const dx = Math.cos(angle) * width, dz = Math.sin(angle) * width;
      const a: Point = [x - dx, 0.02, z - dz];
      const b: Point = [x + dx, 0.02, z + dz];
      const crown: Point = [x + lean * 0.36, height * 0.58, z + dz * 0.7];
      triangle(palette[1], a, b, crown);
      triangle(palette[2 + Math.floor(random() * 3)], a, crown, [x + lean, height, z + dz * 2.1]);
    }

    const strands = Math.ceil(span * 3.8);
    for (let i = 0; i < strands; i++) {
      const root = span * ((i + 0.16 + random() * 0.68) / strands - 0.5);
      const length = fall * (0.27 + random() * 0.73) * Math.cos(Math.PI * root / span) ** 0.65;
      const bend = (random() - 0.38) * length * 0.46;
      const nodes = Math.ceil(length / 0.12);
      const strandPoint = (t: number): Point => [
        root + bend * t + Math.sin(t * 8 + i) * 0.062 * t, -length * t,
        0.067 - 0.181 * THREE.MathUtils.smoothstep(length * t, 0.32, 0.71),
      ];
      let previous = strandPoint(0);
      for (let j = 1; j <= nodes; j++) {
        const t = j / nodes;
        const [x, y, z] = strandPoint(t);
        const width = (0.035 + (1 - t) * 0.086) * (0.69 + random() * 0.91);
        const side = (j + i) % 2 === 0 ? 1 : -1;
        const tip: Point = [x + side * width * (0.78 + random() * 0.79), y - width * 0.92, z + 0.041];
        const mid: Point = [x + side * width * 0.75, y - width * (random() - 0.1), z + 0.091];
        const center: Point = [x, y, z];
        triangle(palette[0], previous, center, [x - 0.017, y, z]);
        triangle(palette[2 + Math.floor(random() * 2)], center, mid, tip);
        triangle(palette[1], center, tip, [x + side * width * 0.81, y - width * 0.88, z + 0.025]);
        previous = center;
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  const moss = new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
  moss.castShadow = moss.receiveShadow = true;
  return moss;
}
