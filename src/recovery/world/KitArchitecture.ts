import * as THREE from 'three';
import { span as CELL, stairStart, stairEnd, stairRise, stairRun, landingDepth } from '../sim/stairLayout';
import { PaintedBatch } from './PaintedBatch';

export type KitPart = 'base' | 'wall' | 'door' | 'window' | 'roof' | 'terrace' | 'stairs';

/** Full dimensions in metres. Rotate about local X by roll, then apply the
 * cell's quarter turn to both the centre and the orientation. */
export interface KitSolid {
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  d: number;
  roll: number;
}

const HALF = CELL / 2, FLOOR = .16, EAVE = 2.66, TERRACE = stairRise;
const WALL = .14, EDGE = HALF - WALL / 2, JAMB = .82, LINTEL = 2.42;
const RUN = 1.708, RISE = .72, PITCH = Math.atan2(RISE, RUN), SLOPE = Math.hypot(RUN, RISE);
const SHEET = .108, TOP = EAVE + RISE / 2 + SHEET * Math.cos(PITCH) / 2;
const SIDES = [-1, 1];
const CHIMNEY_X = 1.07, CHIMNEY_Z = -.75, CAP = 3.82;

function box(x: number, y: number, z: number, w: number, h: number, d: number, roll = 0): KitSolid {
  return { x, y, z, w, h, d, roll };
}

function slope(side: number): KitSolid {
  return box(0, TOP, side * RUN / 2, 3.44, SHEET, SLOPE, side * PITCH);
}

const stairAngle = Math.atan2(stairRise, stairRun);
const diagonal = Math.hypot(stairRun, stairRise);
const landingZ = (HALF + stairStart) / 2;
const middleZ = (stairStart + stairEnd) / 2;
const railX = .811;

// Lift the top of the sloped box onto the line between the upper landing
// and the foot of the flight. A capsule can walk it at any frame cadence.
function stairSolids(): KitSolid[] {
  const skin = .16, normalY = Math.cos(stairAngle), normalZ = Math.sin(stairAngle);
  const solids = [
    box(0, stairRise - .07, landingZ, 1.71, .14, landingDepth),
    box(0, stairRise / 2 - skin * normalY / 2, middleZ - skin * normalZ / 2,
      1.71, skin, diagonal, stairAngle),
  ];
  for (const side of SIDES) {
    const x = side * railX;
    solids.push(
      box(x, stairRise + .46, landingZ, .09, .92, landingDepth),
      box(x, stairRise / 2 + .45, middleZ, .09, .96 * normalY, diagonal, stairAngle),
      box(x, 1.33, landingZ, .115, 2.66, .135),
    );
  }
  return solids;
}

/** Local boxes stay invariant across turns so the scene can compose its own
 * world transform once. The opening has no sill, hidden centre or floor. */
export function kitSolids(kind: KitPart, _turn: number): KitSolid[] {
  switch (kind) {
    case 'stairs': return stairSolids();
    case 'base': return [box(0, FLOOR / 2, 0, CELL, FLOOR, CELL)];
    case 'terrace': return [box(0, (EAVE + TERRACE) / 2, 0, CELL, TERRACE - EAVE, CELL)];
    case 'window':
    case 'wall':
      return [box(0, (FLOOR + EAVE) / 2, EDGE, CELL, EAVE - FLOOR, WALL)];
    case 'door':
      return [
        ...SIDES.map(side => box(side * (HALF + JAMB) / 2, (FLOOR + LINTEL) / 2, EDGE,
          HALF - JAMB, LINTEL - FLOOR, WALL)),
        box(0, (LINTEL + EAVE) / 2, EDGE, CELL, EAVE - LINTEL, WALL),
      ];
    case 'roof':
      return [
        ...SIDES.map(slope),
        box(0, 3.45, 0, CELL, .10, .194),
        // Stepped gable infill under the two slopes, clear of the room below.
        ...SIDES.map(side => box(side * EDGE, 2.795, 0, .104, .27, 2.28)),
        ...SIDES.map(side => box(side * EDGE, 3.07, 0, .104, .28, .94)),
        box(CHIMNEY_X, (3.08 + CAP) / 2, CHIMNEY_Z, .318, CAP - 3.08, .318),
      ];
  }
}

