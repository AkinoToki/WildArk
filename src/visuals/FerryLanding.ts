import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { reflectInLake } from './LakeReflection';
import type { ProceduralMaterialSet } from './ProceduralMaterials';

type Point = [number, number, number];

class Parts {
  private readonly geometries: THREE.BufferGeometry[] = [];
  turn = 0;

  add(geometry: THREE.BufferGeometry, at: Point, tint: number | ((x: number, y: number) => THREE.Color), zAngle = 0): void {
    geometry.rotateZ(zAngle).translate(...at);
    const positions = geometry.getAttribute('position');
    const colors = new Float32Array(positions.count * 3);
    const solidColor = new THREE.Color(typeof tint === 'number' ? tint : 0xffffff);
    const colorAt = typeof tint === 'number' ? () => solidColor : tint;
    for (let i = 0; i < positions.count; i++) {
      colorAt(positions.getX(i), positions.getY(i)).toArray(colors, i * 3);
    }
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geometry.rotateY(this.turn);
    const indexed = geometry.index ? geometry : mergeVertices(geometry);
    this.geometries.push(indexed);
    if (indexed !== geometry) geometry.dispose();
  }

  box(size: Point, at: Point, color: number, angle = 0): void {
    this.add(new THREE.BoxGeometry(...size), at, color, angle);
  }

  cylinder(radius: number, height: number, at: Point, color: number, angle = 0): void {
    this.add(new THREE.CylinderGeometry(radius, radius, height, 8), at, color, angle);
  }

  mesh(material: THREE.MeshStandardMaterial): THREE.Mesh {
    const geometry = mergeGeometries(this.geometries)!;
    for (const part of this.geometries) part.dispose();
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  }
}

function colored(material: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  const result = material.clone();
  result.vertexColors = true;
  return result;
}

const timberTones = [0xc0a284, 0x9c8b76, 0xb5a799, 0xaca796, 0x9e8a78, 0xc4ad88, 0xbca990];
const steel = 0x405459;
const bumper = 0x263436;
const amber = 0xb98f50;
const blackPaint = 0x566463;

