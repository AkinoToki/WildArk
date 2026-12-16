import * as THREE from 'three';
import { buildFloatingCargo, cargoPaint, Finish, FLOAT_CARGO_TINT, PaintedParts } from './CargoCase';
import { reflectInLake } from './LakeReflection';
import type { ProceduralMaterialSet } from './ProceduralMaterials';

type Point = [number, number, number];

const timberTones = [0xc9aa80, 0xc5a381, 0xcab08e, 0xceb698, 0xbfa689, 0xd6b993, 0xc5ab84];
const steel = 0x405459;
const bumper = 0x263436;
const amber = 0xb98f50;

function buildLanding(mats: ProceduralMaterialSet): THREE.Group {
  const hull = new PaintedParts(), wood = new PaintedParts(), fittings = new PaintedParts(), lamp = new PaintedParts();
  const paintedSteel = 0x617c7c;
  const rubber = 0x40595c;
  const signalPaint = 0xe0ad50;
  const wet = new THREE.Color(0x4a696c);
  const moss = new THREE.Color(0x7f8f66);
  const primer = new THREE.Color(0xa4b8aa);
  const dry = new THREE.Color(0xb8c4b9);
  const tint = new THREE.Color();
  hull.box([6.8, 1.47, 6.8], [0, -.065, 0], 0x5e7477, 0, Finish.Steel);

  for (let face = 0; face < 4; face++) {
    hull.turn = fittings.turn = face * Math.PI / 2;
    for (let panel = 0; panel < 4; panel++) {
      const x = (panel - 1.5) * 1.68;
      hull.add(new THREE.BoxGeometry(1.648, 1.5, .092, 7, 12, 1), [x, -.05, 3.426], (u, y) => {
        const waterline = -.54 + .057 * Math.sin(u * 2.2 + face) + .036 * Math.sin(u * 6 + panel);
        const patina = .35 + .40 * THREE.MathUtils.smoothstep(Math.sin(u * 2.9 + face), -.7, .8);
        return tint.copy(wet)
          .lerp(moss, patina * THREE.MathUtils.smoothstep(y, waterline - .09, waterline + .12))
          .lerp(primer, THREE.MathUtils.smoothstep(y, waterline + .10, waterline + .48))
          .lerp(dry, THREE.MathUtils.smoothstep(y, -.05, .56))
          .multiplyScalar(.94 + .09 * Math.cos(panel * 2.3 + face));
      }, 0, Finish.Enamel);
      for (const side of [-1, 1]) {
        const bolt = new THREE.CylinderGeometry(.025, .028, .018, 6).rotateX(Math.PI / 2);
        fittings.add(bolt, [x + .73 * side, .39, 3.476], paintedSteel);
      }
    }
    fittings.bevel([6.86, .118, .15], [0, .644, 3.418], paintedSteel, .027);
    for (const x of [-3.17, 3.17]) {
      fittings.bevel([.33, 1.25, .17], [x, -.022, 3.415], paintedSteel, .042);
      fittings.bevel([.23, .95, .12], [x, -.044, 3.44], rubber, .033);
      for (const y of [-.33, .34]) fittings.box([.33, .078, .14], [x, y, 3.429], 0x6a7770);
    }

    if (face === 0 || face === 1) {
      for (let stripe = 0; stripe < 4; stripe++) {
        fittings.box([.115, .27, .009], [-2.6 + stripe * .18, .34, 3.478], stripe === 1 ? 0xc6a363 : signalPaint, -.47);
      }
      fittings.box([1.08, .255, .015], [2.13, .32, 3.478], 0x536e6c);
      // Two berth digits, cut from the same faded paint as the hazard bars.
      for (const x of [1.99, 2.27]) for (const y of [.236, .398]) {
        fittings.box([.133, .024, .01], [x, y, 3.489], signalPaint);
      }
      fittings.box([.128, .024, .01], [2.27, .319, 3.489], signalPaint);
      for (const x of [1.926, 2.055]) fittings.box([.022, .18, .01], [x, .317, 3.489], signalPaint);
      fittings.box([.022, .089, .01], [2.333, .361, 3.489], signalPaint);
      fittings.box([.022, .089, .01], [2.207, .274, 3.489], signalPaint);

      const pipePath = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-1.65, .39, 3.433), new THREE.Vector3(-1.58, .08, 3.433),
        new THREE.Vector3(-1.38, -.05, 3.433), new THREE.Vector3(.87, -.05, 3.433),
        new THREE.Vector3(1.03, -.17, 3.433), new THREE.Vector3(1.07, -.44, 3.433),
      ], false, 'centripetal');
      fittings.add(new THREE.TubeGeometry(pipePath, 26, .063, 7, false), [0, 0, 0], face === 0 ? 0xc18963 : 0x729d92);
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
  fittings.bevel([7, .11, 7], [0, .716, 0], paintedSteel, .028);
  for (let plank = 0; plank < 16; plank++) {
    const z = (plank - 7.5) * .4;
    const seam = ((plank * 7 % 5) - 2) * .67;
    wood.bevel([3.193 + seam, .14, .388], [(seam - 3.207) / 2, .734, z], timberTones[plank % 7], .014, Finish.Timber);
    wood.bevel([3.193 - seam, .14, .388], [(seam + 3.207) / 2, .734, z], timberTones[(plank + 3) % 7], .014, Finish.Timber);
  }

  for (const [x, z] of [[2.84, 2.83], [-2.84, 2.83], [2.84, -2.83]]) {
    fittings.box([.39, .044, .26], [x, .806, z], paintedSteel);
    fittings.cylinder(.068, .15, [x - .091, .888, z], rubber);
    fittings.cylinder(.068, .15, [x + .091, .888, z], rubber);
    fittings.cylinder(.059, .415, [x, .955, z], 0x58696b, Math.PI / 2);
  }

  const pole: Point = [-2.6, 2, -2.6];
  fittings.cylinder(.083, 2.4, pole, paintedSteel);
  fittings.box([.28, .14, .28], [-2.6, .865, -2.6], paintedSteel);
  fittings.box([.42, .045, .42], [-2.6, 2.895, -2.6], rubber);
  fittings.box([.42, .07, .42], [-2.6, 3.305, -2.6], rubber);
  for (const dx of [-.174, .174]) for (const dz of [-.174, .174]) {
    fittings.box([.035, .41, .035], [pole[0] + dx, 3.1, pole[2] + dz], paintedSteel);
  }
  lamp.box([.335, .37, .335], [-2.6, 3.09, -2.6], 0xffffff);

  const root = new THREE.Group();
  root.name = 'Frost Lake ferry landing';
  const finish = cargoPaint();
  root.add(hull.mesh(finish), wood.mesh(finish), fittings.mesh(finish), lamp.mesh(mats.nightWindowWarm));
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
    landing = { island: buildLanding(mats), crates: [0, 1, 2].map(buildFloatingCargo) };
    landings.set(arena, landing);
  }
  // Physics applies pose and status tints to each crate independently.
  for (const crate of landing.crates) {
    crate.quaternion.identity();
    for (const child of crate.children as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>[]) {
      child.material.color.setHex(FLOAT_CARGO_TINT);
    }
  }
  return landing;
}

// The buoy-sized training marker keeps the same box and status tint as other
// dummies. The face and side repeat the dock's amber wayfinding graphics.
export function buildTrainingMarker(material: THREE.MeshStandardMaterial): THREE.Mesh {
  const sign = new PaintedParts();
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