const STEEL = 0x20363c, PETROL = 0x225558, TEAL = 0x31746f, PATINA = 0x69a394;
const GOLD = 0xffc34b, COPPER = 0xc48641, CREAM = 0xffedc4, PLASTER = 0xf2d8a8;
const WALNUT = 0x613f30, CEDAR = 0x995639, OAK = 0xb87848, BIRCH = 0xe4ad6d;
const WOODS = [0xc78b58, 0xda9f65, 0xc18350, 0xcd935c, 0xd99b5d, 0xd09456];

// Right triangular prisms meet on the corner bisector. Two perpendicular
// panels can share a post without doubled, coplanar faces on either facade.
function corner(side: number) {
  const triangle = new THREE.Shape()
    .moveTo(-side * .5, -.5).lineTo(side * .5, -.5).lineTo(-side * .5, .5).closePath();
  return new THREE.ExtrudeGeometry(triangle, { depth: 1, bevelEnabled: false })
    .translate(0, 0, -.5).rotateX(-Math.PI / 2);
}
const END_POSTS = SIDES.map(corner);
const GABLE = new THREE.ExtrudeGeometry(
  new THREE.Shape().moveTo(-.5, -.5).lineTo(.5, -.5).lineTo(0, .5).closePath(),
  { depth: 1, bevelEnabled: false },
).translate(0, 0, -.5);

function bolt(b: PaintedBatch, x: number, y: number, z: number, width = .038) {
  b.add('hex', GOLD, x, y, z, width, .012, width, 0, Math.PI / 2);
}

/** A level, continuous floor. Inlays sit flush inside the top two millimetres. */
function deck(b: PaintedBatch, upper: boolean) {
  const bottom = upper ? EAVE : 0, top = upper ? TERRACE : FLOOR;
  b.add('box', STEEL, 0, (bottom + top - .018) / 2, 0, 3.478, top - bottom - .062, 3.478);
  b.add('box', STEEL, 0, bottom + .014, 0, CELL, .028, CELL);
  const spacing = 3.16 / 13;
  for (let i = -6; i <= 6; i++) {
    const z = i * spacing, joint = ((i + 6) % 3 - 1) * .803 + .32;
    for (const side of SIDES) {
      const x = (joint + side * 1.58) / 2, width = 1.58 - side * joint;
      const tint = WOODS[(i * 5 + 31 + side) % WOODS.length];
      b.add('box', tint, x, top - .023, z, width - .009, .042, spacing - .008);
      // Broken grain, plank ends and inset screw heads.
      b.add('bud', BIRCH, x + side * width * .09, top - .002, z + side * .052,
        width * .65, .004, .015, .014 * side);
      if ((i + side) % 3 === 0) {
        b.add('rock', OAK, x, top - .002, z - .031, .165, .004, .058);
        b.add('bud', CEDAR, x, top - .001, z - .031, .108, .002, .018);
      }
      b.add('hex', WALNUT, joint + side * .038, top - .002, z + side * .059, .023, .004, .023);
    }
  }
  for (const side of SIDES) {
    const rim = upper ? PETROL : WALNUT;
    b.add('box', rim, 0, top - .024, side * 1.665, CELL, .046, .17);
    b.add('box', rim, side * 1.665, top - .024, 0, .17, .046, 3.16);
    b.add('box', upper ? GOLD : COPPER, 0, top - .001, side * 1.626, 3.14, .002, .019);
    b.add('box', upper ? GOLD : COPPER, side * 1.626, top - .001, 0, .019, .002, 3.14);
    // Fascia reveals the thickness even when several decks run together.
    b.add('box', upper ? TEAL : OAK, 0, bottom + .055, side * 1.741, 3.16, .054, .018);
    b.add('box', upper ? TEAL : OAK, side * 1.741, bottom + .055, 0, .018, .054, 3.16);
    for (const end of SIDES) {
      b.add('box', upper ? STEEL : PETROL, side * 1.616, top - .003, end * 1.616, .252, .005, .252);
      b.add('hex', GOLD, side * 1.62, top - .001, end * 1.62, .069, .002, .069);
      if (upper) for (let slot = 0; slot < 6; slot++) {
        const offset = end * (.93 + slot * .086);
        b.add('box', STEEL, offset, top - .001, side * 1.694, .042, .002, .067, .19 * end);
        b.add('box', STEEL, side * 1.694, top - .001, offset, .067, .002, .042, .19 * side);
      }
    }
  }
}