function buildLanding(mats: ProceduralMaterialSet): THREE.Group {
  const hull = new Parts(), wood = new Parts(), fittings = new Parts(), lamp = new Parts();
  const wet = new THREE.Color(0x293b3d);
  const moss = new THREE.Color(0x526549);
  const dry = new THREE.Color(0x788d95);
  hull.box([6.8, 1.47, 6.8], [0, -.065, 0], 0x354a4d);

  for (let face = 0; face < 4; face++) {
    hull.turn = fittings.turn = face * Math.PI / 2;
    for (let panel = 0; panel < 4; panel++) {
      const x = (panel - 1.5) * 1.68;
      hull.add(new THREE.BoxGeometry(1.657, 1.5, .092, 8, 12, 1), [x, -.05, 3.426], (u, y) => {
        const waterline = -.57 + .067 * Math.sin(u * 6 + face) + .037 * Math.sin(u * 14 + panel);
        return wet.clone()
          .lerp(moss, THREE.MathUtils.smoothstep(y, waterline - .11, waterline + .13))
          .lerp(dry, THREE.MathUtils.smoothstep(y, waterline + .12, waterline + .53))
          .multiplyScalar(.92 + .1 * Math.cos(panel * 2.3 + face) + .043 * Math.sin(u * 19 + y * 8));
      });
    }
    fittings.box([6.86, .118, .15], [0, .644, 3.418], steel);
    for (const x of [-3.17, 3.17]) {
      fittings.box([.33, 1.25, .17], [x, -.022, 3.415], steel);
      fittings.box([.23, .95, .12], [x, -.044, 3.44], bumper);
      for (const y of [-.33, .34]) fittings.box([.33, .078, .14], [x, y, 3.429], 0x6a7770);
    }

    if (face === 0 || face === 1) {
      for (let stripe = 0; stripe < 4; stripe++) {
        fittings.box([.115, .27, .009], [-2.6 + stripe * .18, .34, 3.478], stripe === 1 ? 0x9d8258 : amber, -.47);
      }
      fittings.box([1.08, .255, .015], [2.13, .32, 3.478], blackPaint);
      // Two berth digits, cut from the same faded paint as the hazard bars.
      for (const x of [1.99, 2.27]) for (const y of [.236, .398]) {
        fittings.box([.133, .024, .01], [x, y, 3.489], amber);
      }
      fittings.box([.128, .024, .01], [2.27, .319, 3.489], amber);
      for (const x of [1.926, 2.055]) fittings.box([.022, .18, .01], [x, .317, 3.489], amber);
      fittings.box([.022, .089, .01], [2.333, .361, 3.489], amber);
      fittings.box([.022, .089, .01], [2.207, .274, 3.489], amber);

      const pipePath = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-1.65, .39, 3.433), new THREE.Vector3(-1.58, .08, 3.433),
        new THREE.Vector3(-1.38, -.05, 3.433), new THREE.Vector3(.87, -.05, 3.433),
        new THREE.Vector3(1.03, -.17, 3.433), new THREE.Vector3(1.07, -.44, 3.433),
      ], false, 'centripetal');
      fittings.add(new THREE.TubeGeometry(pipePath, 26, .063, 7, false), [0, 0, 0], face === 0 ? 0xa87554 : 0x68847a);
      for (const x of [-.95, .35, .79]) fittings.cylinder(.071, .062, [x, -.05, 3.424], 0x68847a, Math.PI / 2);

      const rootX = face === 0 ? 2.67 : -2.76;
      for (let strand = 0; strand < 4; strand++) {
        const x = rootX + (strand - 1.5) * .109;
        const length = .43 + .13 * (strand % 3);
        fittings.box([.019, length, .014], [x, .61 - length / 2, 3.485], 0x4a6245, .08 * (strand - 1.5));
        for (let leaf = 0; leaf < 4; leaf++) {
          const dir = leaf % 2 ? 1 : -1;
          const y = .56 - leaf * length / 4;
          fittings.add(new THREE.OctahedronGeometry(.069).scale(.95, .52, .13),
            [x + .045 * dir, y, 3.483], leaf % 2 ? 0x62784b : 0x778d4e, dir * .6);
        }
      }
    }
  }

  fittings.turn = 0;
  fittings.box([7, .11, 7], [0, .716, 0], steel);
  for (let plank = 0; plank < 16; plank++) {
    const z = (plank - 7.5) * .4;
    const seam = ((plank * 7 % 5) - 2) * .67;
    wood.box([3.193 + seam, .14, .388], [(seam - 3.207) / 2, .734, z], timberTones[plank % 7]);
    wood.box([3.193 - seam, .14, .388], [(seam + 3.207) / 2, .734, z], timberTones[(plank + 3) % 7]);
  }

  for (const [x, z] of [[2.84, 2.83], [-2.84, 2.83], [2.84, -2.83]]) {
    fittings.box([.39, .044, .26], [x, .806, z], steel);
    fittings.cylinder(.068, .15, [x - .091, .888, z], bumper);
    fittings.cylinder(.068, .15, [x + .091, .888, z], bumper);
    fittings.cylinder(.059, .415, [x, .955, z], 0x58696b, Math.PI / 2);
  }

  const pole: Point = [-2.6, 2, -2.6];
  fittings.cylinder(.083, 2.4, pole, steel);
  fittings.box([.28, .14, .28], [-2.6, .865, -2.6], steel);
  fittings.box([.42, .045, .42], [-2.6, 2.895, -2.6], bumper);
  fittings.box([.42, .07, .42], [-2.6, 3.305, -2.6], bumper);
  for (const dx of [-.174, .174]) for (const dz of [-.174, .174]) {
    fittings.box([.035, .41, .035], [pole[0] + dx, 3.1, pole[2] + dz], steel);
  }
  lamp.box([.335, .37, .335], [-2.6, 3.09, -2.6], 0xffffff);

  const root = new THREE.Group();
  root.name = 'Frost Lake ferry landing';
  root.add(hull.mesh(colored(mats.concretePanel)), wood.mesh(colored(mats.warmWood)),
    fittings.mesh(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .79, metalness: .15 })),
    lamp.mesh(mats.nightWindowWarm));
  reflectInLake(root);
  return root;
}

