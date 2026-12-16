import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { getBrushField } from './BrushField';
import { reflectInLake } from './LakeReflection';

type Point = [number, number, number];
type Tint = number | ((x: number, y: number) => THREE.Color);

export const enum Finish {
  Mark,
  Steel,
  Enamel,
  Timber,
}

// A shared topology for all cargo panels. Three vertices meet at each clipped
// corner, one per adjacent face. Smooth normals across the narrow bevel mimic
// rolled sheet metal at just 44 triangles, with no vertex welding at startup.
const signs = (corner: number, axis: number) => corner & (1 << axis) ? 1 : -1;
function panelTopology() {
  const index: number[] = [], normals: number[] = [], uv: number[] = [];
  function quad(a: number,b: number,c: number,d: number, flip: boolean) {
    if (flip) index.push(a,d,c,a,c,b);
    else index.push(a,b,c,a,c,d);
  }
  for (let c=0; c<8; c++) {
    const base = c*3;
    if (signs(c,0)*signs(c,1)*signs(c,2) > 0) index.push(base,base+1,base+2);
    else index.push(base,base+2,base+1);
    for (let i=0; i<3; i++) {
      const j = (i+1)%3, k = (i+2)%3;
      const side = signs(c,i);
      normals.push(i===0 ? side : 0, i===1 ? side : 0, i===2 ? side : 0);
      uv.push((signs(c,j)+1)/2,(signs(c,k)+1)/2);
      if (signs(c,j)<0 && signs(c,k)<0) {
        const a = base+i, u = 3<<j, v = 3<<k;
        quad(a,a+u,a+u+v,a+v,side<0);
      }
      if (side<0) {
        const end = base+(3<<i);
        quad(base+j,end+j,end+k,base+k,signs(c,j)===signs(c,k));
      }
    }
  }
  return { index, normals, uv };
}
const panel = panelTopology();