function frame(b: PaintedBatch) {
  SIDES.forEach((side, index) => {
    const x = side * 1.548;
    // Foot, shaft and crown of each mitred corner.
    for (const [lo, hi, color] of [
      [FLOOR, .41, STEEL], [.41, .46, GOLD], [.46, 2.29, PETROL],
      [2.29, 2.35, COPPER], [2.35, EAVE, STEEL],
    ]) {
      const size = color === PETROL ? WALL - .012 : WALL;
      const centre = HALF - WALL + size / 2;
      b.add(END_POSTS[index], color, side * centre, (lo + hi) / 2, centre, size, hi - lo, size);
    }
    b.add('box', CEDAR, x, 1.41, EDGE, .124, 2.5, .119);
    b.add('box', BIRCH, x - side * .035, 1.395, 1.741, .019, 1.86, .008);
    for (const y of [.323, 2.429]) {
      b.add('box', TEAL, x, y, EDGE, .128, .21, .127);
      bolt(b, x, y, 1.744, .058);
    }
    b.add('box', PATINA, side * 1.675, 1.367, 1.743, .024, 1.66, .013);
  });
  b.add('box', WALNUT, 0, 2.585, EDGE, 3.012, .15, .116);
  b.add('box', BIRCH, 0, 2.595, 1.741, 2.96, .052, .009);
}

function lowerPanel(b: PaintedBatch, x: number, width: number, boards: number) {
  b.add('box', WALNUT, x, .557, EDGE, width, .794, .064);
  for (let i = 0; i < boards; i++) {
    const dx = x - width / 2 + (i + .5) * width / boards;
    b.add('box', WOODS[(i * 5 + 1) % WOODS.length], dx, .562, EDGE, width / boards - .006, .584, .084);
    b.add('bud', OAK, dx + .026, .539, 1.723, .017, .41, .007, 0, 0, .037 * Math.sin(i));
  }
  b.add('box', STEEL, x, .229, EDGE, width, .138, .115);
  b.add('box', PETROL, x, .873, EDGE, width, .096, .119);
  b.add('box', GOLD, x, .885, 1.742, width, .016, .007);
  b.add('box', BIRCH, x, .935, EDGE, width, .046, .127);
}

