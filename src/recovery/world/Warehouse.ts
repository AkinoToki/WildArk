import * as T from 'three';
import { cargoPaint, Finish, PaintedParts } from '../../visuals/CargoCase';
import { PaintedBatch } from './PaintedBatch';

const ink = 0x1a2c39, frame = 0x324a54, panel = 0x537980, teal = 0x187573;
const edge = 0xb3c4bd, cream = 0xfff4d6, yellow = 0xffb62e, bronze = 0xb57127;
const sides = [-1, 1];
export const warehouseDeck = 1.806;

function housing(body: PaintedParts) {
  // Twin fork slots, through rails and yellow corner castings carry the load.
  body.bevel([1.92, .2, 1.49], [0, .134, 0], frame, .033);
  body.bevel([1.86, 1.5, 1.31], [0, .955, -.039], teal, .04, Finish.Enamel);
  for (const side of sides) {
    for (const end of sides) {
      const x = side * .946, z = end * .691;
      body.bevel([.167, 1.51, .169], [x, .936, z], frame, .027);
      body.box([.073, 1.33, .016], [x, .936, end * .776], ink);
      for (const y of [.112, 1.738]) {
        body.bevel([.208, y > 1 ? .212 : .224, .211], [x, y, z], yellow, .032, Finish.Enamel);
        body.bevel([.134, .075, .02], [x, y, end * .788], ink, .01);
        if (y > 1) body.bevel([.085, .018, .103], [x, 1.841, z], ink, .008);
      }
      body.box([.373, .095, .02], [side * .555, .134, end * .743], ink);
      body.box([.388, .018, .016], [side * .555, .185, end * .749], edge);
    }
    // Each side is built in local +Z so fasteners and louvres share the same inset.
    body.turn = side * Math.PI / 2;
    for (let i = -3; i <= 3; i++) {
      body.bevel([.109, 1.355, .073], [i * .157, .924, .948], panel, .018, Finish.Enamel);
    }
    body.box([1.21, .171, .064], [0, 1.315, .967], yellow, 0, Finish.Enamel);
    body.box([1.21, .025, .064], [0, 1.219, .967], bronze);
    for (let i = 0; i < 4; i++) {
      body.box([.055, .161, .012], [-.458 + i * .106, 1.315, 1.004], ink, -.43);
    }
    body.bevel([.798, .471, .065], [0, .702, .993], frame, .025);
    body.box([.725, .39, .016], [0, .702, 1.024], ink);
    for (let i = 0; i < 5; i++) {
      body.add(new T.BoxGeometry(.698, .041, .032).rotateX(-.48), [0, .555 + i * .073, 1.024], panel);
    }
    body.turn = 0;
  }
  // Two removable rear leaves, each with a recessed locking bar and cam shoes.
  body.turn = Math.PI;
  for (const side of sides) {
    const x = side * .413;
    body.bevel([.804, 1.324, .055], [x, .923, .708], panel, .018, Finish.Enamel);
    body.box([.80, .171, .016], [x, 1.315, .738], yellow, 0, Finish.Enamel);
    body.cylinder(.021, 1.244, [side * .14, .927, .765], edge);
    for (const y of [.356, .91, 1.495]) {
      body.box([.126, .059, .062], [side * .14, y, .766], frame);
      body.box([.113, .1, .058], [side * .814, y, .76], ink);
    }
    body.bevel([.367, .065, .052], [side * .28, .783, .772], frame, .012);
  }
  body.turn = 0;
}

function landingPad(body: PaintedParts) {
  body.bevel([1.998, .166, 1.556], [0, 1.695, 0], frame, .038);
  body.bevel([1.71, .046, 1.26], [0, 1.773, 0], panel, .021, Finish.Enamel);
  body.box([1.328, .024, 1.04], [0, warehouseDeck - .012, 0], ink);
  for (const side of sides) {
    body.box([.052, .028, 1.145], [side * .785, 1.796, 0], teal);
    for (const end of sides) {
      body.box([.266, .012, .055], [side * .466, warehouseDeck + .004, end * .452], yellow);
      body.box([.055, .012, .192], [side * .572, warehouseDeck + .004, end * .345], yellow);
    }
  }
}