function beveledPanel(size: Point, radius: number) {
  const cut = Math.min(radius, .49*Math.min(...size));
  const p = new Float32Array(24*3);
  for (let c=0; c<8; c++) {
    for (let face=0; face<3; face++) {
      for (let axis=0; axis<3; axis++) {
        p[9*c+3*face+axis] = signs(c,axis)*(size[axis]*.5-(axis===face ? 0 : cut));
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.BufferAttribute(p,3));
  geometry.setAttribute('normal',new THREE.Float32BufferAttribute(panel.normals,3));
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(panel.uv,2));
  geometry.setIndex(panel.index);
  return geometry;
}

export class PaintedParts {
  private readonly geometries: THREE.BufferGeometry[] = [];
  turn = 0;

  add(geometry: THREE.BufferGeometry, at: Point, tint: Tint, zAngle = 0, finish = Finish.Mark): void {
    geometry.rotateZ(zAngle).translate(...at);
    const positions = geometry.getAttribute('position');
    const colors = new Float32Array(positions.count * 3);
    const finishes = new Float32Array(positions.count).fill(finish);
    const flatColor = new THREE.Color(typeof tint === 'number' ? tint : 0xffffff);
    const colorAt = typeof tint === 'number' ? () => flatColor : tint;
    for (let i = 0; i < positions.count; i++) {
      colorAt(positions.getX(i), positions.getY(i)).toArray(colors, i * 3);
    }
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geometry.setAttribute('paintFinish', new THREE.BufferAttribute(finishes, 1));
    geometry.rotateY(this.turn);
    const indexed = geometry.index ? geometry : mergeVertices(geometry);
    this.geometries.push(indexed);
    if (indexed !== geometry) geometry.dispose();
  }

  box(size: Point, at: Point, tint: Tint, angle = 0, finish = Finish.Mark): void {
    this.add(new THREE.BoxGeometry(...size), at, tint, angle, finish);
  }

  bevel(size: Point, at: Point, color: number, radius: number, finish = Finish.Steel): void {
    this.add(beveledPanel(size, radius), at, color, 0, finish);
  }

  cylinder(radius: number, height: number, at: Point, color: number, angle = 0): void {
    this.add(new THREE.CylinderGeometry(radius, radius, height, 8), at, color, angle, Finish.Steel);
  }

  merge(): THREE.BufferGeometry {
    const merged = mergeGeometries(this.geometries)!;
    for (const part of this.geometries) part.dispose();
    this.geometries.length = 0;
    return merged;
  }

  mesh(material: THREE.MeshStandardMaterial): THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial> {
    return paintedMesh(this.merge(), material);
  }
}

function paintedMesh(geometry: THREE.BufferGeometry, material: THREE.MeshStandardMaterial) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

export function cargoPaint(color = 0xffffff): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ color, vertexColors: true, roughness: .85, metalness: .08 });
  material.customProgramCacheKey = () => 'cargo-paint';
  material.onBeforeCompile = shader => {
    shader.uniforms.uCargoBrush = { value: getBrushField() };
    shader.vertexShader = `
      attribute float paintFinish;
      varying float vPaintFinish;
      varying vec2 vPaintUv;
      varying vec3 vCargoPos;
      varying vec3 vCargoNormal;
      ${shader.vertexShader}
    `.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      vPaintFinish = paintFinish;
      vPaintUv = uv;
      vCargoPos = position;
      vCargoNormal = normal;
    `);
    shader.fragmentShader = `
      uniform sampler2D uCargoBrush;
      varying float vPaintFinish;
      varying vec2 vPaintUv;
      varying vec3 vCargoPos;
      varying vec3 vCargoNormal;
      ${shader.fragmentShader}
    `.replace('#include <color_fragment>', `
      #include <color_fragment>
      vec3 n = abs(normalize(vCargoNormal));
      vec3 p = vCargoPos;
      vec2 grainPlane = mix(p.xy, vec2(p.z, p.y), step(n.z, n.x));
      grainPlane = mix(grainPlane, p.xz, step(max(n.x, n.z), n.y));
      float timber = step(2.5, vPaintFinish);
      float weather = smoothstep(.2, 1.8, vPaintFinish);

      // The grain lies along the boards, while a broken dry pass follows the painted panels.
      vec2 brushUv = grainPlane * mix(vec2(.38,.56), vec2(.12,1.36), timber) + vec2(.29,.16);
      vec4 brush = texture2D(uCargoBrush, brushUv);
      float pigment = .69 * brush.r + .31 * brush.g;
      diffuseColor.rgb *= 1. + (pigment - .49) * mix(.12,.40,weather) + .067 * (brush.b - .5) * weather;
      diffuseColor.rgb *= mix(vec3(1.), vec3(1.06,1.022,.947), weather * smoothstep(.54,.69,pigment));

      // A few scratches expose pale grain or primer around the lips of each part.
      vec2 edges = min(vPaintUv, 1. - vPaintUv);
      float lip = 1. - smoothstep(.022, .17, min(edges.x,edges.y));
      float chip = lip * smoothstep(.09,.38,brush.a) * smoothstep(.49,.68,pigment + .065);
      float oxide = lip * smoothstep(.45,.74,brush.g) * smoothstep(.34,.52,1. - brush.r);
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuse * mix(vec3(.36,.17,.075), vec3(.53,.34,.17), timber), oxide * weather * .35);
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuse * mix(vec3(.60,.69,.66), vec3(.71,.55,.33), timber), chip * weather * .42);
    `).replace('#include <emissivemap_fragment>', `
      #include <emissivemap_fragment>
      #if NUM_HEMI_LIGHTS > 0
        // Soft daylight bounced into recessed faces from the surrounding site.
        float skyBounce = mix(.22,.08,smoothstep(.1,.92,vCargoNormal.y));
        totalEmissiveRadiance += diffuseColor.rgb * hemisphereLights[0].skyColor * skyBounce;
      #endif
    `).replace('#include <roughnessmap_fragment>', `
      #include <roughnessmap_fragment>
      roughnessFactor = mix(.79, .95, smoothstep(1.5, 3., vPaintFinish));
    `);
  };
  return material;
}

const frame = 0x445f62;
const inset = 0x344a4d;
const rim = 0x879891;
const ivory = 0xe5d9ba;
const safety = 0xe7b34a;
const textile = 0x747b53;
const wood = [0xbb946a, 0xcaa77b, 0xc49c71, 0xd4b183];

const segments = ['abcdef', 'bc', 'abged', 'abgcd'];
const glyphStrokes = [
  [0, .08, .088, .022], [.047, .04, .021, .072], [.047, -.04, .021, .072],
  [0, -.08, .088, .022], [-.047, -.04, .021, .072], [-.047, .04, .021, .072], [0, 0, .087, .021],
];

function stencil(parts: PaintedParts, digits: number[], x: number, y: number, z: number, color: number): void {
  digits.forEach((digit, index) => {
    for (const segment of segments[digit]) {
      const [u, v, w, h] = glyphStrokes[segment.charCodeAt(0) - 97];
      parts.add(new THREE.PlaneGeometry(w,h), [x + (index - .5) * .148 + u, y + v, z+.001], color);
    }
  });
}

function rimBolt(parts: PaintedParts, x: number, y: number, front: number, color: number): void {
  const bolt = new THREE.CylinderGeometry(.021, .024, .013, 6).rotateX(Math.PI / 2);
  parts.add(bolt, [x, y, front - .0065], color);
}

function drawCorner(parts: PaintedParts, x: number, y: number, front: number, color: number): void {
  parts.bevel([.24, .237, .093], [x, y, front - .055], color, .032);
  parts.box([.137, .028, .012], [x, y + .066, front - .006], rim);
  rimBolt(parts, x, y - .027, front, ivory);
}

export const FLOAT_CARGO_TINT = 0xe4e7e1;

export function buildFloatingCargo(index: number): THREE.Group {
  const parts = new PaintedParts();
  const paint = [ivory, 0xa0bfae, 0xd7aa60][index];
  const strap = [textile, 0xa37f49, 0x7a815a][index];
  parts.bevel([1.382, 1.39, 1.382], [0, 0, 0], 0x8f7253, .03, Finish.Timber);

  for (let face = 0; face < 4; face++) {
    parts.turn = face * Math.PI / 2;
    for (let row = 0; row < 4; row++) {
      parts.bevel([1.33, .276, .07], [0, (row - 1.5) * .287, .695],
        row === 2 ? paint : wood[(row + face + index) % wood.length], .015, Finish.Timber);
    }
    for (const x of [-.63, .63]) {
      parts.bevel([.113, 1.34, .065], [x, 0, .708], frame, .019);
      for (const y of [-.6315, .6315]) drawCorner(parts, x, y, .75, frame);
    }
    for (const y of [-.612, .612]) parts.bevel([1.17, .108, .076], [0, y, .71], frame, .02);

    if (face % 2 === 0) {
      for (const x of [-.331, .331]) {
        parts.box([.098, 1.32, .032], [x, 0, .734], strap);
        parts.bevel([.158, .175, .028], [x, .369, .736], inset, .015);
        parts.box([.119, .033, .01], [x, .393, .745], ivory);
        parts.box([.113, .021, .008], [x, .44, .746], safety);
      }
      stencil(parts, [0, index + 1], 0, .15, .731, 0x435957);
      for (const x of [-.086, .007, .10]) parts.box([.038, .084, .002], [x, -.294, .731], ivory, -.49);
    } else {
      parts.bevel([.404, .14, .034], [0, .093, .732], frame, .028);
      parts.box([.276, .061, .015], [0, .092, .738], inset);
      parts.box([.232, .026, .012], [0, .071, .744], rim);
    }
  }

  parts.turn = 0;
  for (let row = 0; row < 5; row++) {
    const z = (row - 2) * .263;
    parts.bevel([1.24, .069, .254], [0, .689, z], wood[(row + index) % wood.length], .012, Finish.Timber);
  }
  for (const x of [-.6315, .6315]) parts.bevel([.237, .093, 1.5], [x, .7035, 0], frame, .027);
  for (const z of [-.68, .68]) parts.bevel([1.077, .093, .14], [0, .7035, z], frame, .026);
  for (const x of [-.331, .331]) {
    parts.box([.098, .035, 1.399], [x, .721, 0], strap);
    parts.box([.14, .034, .177], [x, .726, .34], frame);
    parts.box([.13, .012, .042], [x, .744, .388], safety);
    parts.bevel([.18, .08, 1.41], [x, -.71, 0], frame, .024);
  }
  parts.box([.302, .006, .33], [0, .726, -.24], paint);
  parts.add(new THREE.BoxGeometry(.116, .004, .21).rotateY(.58), [0, .73, -.24], frame);

  const root = new THREE.Group();
  root.name = 'Floating ferry freight';
  root.add(parts.mesh(cargoPaint(FLOAT_CARGO_TINT)));
  reflectInLake(root);
  return root;
}

function buildHeavyGeometry(index: number): THREE.BufferGeometry {
  const parts = new PaintedParts();
  const paint = [ivory, safety, 0x75938f][index];
  const accent = index === 1 ? ivory : safety;
  parts.bevel([1.454, 1.39, 1.454], [0, -.006, 0], frame, .075);
  parts.bevel([1.58, .228, 1.58], [0, .668, 0], inset, .057);
  parts.bevel([1.55, .174, 1.55], [0, -.701, 0], frame, .04);
  parts.bevel([1.372, .115, 1.372], [0, .729, 0], paint, .036, Finish.Enamel);
  for (const x of [-.566, .566]) {
    parts.bevel([.208, .074, 1.448], [x, .759, 0], frame, .026);
    parts.bevel([.204, .086, 1.49], [x, -.757, 0], inset, .026);
    for (const z of [-.432, .432]) parts.box([.092, .008, .096], [x, .796, z], accent);
  }
  parts.box([.47, .012, .355], [0, .786, -.216], frame);
  for (const x of [-.139, 0, .139]) {
    const slash = new THREE.BoxGeometry(.064, .009, .25).rotateY(-.47);
    parts.add(slash, [x, .7955, -.216], accent);
  }

  for (let face = 0; face < 4; face++) {
    parts.turn = face * Math.PI / 2;
    parts.bevel([1.307, .954, .064], [0, -.01, .74], inset, .041);
    parts.bevel([1.177, .842, .062], [0, -.006, .755], paint, .036, Finish.Enamel);
    parts.box([.98, .05, .014], [0, .414, .774], rim, 0, Finish.Steel);
    parts.box([1.528, .118, .078], [0, -.55, .761], frame, 0, Finish.Steel);
    for (const x of [-.518, .518]) {
      parts.box([.156, .79, .047], [x, -.002, .776], frame, 0, Finish.Steel);
      for (const y of [-.297, .292]) rimBolt(parts, x, y, .8, rim);
    }
    for (const x of [-.68, .68]) {
      parts.bevel([.195, .94, .114], [x, 0, .743], frame, .031);
      for (const y of [-.648, .648]) drawCorner(parts, x, y, .8, frame);
    }
    if (face % 2 === 0) {
      for (const x of [-.324, .324]) {
        parts.bevel([.17, .206, .073], [x, .421, .763], frame, .026);
        parts.box([.107, .051, .01], [x, .416, .795], accent);
        parts.box([.09, .021, .012], [x, .466, .794], ivory);
      }
      parts.box([.91, .158, .01], [0, -.257, .786], frame, 0, Finish.Steel);
      for (let stripe = 0; stripe < 4; stripe++) {
        parts.box([.078, .126, .004], [-.184 + stripe * .12, -.257, .792], accent, -.48);
      }
      stencil(parts, [2, index + 1], 0, .063, .787, inset);
    } else {
      parts.bevel([.519, .202, .041], [0, .19, .779], frame, .024);
      parts.box([.39, .081, .028], [0, .193, .786], inset);
      parts.box([.29, .026, .021], [0, .17, .7895], rim);
      for (const y of [-.18, -.29]) {
        parts.box([.70, .045, .03], [0, y, .784], frame, 0, Finish.Steel);
      }
    }
  }
  return parts.merge();
}

const steelCases = new WeakMap<object, THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>[]>();

export function getHeavyCargoCase(arena: object, index: number): THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial> {
  let cases = steelCases.get(arena);
  if (!cases) {
    cases = [0, 1, 2].map(variant => {
      const mesh = paintedMesh(buildHeavyGeometry(variant), cargoPaint());
      mesh.name = 'Heavy steel originium freight';
      return mesh;
    });
    steelCases.set(arena, cases);
  }
  const mesh = cases[index];
  mesh.quaternion.identity();
  mesh.material.color.setHex(0xffffff);
  return mesh;
}