function wall(b: PaintedBatch) {
  lowerPanel(b, 0, 2.98, 18);
  b.add('box', PLASTER, 0, 1.73, EDGE, 2.98, 1.562, .072);
  for (const side of SIDES) {
    b.add('box', OAK, side * .88, 1.738, EDGE, .09, 1.56, .105);
    b.add('box', CEDAR, side * 1.209, 1.249, EDGE, .082, .814, .102, 0, 0, -side * .727);
    b.add('box', CEDAR, side * 1.209, 2.213, EDGE, .082, .814, .102, 0, 0, side * .727);
    b.add('box', PETROL, side * .88, 1.736, EDGE, .114, .203, .115);
    bolt(b, side * .88, 1.736, 1.741);
  }
  // Painted landscape in the centre panel. Fine copper rules, a sunrise,
  // two layers of ridges and a line of firs are all part of the same mesh.
  b.add('box', WALNUT, 0, 1.74, 1.718, 1.351, .726, .019);
  b.add('box', COPPER, 0, 1.74, 1.727, 1.30, .677, .008);
  b.add('box', 0x8abcb1, 0, 1.74, 1.731, 1.266, .64, .006);
  b.add('round', GOLD, .269, 1.864, 1.735, .269, .003, .269, 0, Math.PI / 2);
  for (const [x, y, w] of [[-.34, 1.924, .265], [-.25, 1.89, .152], [.394, 1.815, .26]]) {
    b.add('bud', CREAM, x, y, 1.738, w, .025, .003);
  }
  b.add(GABLE, 0x557b7a, -.236, 1.645, 1.739, .79, .445, .002);
  b.add(GABLE, 0x476668, .175, 1.614, 1.741, .89, .38, .002);
  b.add(GABLE, CREAM, -.236, 1.829, 1.741, .14, .077, .002);
  b.add('box', PETROL, 0, 1.463, 1.743, 1.26, .078, .002);
  for (let i = 0; i < 11; i++) {
    const h = .124 + .116 * Math.sin(i * 2.36) ** 2;
    b.add(GABLE, i % 2 ? STEEL : TEAL, -.56 + i * .112, 1.461 + h / 2, 1.746, .122, h, .003);
  }
}

function windowWall(b: PaintedBatch, glass: PaintedBatch) {
  lowerPanel(b, 0, 2.98, 18);
  b.add('box', PLASTER, 0, 2.421, EDGE, 2.98, .195, .08);
  for (const side of SIDES) {
    const x = side * 1.303;
    // Louvered shutters lie flat against the plaster inside the cell.
    b.add('box', PLASTER, x, 1.65, EDGE, .372, 1.394, .069);
    b.add('box', PETROL, x, 1.64, 1.718, .282, 1.275, .019);
    for (let i = 0; i < 12; i++) {
      b.add('box', i % 2 ? TEAL : 0x347d79, x, 1.117 + i * .094, 1.732, .235, .082, .017, 0, -.182);
    }
    for (const y of [1.06, 2.214]) b.add('box', GOLD, x, y, 1.735, .232, .024, .013);
    b.add('box', WALNUT, side * 1.1, 1.64, EDGE, .102, 1.432, .115);
    b.add('box', BIRCH, side * 1.076, 1.65, 1.739, .034, 1.325, .009);
    b.add('box', TEAL, side * .535, 1.64, EDGE, .039, 1.34, .071);
  }
  b.add('box', WALNUT, 0, 2.32, EDGE, 2.342, .09, .115);
  b.add('box', TEAL, 0, 1.64, EDGE, .067, 1.36, .103);
  b.add('box', TEAL, 0, 1.945, EDGE, 2.14, .056, .09);
  b.add('box', OAK, 0, .99, EDGE, 2.371, .083, .134);
  b.add('box', COPPER, 0, 1.176, 1.735, .034, .237, .024);
  b.add('box', GOLD, .058, 1.213, 1.743, .119, .029, .012);
  // Independent panes allow a view through the house from either side.
  for (let i = 0; i < 4; i++) {
    const x = (i - 1.5) * .53;
    glass.add('box', i % 2 ? 0x84c7d4 : 0x9cd8da, x, 1.47, EDGE, .515, .93, .018);
    glass.add('box', 0xb5ebed, x, 2.125, EDGE, .515, .335, .018);
    if (i === 1 || i === 2) continue;
    for (const dx of [-.058, .039]) {
      glass.add('bud', 0xfffcdf, x + dx, 1.492, 1.693, dx < 0 ? .148 : .038, .859, .006, 0, 0, -.375);
    }
  }
}