// Flat stencils on the roll shutter identify the cargo bay and point upwards.
function shutter(body: PaintedParts) {
  const x = -.196;
  body.bevel([1.332, 1.36, .074], [x, .915, .645], ink, .024);
  for (let i = 0; i < 12; i++) {
    const y = .353 + .103 * i;
    body.box([1.221, .094, .053], [x, y, .69], i % 2 ? 0x719396 : 0x6a8a90, 0, Finish.Enamel);
    body.box([1.21, .012, .011], [x, y + .033, .719], 0x92aaa9);
  }
  for (const side of sides) {
    body.bevel([.081, 1.36, .128], [x + side * .628, .923, .692], frame, .017);
    body.box([.023, 1.23, .018], [x + side * .619, .935, .756], edge);
  }
  body.bevel([1.17, .089, .094], [x, .273, .704], ink, .012);
  body.box([1.131, .036, .012], [x, .276, .752], yellow);
  body.bevel([.363, .133, .047], [x, .445, .726], frame, .015);
  body.box([.298, .083, .009], [x, .445, .752], ink);
  body.bevel([.276, .04, .052], [x, .466, .771], edge, .011);
  const print = (u: number, v: number, w: number, h: number, a = 0) =>
    body.add(new T.PlaneGeometry(w, h), [x + u, .985 + v, .728], cream, a);
  for (const side of sides) {
    print(.153 * side, .199, .365, .052, -.45 * side);
    print(.153 * side, .045, .362, .052, .45 * side);
    print(.153 * side, -.212, .363, .052, .45 * side);
    print(.312 * side, -.003, .052, .302);
  }
  print(0, -.149, .052, .257);
  for (const side of sides) {
    body.box([.045, .149, .018], [x + side * .454, .946, .726], yellow);
    for (const wing of sides) {
      body.box([.101, .035, .018], [x + side * .454 + wing * .033, 1.006, .726], yellow, -.76 * wing);
    }
  }
}

function consolePanel(body: PaintedParts, lamps: PaintedBatch) {
  const x = .659;
  body.bevel([.391, 1.371, .173], [x, .923, .681], panel, .036, Finish.Enamel);
  body.bevel([.298, .469, .037], [x, 1.213, .768], frame, .016);
  body.box([.239, .182, .014], [x, 1.32, .786], ink);
  lamps.add('box', 0x53ffe2, x - .024, 1.35, .795, .156, .024, .008);
  for (let i = 0; i < 5; i++) {
    const h = .027 + (i % 3) * .016;
    body.box([.021, h, .009], [x - .087 + .043 * i, 1.255 + h / 2, .794], 0x70cbd1);
  }
  for (let i = 0; i < 9; i++) {
    body.box([.052, .036, .021], [x + (i % 3 - 1) * .075, 1.16 - Math.floor(i / 3) * .059, .785],
      i === 8 ? yellow : edge);
  }
  body.bevel([.27, .149, .031], [x, .827, .772], ink, .013);
  body.add(new T.CylinderGeometry(.05, .05, .021, 12).rotateX(Math.PI / 2),
    [x - .058, .827, .789], 0xe25e34);
  lamps.add('box', 0x66ffed, x + .056, .827, .79, .069, .03, .012);
  for (let i = 0; i < 4; i++) body.box([.229, .024, .017], [x, .43 + .062 * i, .768], ink);

  // Rolled hood, hazard tape and the yard's two-digit mark.
  body.bevel([1.344, .153, .162], [-.195, 1.58, .706], yellow, .029, Finish.Enamel);
  for (const side of sides) {
    for (let i = 0; i < 3; i++) {
      body.box([.043, .119, .008], [-.195 + side * (.37 + i * .095), 1.58, .79], ink, -.4);
    }
  }
  body.bevel([.544, .093, .019], [-.195, 1.58, .786], ink, .012);
  lamps.add('box', 0xc3fff0, -.195, 1.58, .798, .451, .034, .004);
  body.bevel([.383, .203, .112], [x, 1.615, .732], ink, .025);
  for (const side of sides) {
    body.box([.096, .026, .007], [x - .064, 1.615 + side * .063, .79], cream);
    body.box([.026, .117, .007], [x - .064 + side * .041, 1.615, .79], cream);
  }
  body.box([.107, .026, .007], [x + .067, 1.678, .79], yellow);
  body.box([.027, .148, .007], [x + .074, 1.616, .79], yellow, -.41);
}

export function buildWarehouse() {
  const group = new T.Group(), body = new PaintedParts(), lamps = new PaintedBatch();
  group.name = 'homestead_warehouse';
  housing(body);
  landingPad(body);
  shutter(body);
  consolePanel(body, lamps);
  const solid = body.mesh(cargoPaint());
  solid.name = 'warehouse painted body';
  const lens = new T.Mesh(lamps.bake(), new T.MeshStandardMaterial({
    vertexColors: true, emissive: 0x3bede3, emissiveIntensity: .83, roughness: .28,
  }));
  lens.name = 'warehouse indicator';
  group.add(solid, lens);
  return group;
}