function buildCrate(mats: ProceduralMaterialSet, index: number): THREE.Group {
  const wood = new Parts(), hardware = new Parts();
  wood.box([1.38, 1.38, 1.38], [0, 0, 0], 0x6b675b);
  for (let face = 0; face < 4; face++) {
    wood.turn = hardware.turn = face * Math.PI / 2;
    for (let row = 0; row < 5; row++) {
      wood.box([1.31, .249, .07], [0, (row - 2) * .26, .71], timberTones[(row + face + index) % 7]);
    }
    for (const x of [-.669, .669]) {
      hardware.box([.162, 1.5, .075], [x, 0, .711], steel);
      for (const y of [-.52, .52]) hardware.box([.046, .046, .015], [x, y, .742], 0x879894);
    }
    for (const y of [-.67, .67]) hardware.box([1.34, .16, .069], [0, y, .714], steel);
    hardware.box([1.61, .117, .044], [0, -.018, .726], 0x605b4b, face % 2 ? -.79 : .79);

    const x = face % 2 ? .36 : -.36;
    hardware.box([.305, .2, .011], [x, .365, .744], index === 1 ? 0xa1a998 : 0xbca67b);
    for (let bar = 0; bar < 3; bar++) {
      hardware.box([.158 - bar * .019, .018, .005], [x - .035, .411 - bar * .039, .747], 0x515b50);
    }
    hardware.box([.028, .102, .005], [x + .107, .373, .747], 0x7c7759);
  }
  wood.turn = hardware.turn = 0;
  for (let plank = 0; plank < 5; plank++) {
    const z = (plank - 2) * .266;
    wood.box([1.32, .067, .254], [0, .709, z], timberTones[(plank + index) % 7]);
  }
  for (const x of [-.67, .67]) hardware.box([.16, .067, 1.5], [x, .716, 0], steel);
  for (const z of [-.67, .67]) hardware.box([1.34, .067, .16], [0, .716, z], steel);

  const root = new THREE.Group();
  root.name = 'Floating ferry freight';
  root.add(wood.mesh(colored(mats.warmWood)),
    hardware.mesh(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .86, metalness: .13 })));
  reflectInLake(root);
  return root;
}

interface Landing {
  island: THREE.Group;
  crates: THREE.Group[];
}

const landings = new WeakMap<object, Landing>();

export function getFerryLanding(arena: object, mats: ProceduralMaterialSet): Landing {
  let landing = landings.get(arena);
  if (!landing) {
    landing = { island: buildLanding(mats), crates: [0, 1, 2].map(index => buildCrate(mats, index)) };
    landings.set(arena, landing);
  }
  // Physics applies pose and status tints to each crate independently.
  for (const crate of landing.crates) {
    crate.quaternion.identity();
    for (const child of crate.children as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>[]) {
      child.material.color.setHex(0xe4e7e1);
    }
  }
  return landing;
}

// The buoy-sized training marker keeps the same box and status tint as other
// dummies. The face and side repeat the dock's amber wayfinding graphics.
export function buildTrainingMarker(material: THREE.MeshStandardMaterial): THREE.Mesh {
  const sign = new Parts();
  sign.box([1.12,1.85,1.12],[0,-.05,0],0x374950);
  sign.box([1.23,.20,1.23],[0,-.95,0],0x263238);
  sign.box([1.14,.16,1.14],[0,.97,0],0x526369);
  for (let f = 0; f < 4; f++) {
    sign.turn = f*Math.PI/2;
    sign.box([1.14,1.28,.06],[0,.04,.57],0xc1c6b6);
    sign.box([1.18,.095,.07],[0,.77,.58],amber);
    for (const x of [-.51,.51]) sign.box([.11,1.45,.09],[x,.05,.58],steel);
    for (const y of [-.48,-.39]) sign.box([.5,.048,.02],[0,y,.604],steel);
    sign.add(new THREE.CircleGeometry(.39,12),[0,.13,.604],0x1a2b34);
    sign.add(new THREE.RingGeometry(.23,.32,24),[0,.13,.608],0xf5b51e);
    sign.add(new THREE.CircleGeometry(.106,12),[0,.13,.610],0xefa934);
  }
  material.vertexColors = true;
  material.metalness = .24;
  const mesh = sign.mesh(material);
  reflectInLake(mesh);
  return mesh;
}