function entrance(b: PaintedBatch, lamps: PaintedBatch) {
  // The two leaves slide over the outside panels. Their handles and trim
  // all stay outside the 1.64 m passage.
  for (const side of SIDES) {
    const x = side * 1.209;
    lowerPanel(b, x, .574, 4);
    b.add('box', PLASTER, x, 1.728, EDGE, .574, 1.563, .075);
    b.add('box', STEEL, side * .878, 1.337, EDGE, .116, 2.354, .133);
    b.add('box', GOLD, side * .85, 1.363, 1.747, .019, 2.154, .005);
    for (const y of [.324, 2.261]) {
      b.add('box', TEAL, side * .884, y, EDGE, .128, .157, .139);
    }
    for (const dx of [-.222, .222]) b.add('box', CEDAR, x + dx, 1.697, EDGE, .057, 1.508, .099);
    // Lantern glazing set behind a brass grille.
    b.add('box', PETROL, x, 1.951, 1.715, .345, .669, .034);
    lamps.add('box', 0xffde90, x, 1.951, 1.733, .259, .574, .012);
    for (const y of [1.697, 1.952, 2.206]) b.add('box', STEEL, x, y, 1.741, .301, .033, .012);
    for (const dx of [-.101, .101]) b.add('box', COPPER, x + dx, 1.95, 1.742, .021, .574, .013);
    b.add('box', WALNUT, x, 1.208, 1.713, .322, .444, .02);
    b.add('box', TEAL, x, 1.208, 1.723, .247, .357, .016);
    b.add('round', GOLD, x, 1.232, 1.735, .054, .284, .025);
    for (const y of [1.09, 1.368]) bolt(b, x, y, 1.742, .061);
    b.add('box', BIRCH, x, 2.395, EDGE, .573, .079, .11);
  }
  b.add('box', PETROL, 0, 2.473, EDGE, 1.889, .106, .129);
  for (const side of SIDES) {
    b.add('box', GOLD, side * .53, 2.467, 1.744, .643, .026, .009);
    // Folded wheat on the transom echoes the emblem of the field shelter.
    b.add('bud', CREAM, side * .073, 2.498, 1.741, .061, .165, .012, 0, 0, -side * .773);
  }
  b.add('bud', GOLD, 0, 2.521, 1.741, .066, .176, .014);
}

function gableEnd(b: PaintedBatch, side: number) {
  const x = side * EDGE;
  b.add(GABLE, PLASTER, x, 3.02, 0, 3.405, .72, .074, Math.PI / 2);
  b.add('box', WALNUT, x, 2.709, 0, .124, .098, 3.402);
  b.add('box', BIRCH, x, 2.807, 0, .101, .108, .12);
  for (const end of SIDES) {
    b.add('box', OAK, x, 3.061, end * .85, .116, .092, 1.831, 0, end * PITCH);
    b.add('box', GOLD, side * 1.74, 3.046, end * .85, .012, .026, 1.789, 0, end * PITCH);
    b.add('box', OAK, x, 2.903, end * .638, .085, .325, .062);
    b.add('box', CEDAR, x, 2.918, end * .402, .089, .478, .059, 0, -end * .754);
    b.add('box', PATINA, side * 1.728, 2.713, end * .82, .038, .024, 1.394);
  }
  b.add('round', COPPER, side * 1.714, 3.01, 0, .492, .041, .492, 0, 0, Math.PI / 2);
  b.add('round', STEEL, side * 1.735, 3.01, 0, .418, .014, .418, 0, 0, Math.PI / 2);
  for (let i = -2; i <= 2; i++) {
    b.add('box', i === 0 ? GOLD : TEAL, side * 1.744, 3.01 + i * .066, 0,
      .011, .032, .372 - .025 * i * i);
  }
}

function roof(b: PaintedBatch) {
  for (const side of SIDES) {
    const p = slope(side);
    b.add('box', PETROL, p.x, p.y, p.z, p.w, p.h, p.d, 0, p.roll);
    const dy = Math.cos(PITCH), dz = side * Math.sin(PITCH);
    // Standing seams follow the same pitch as the two walkable roof boxes.
    for (let i = 0; i < 10; i++) {
      const x = (i - 4.5) * .339;
      const layer = SHEET / 2 + .003;
      b.add('box', [0x2d6b6b, 0x356e6b, 0x2c6263][i % 3], x, TOP + layer * dy, p.z + layer * dz,
        .335, .009, SLOPE - .032, 0, p.roll);
      b.add('box', STEEL, x - .167, TOP + .067 * dy, p.z + .067 * dz,
        .026, .031, SLOPE - .063, 0, p.roll);
    }
    for (const x of [-1.23, -.41, .41, 1.23]) {
      b.add('box', CEDAR, x, TOP - .06 * dy, p.z - .06 * dz, .082, .068, SLOPE - .26, 0, p.roll);
    }
    // Continuous gutter lip and four brass hanger straps.
    b.add('box', STEEL, 0, 2.711, side * 1.701, 3.45, .102, .094);
    b.add('box', PATINA, 0, 2.748, side * 1.742, 3.442, .022, .016);
    for (const x of [-1.467, -.489, .489, 1.467]) {
      b.add('box', COPPER, x, 2.711, side * 1.701, .064, .102, .098);
    }
    gableEnd(b, side);
  }
  b.add('box', STEEL, 0, 3.451, 0, CELL, .086, .194);
  b.add('box', TEAL, 0, 3.492, 0, 3.19, .016, .128);
  for (const side of SIDES) b.add('box', GOLD, side * 1.63, 3.452, 0, .066, .096, .213);

  const x = CHIMNEY_X, z = CHIMNEY_Z;
  b.add('box', STEEL, x, 3.189, z, .506, .064, .53, 0, -PITCH);
  b.add('box', 0x8a5742, x, 3.354, z, .294, .607, .292);
  for (let row = 0; row < 5; row++) {
    const y = 3.231 + .09 * row;
    b.add('box', row % 2 ? 0xc0734b : 0xb46848, x, y, z, .308, .081, .308);
    b.add('box', 0x89543f, x + (row % 2 ? .06 : -.06), y, z + .154, .011, .082, .006);
  }
  b.add('box', STEEL, x, 3.665, z, .366, .067, .366);
  b.add('box', 0x1c272c, x, 3.731, z, .243, .08, .243);
  for (const dx of SIDES) for (const dz of SIDES) {
    b.add('box', COPPER, x + dx * .139, 3.731, z + dz * .139, .025, .091, .025);
  }
  b.add('box', TEAL, x, CAP - .031, z, .39, .062, .39);
}

function stairs(b: PaintedBatch) {
  const treads = 18, run = stairRun / treads, rise = stairRise / treads;
  b.add('box', STEEL, 0, stairRise - .10, landingZ, 1.71, .08, landingDepth);
  for (let i = 0; i < 4; i++) {
    b.add('box', WOODS[i], 0, stairRise - .032, HALF + (i + .5) * landingDepth / 4,
      1.69, .064, landingDepth / 4 - .006);
  }
  // Each visible tread crosses the walkable plane at its midpoint.
  for (let i = 0; i < treads; i++) {
    const z = stairStart + (i + .5) * run, y = stairRise - (i + .5) * rise;
    b.add('box', WOODS[i % 6], 0, y - .034, z, 1.608, .068, run + .018);
    b.add('box', i % 3 ? BIRCH : GOLD, 0, y - .014, z + run * .49, 1.59, .035, .037);
    if (i < treads - 1) b.add('box', WALNUT, 0, y - .107, z + run * .364, 1.50, .112, .044);
    for (const side of SIDES) b.add('hex', STEEL, side * .694, y, z, .037, .008, .037);
  }
  for (const side of SIDES) {
    const x = side * railX;
    b.add('box', PETROL, x, 1.333, landingZ, .115, 2.666, .135);
    b.add('box', STEEL, x, .106, landingZ, .162, .212, .182);
    b.add('box', GOLD, x, .215, landingZ, .154, .044, .171);
    b.limb([x, 1.53, landingZ], [x, 1.97, stairStart + 1.14], .088, CEDAR, 'box');
    b.add('box', TEAL, x, stairRise / 2 + .033, middleZ - .016, .10, .188, diagonal - .19, 0, stairAngle);
    // The posts at the far end are keyed into the ground. The brass bands
    // and gold nosings distinguish the entrance from the outer stringers.
    for (let j = -1; j <= 6; j++) {
      const t = Math.max(0, j) / 6;
      const z = j < 0 ? HALF + .046 : stairStart + t * (stairRun - .041);
      const y = stairRise * (1 - t);
      b.add('box', PETROL, x, y + .445, z, .077, .89, .077);
      b.add('box', COPPER, x, y + .848, z, .088, .084, .088);
      if (j === 6 || j === 0) {
        b.add('box', STEEL, x, y + .108, z, .116, .214, .118);
        b.add('box', GOLD, x, y + .221, z, .113, .061, .113);
      }
    }
    for (const height of [.4, .92]) {
      const color = height > .8 ? BIRCH : TEAL;
      b.add('box', color, x, stairRise + height, landingZ, .085, .062, landingDepth);
      b.add('box', color, x, stairRise / 2 + height, middleZ, .085, .062, diagonal, 0, stairAngle);
    }
  }
}

/** The pivot is the cell centre at ground level for every part. Ghosts can
 * replace the material on each mesh of a clone while preserving its pivot. */
export function buildKitPart(kind: KitPart, turn: number): THREE.Group {
  const group = new THREE.Group();
  group.name = 'field_house_' + kind;
  group.rotation.y = turn * Math.PI / 2;
  const b = new PaintedBatch(), accent = new PaintedBatch();
  switch (kind) {
    case 'base': deck(b, false); break;
    case 'terrace': deck(b, true); break;
    case 'wall': frame(b); wall(b); break;
    case 'door': frame(b); entrance(b, accent); break;
    case 'window': frame(b); windowWall(b, accent); break;
    case 'roof': roof(b); break;
    case 'stairs': stairs(b); break;
  }
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: kind === 'roof' ? .64 : .84, metalness: kind === 'roof' ? .21 : .035,
  });
  const mesh = new THREE.Mesh(b.bake(), material);
  mesh.name = kind + ' structure';
  mesh.castShadow = mesh.receiveShadow = true;
  group.add(mesh);
  if (kind === 'window' || kind === 'door') {
    const finish = new THREE.MeshStandardMaterial(kind === 'window' ? {
      vertexColors: true, roughness: .21, transparent: true, depthWrite: false,
      opacity: .37, emissive: 0x3e8491, emissiveIntensity: .17,
    } : {
      vertexColors: true, roughness: .5, emissive: 0xff9f2c, emissiveIntensity: 1.046,
    });
    const lens = new THREE.Mesh(accent.bake(), finish);
    lens.name = kind === 'window' ? 'window glass' : 'door lanterns';
    group.add(lens);
  }
  return group;
}

/** Extend the two stock door jambs to the village bay width. The floor and
 * lintel remain one shared contract for the static renderer and Rapier. */
export function villageDoor(width:number, eave:number, opening:number, clearHeight:number) {
  const at=FLOOR+clearHeight;
  return kitSolids('door',0).map(part => {
    const pier=part.x!==0;
    const w=pier ? (width-opening)/2 : width;
    const h=pier ? clearHeight : eave-at;
    return box(Math.sign(part.x)*(width-w)/2, (pier ? FLOOR : at)+h/2,0,w,h,part.d);
  });
}
