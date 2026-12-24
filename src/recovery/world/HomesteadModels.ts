import * as THREE from 'three';
import type { Structure } from '../sim/homestead';
import { PaintedBatch } from './PaintedBatch';
import { buildWarehouse } from './Warehouse';

const DARK = 0x2a4040, TEAL = 0x236e68, JADE = 0x51a391;
const BRASS = 0xd79341, GOLD = 0xffc65b, CREAM = 0xffedbf;
const BARK = 0x674237, TIMBER = 0x935537, OAK = 0xbe8050, PINE = 0xe4ae71;
const BOARDS = [0xb57247, 0xc38652, 0xd0965a, 0xaf6f46, 0xca8f5e];
const SIDES = [-1, 1];
const TAU = Math.PI * 2;

// A sewn grain emblem also appears on the nursery bed and the wayfinder.
function sprig(b: PaintedBatch, x: number, y: number, z: number, s: number) {
  b.add('box', CREAM, x, y, z, .055 * s, .82 * s, .077 * s);
  b.add('bud', CREAM, x, y + .36 * s, z, .18 * s, .37 * s, .084 * s);
  for (const side of SIDES) for (const row of [-.19, .06]) {
    b.add('bud', GOLD, x + side * .14 * s, y + row * s, z, .19 * s, .45 * s, .084 * s, 0, 0, -side * .75);
  }
}

function shelter(b: PaintedBatch, glass: PaintedBatch) {
  // Open from the front. The timber frame and rear windows leave the center
  // clear at ground level so a traveller can stand at the saved arrival point.
  const angle = Math.atan2(.88, 1.90);
  for (const side of SIDES) {
    const x = side * 1.64;
    for (const z of [-1.3, .43, 1.3]) {
      b.add('box', TIMBER, x, 1.2, z, .156, 2.4, .154);
      b.add('box', DARK, x, .14, z, .18, .28, .18);
      b.add('box', TEAL, x, .24, z, .188, .095, .188);
      b.add('box', GOLD, x, .295, z, .17, .026, .17);
      b.add('box', TEAL, x, 2.26, z, .18, .24, .18);
      b.add('box', GOLD, x, 2.16, z, .184, .04, .184);
    }
    // Sill, window and broad slats on each side, with a small rolled blind.
    for (let row = 0; row < 11; row++) {
      const y = .11 + .212 * row;
      if (row >= 5 && row <= 8) continue;
      b.add('box', BOARDS[(row + 1) % 5], x, y, -.43, .09, .204, 1.64);
    }
    b.add('box', TEAL, x, 1.06, -.43, .187, .077, 1.66);
    b.add('box', DARK, x, 1.48, -.43, .064, .81, .06);
    b.add('box', TIMBER, x, 1.49, -.43, .062, .05, 1.66);
    b.add('round', CREAM, x + side * .092, 1.93, -.43, .15, 1.45, .15, 0, Math.PI / 2);
    for (const z of [-.88, .02]) {
      b.add('round', TEAL, x + side * .092, 1.93, z, .16, .055, .16, 0, Math.PI / 2);
    }
    b.add('box', BARK, x, 2.37, 0, .17, .15, 2.9);
    for (const end of SIDES) {
      const z = end * 1.30;
      b.limb([x, 1.92, z], [side * 1.13, 2.36, z], .104, OAK, 'box');
      b.limb([0, 3.21, z], [side * 1.76, 2.38, z], .14, TIMBER, 'box');
      b.limb([side * .37, 2.42, z], [side * .81, 2.87, z], .082, PINE, 'box');
    }
    // Separate canvas gores, pitch seams and heavy weatherproof hems.
    for (let i = 0; i < 10; i++) {
      const z = (i - 4.5) * .30;
      const edge = i === 0 || i === 9;
      b.add('box', edge ? TEAL : [0xfbedc4, 0xe6cc98, 0xf6dfaf][i % 3], side * .938,
        2.865, z, 2.07, .086, .30, 0, 0, -side * angle);
      if (i > 0) b.add('box', i === 1 || i === 9 ? GOLD : 0xd8bb80, side * .955,
        2.906, z - .15, 2.06, .025, i === 1 || i === 9 ? .057 : .022, 0, 0, -side * angle);
    }
    b.add('box', DARK, side * 1.837, 2.39, 0, .115, .147, 3);
    b.add('box', JADE, side * 1.888, 2.415, 0, .019, .058, 3);
    // Riveted brackets on the two exposed front posts.
    for (const y of [.19, 2.27]) b.add('hex', GOLD, x, y, 1.397, .065, .025, .065, 0, Math.PI / 2);
    b.add('box', OAK, x - side * .048, 1.34, 1.379, .012, 1.55, .008);
  }
  b.add('box', TEAL, 0, 3.31, 0, .16, .13, 3);
  b.add('box', BRASS, 0, 3.38, 0, .07, .025, 2.99);
  for (const z of [-1.30, 1.30]) {
    b.add('box', BARK, 0, 2.36, z, 3.54, .156, .146);
    b.add('box', TIMBER, 0, 2.82, z, .128, .89, .128);
  }

  for (let row = 0; row < 11; row++) {
    const y = .11 + .212 * row;
    if (row < 5 || row > 8) {
      b.add('box', BOARDS[row % 5], 0, y, -1.3, 3.22, .204, .096);
    } else for (const side of SIDES) {
      b.add('box', BOARDS[row % 5], side * 1.19, y, -1.3, .78, .204, .096);
    }
  }
  for (const x of [-.83, 0, .83]) b.add('box', BARK, x, 1.48, -1.3, .075, .95, .14);
  for (const y of [1.06, 1.49, 1.91]) b.add('box', TEAL, 0, y, -1.3, 1.8, .065, .16);
  for (const side of SIDES) {
    b.limb([side * 1.52, .09, -1.24], [side * .82, .96, -1.24], .084, TIMBER, 'box');
    b.add('box', DARK, side * .96, 2.36, 1.39, 1.11, .07, .038);
    b.add('box', BRASS, side * .96, 2.36, 1.413, .91, .026, .017);
  }

  // A trail sketch above the hooks and a windowsill herb box mark this as a
  // place to return to. Both fit against the back wall, clear of the doorway.
  b.add('box', DARK, -1.197, 1.53, -1.228, .612, .682, .047);
  b.add('box', 0xeacf91, -1.197, 1.53, -1.197, .534, .607, .022);
  b.add('rock', JADE, -1.314, 1.473, -1.181, .181, .299, .021, 0, 0, -.253);
  for (let i = 0; i < 5; i++) {
    const x = -1.16 + .093 * Math.sin(i * 1.4), y = 1.313 + i * .102;
    b.add('round', i === 4 ? 0xc35338 : TEAL, x, y, -1.165, i % 2 ? .032 : .055, .014, i % 2 ? .032 : .055, 0, Math.PI / 2);
    if (i) b.limb([-1.16 + .093 * Math.sin((i - 1) * 1.4), y - .102, -1.173], [x, y, -1.173], .014, TIMBER, 'box');
  }
  b.add('box', DARK, -1.197, 1.111, -1.208, .54, .063, .085);
  for (const x of [-1.37, -1.20, -1.03]) b.add('hex', GOLD, x, 1.111, -1.148, .047, .064, .047, 0, Math.PI / 2);
  b.add('box', TIMBER, .583, 1.133, -1.16, .512, .158, .153);
  b.add('box', TEAL, .583, 1.191, -1.16, .528, .038, .165);
  for (let i = 0; i < 12; i++) {
    b.add('bud', [0x68904c, 0x9eb852, 0x549164][i % 3], .379 + i * .037, 1.266, -1.157,
      .074, .18 + .07 * Math.sin(i * 2.71), .074, i * 2.4, .39, .51 * Math.sin(i));
  }

  // Gable medallion and an amber lamp tucked safely against the right jamb.
  b.add('round', BRASS, 0, 2.76, 1.388, .637, .095, .637, 0, Math.PI / 2);
  b.add('round', TEAL, 0, 2.76, 1.445, .556, .037, .556, 0, Math.PI / 2);
  sprig(b, 0, 2.74, 1.475, .44);
  b.add('box', DARK, 1.493, 2.127, 1.307, .32, .055, .059);
  b.add('round', BRASS, 1.375, 2.054, 1.307, .025, .137, .025);
  for (const y of [1.72, 1.99]) b.add('hex', DARK, 1.375, y, 1.307, .20, .046, .20);
  glass.add('hex', CREAM, 1.375, 1.854, 1.307, .159, .24, .159);
}

function plot(b: PaintedBatch, stage: number) {
  b.add('box', 0x5d3f30, 0, .11, 0, 2.052, .22, 1.35);
  for (const side of SIDES) {
    for (const y of [.076, .22]) {
      b.add('box', y < .1 ? TIMBER : OAK, 0, y, side * .686, 2.14, .14, .094);
      b.add('box', y < .1 ? BARK : 0xa16b46, side * 1.028, y, 0, .09, .14, 1.34);
    }
    b.add('box', PINE, 0, .288, side * .687, 2.14, .031, .096);
    for (const end of SIDES) {
      b.add('box', TEAL, side * 1.02, .154, end * .67, .158, .308, .158);
      b.add('box', DARK, side * 1.02, .31, end * .67, .16, .039, .16);
      b.add('hex', GOLD, side * 1.02, .337, end * .67, .069, .024, .069);
    }
  }
  b.add('box', TEAL, -.66, .178, .731, .295, .217, .015);
  sprig(b, -.66, .17, .742, .179);
  for (let row = 0; row < 4; row++) {
    const z = (row - 1.5) * .305;
    b.add('canopy', stage ? 0x68412e : 0x815337, 0, .214, z, 2.1, .156, .335);
    for (let i = 0; i < 9; i++) {
      const n = row * 9 + i, angle = n * 2.4;
      const x = (i - 4) * .217 + .022 * Math.cos(angle), depth = z + .028 * Math.sin(angle);
      const y = .286 - .022 * Math.abs(x);
      if (stage === 0) {
        b.add('rock', i % 3 ? 0xe1b775 : 0xc9954d, x, y, depth, .104, .053, .066, angle);
        continue;
      }
      const h = (stage === 1 ? .193 : .643) + .077 * Math.sin(angle + row);
      const dx = .04 * Math.cos(angle), dz = .038 * Math.sin(angle);
      b.limb([x, .23, depth], [x + dx, y + h, depth + dz], .022, stage === 1 ? 0x598037 : 0xb98b35, 'box');
      for (const side of SIDES) {
        const green = stage === 1 ? (side > 0 ? 0xaacf57 : 0x6ba24d) : (side > 0 ? 0x9b9a3c : 0xddb944);
        const lift = stage === 1 ? .064 : .16;
        b.add('bud', green, x + dx * .53 + side * .057 * Math.cos(angle),
          y + h * .39 + lift, depth + dz * .53 + side * .057 * Math.sin(angle),
          2.2 * lift + .101, .045, .10, -angle, 0, side * (stage === 1 ? .72 : 1.15));
      }
      if (stage === 1) continue;
      // Pointed, paired spikelets alternate along the grain head.
      for (let k = 0; k < 6; k++) {
        const s = k % 2 ? 1 : -1;
        b.add('bud', [0xd99126, 0xffca45, 0xf3ad2e, 0xffdd74][(k + row) % 4],
          x + dx + s * .02 * Math.cos(angle), y + h - .087 + k * .036, depth + dz + s * .02 * Math.sin(angle),
          .063, .137, .056, -angle, .09, -s * .345);
      }
      b.add('bud', 0xffea8a, x + dx, y + h + .166, depth + dz, .037, .14, .03, angle);
    }
  }
}

// Two folded faces keep a leaf legible from underneath without enabling
// double-sided rendering on all the opaque timber in the same draw.
function mapleLeaf() {
  const outline = [
    [-.46, 0, 0], [-.34, .07, .38], [-.146, .13, .235], [.18, .065, .469],
    [.114, .11, .174], [.5, -.09, 0], [.114, .16, -.174], [.18, .078, -.469],
    [-.16, .076, -.23], [-.34, .05, -.38],
  ];
  const positions = [...outline.flat(), -.09, .15, 0];
  const vertices = new THREE.Float32BufferAttribute([...positions, ...positions], 3);
  const faces = [];
  for (let i = 0; i < 10; i++) {
    const next = (i + 1) % 10;
    faces.push(10, i, next, 21, 11 + next, 11 + i);
  }
  const leaf = new THREE.BufferGeometry().setAttribute('position', vertices).setIndex(faces);
  leaf.computeVertexNormals();
  return leaf;
}

const LEAF = mapleLeaf();

function maple(b: PaintedBatch, stage: number) {
  const young = stage === 0;
  const wide = young ? .27 : stage === 1 ? .64 : 1;
  const high = young ? .335 : stage === 1 ? .648 : 1;
  const bark = young ? 0x774e30 : 0x5c392e;
  const leaves = young
    ? [0x58804c, 0x7ca33b, 0xa8bf41, 0xe2ce62]
    : stage === 1
      ? [0x7a7637, 0xb7a942, 0xe0b43c, 0xf6d56b]
      : [0x9d3531, 0xd54e26, 0xf78b2e, 0xffc448];
  // Broad buttress roots and a bending central leader. The crowns overhang
  // the planting footprint, leaving only the trunk solid at walking height.
  b.add('trunk', bark, 0, .37 * high, 0, .38 * wide, .74 * high, .36 * wide);
  b.limb([0, .59 * high, 0], [-.13 * wide, 1.47 * high, .02 * wide], .27 * wide, BARK);
  b.limb([-.13 * wide, 1.42 * high, .02 * wide], [.158 * wide, 2.39 * high, -.026 * wide], .21 * wide, bark);
  b.limb([.158 * wide, 2.31 * high, -.026 * wide], [-.041 * wide, 3.40 * high, .011 * wide], .126 * wide, BARK);
  for (let i = 0; i < 8; i++) {
    const a = i * 2.4, dx = Math.cos(a) * wide, dz = Math.sin(a) * wide;
    b.limb([0, .34 * high, 0], [.47 * dx, .059 * high, .5 * dz], .139 * wide, i % 2 ? BARK : bark);
    b.limb([.15 * dx, .21 * high, .15 * dz], [.11 * dx, .67 * high, .11 * dz], .035 * wide, TIMBER, 'bud');
    b.add('rock', i % 2 ? 0x68543b : 0x8c713b, dx * .34, .032 * high, dz * .37,
      .27 * wide, .065 * high, .136 * wide, -a);
  }
  if (!young) {
    for (let i = 0; i < 17; i++) {
      const yaw = i * 2.4, r = wide * (.48 + .113 * Math.cos(i * .87));
      b.add(LEAF, leaves[i % 4], r * Math.cos(yaw), .019, r * Math.sin(yaw), .19 * wide, .091, .19 * wide, i * 1.78);
    }
  }
  const branches = young ? 5 : 10;
  for (let i = 0; i <= branches; i++) {
    const angle = i * 2.39996, tip = i === branches;
    const spread = tip ? 0 : (.818 - .308 * i / branches + .093 * Math.sin(i * 1.27)) * wide;
    const x = Math.cos(angle) * spread, z = Math.sin(angle) * spread;
    const y = high * (tip ? 3.44 : 2.09 + 1.127 * i / branches + .145 * Math.cos(angle));
    if (!tip) {
      const elbow: [number, number, number] = [x * .72, y - .45 * high, z * .72];
      b.limb([(i / branches - .43) * .24 * wide, y - high, 0], elbow, .126 * wide, bark);
      b.limb(elbow, [x, y, z], .079 * wide, TIMBER);
      b.limb(elbow, [x - .22 * Math.sin(angle) * wide, y - .04 * high, z + .23 * Math.cos(angle) * wide],
        .054 * wide, BARK);
    }
    const size = (.95 + .085 * Math.cos(i * 2.31)) * wide;
    // Tiered sprays with warm rims and a cooler underside. Leave the smallest
    // sapling open enough to see individual leaves, twigs and its guide stake.
    if (young) {
      b.limb([x, y - .025, z], [x, y + .081, z], .014, TIMBER);
    } else {
      b.add('rock', leaves[0], x, y, z, 1.21 * size, high * .51, size, angle, -.16, .114);
      for (let j = 0; j < 5; j++) {
        const yaw = angle + j * 2.4;
        b.add('rock', leaves[(j + i) % 2 + 1], x + Math.cos(yaw) * size * .26, y + high * .121,
          z + Math.sin(yaw) * size * .24, .775 * size, .453 * high, .644 * size, yaw, .17 * Math.cos(yaw));
      }
    }
    const sprays = young ? 10 : 25;
    for (let j = 0; j < sprays; j++) {
      const yaw = angle + j * 2.4, t = j / sprays;
      const lift = (.258 - .346 * t + .039 * Math.cos(i + j)) * high;
      const reach = size * Math.sqrt(t) * (young ? .40 : .543);
      const length = size * ((young ? .59 : .452) + .091 * Math.cos(yaw * 2));
      const color = leaves[t < .26 ? 3 : t < .58 ? 2 : (i + j) % 3];
      b.add(LEAF, color, x + reach * Math.cos(yaw), y + lift, z + reach * Math.sin(yaw),
        length, length, length * .853, -yaw, .49 * Math.cos(i * 7.8 + j * 1.4), .31 - t * .95);
    }
  }
  if (young) {
    // A guide stake and two ties remain until the sapling can stand alone.
    b.add('box', PINE, -.116, .344, 0, .037, .688, .036);
    for (const y of [.287, .568]) b.add('box', JADE, -.062, y, 0, .196, .033, .088);
    b.add('box', GOLD, -.116, .68, 0, .041, .037, .042);
  }
}

function flowers(b: PaintedBatch) {
  b.add('canopy', 0x506235, 0, .034, 0, 1.08, .068, .883);
  for (let i = 0; i < 34; i++) {
    const a = i * 2.39996, radius = Math.sqrt((i + .5) / 34);
    const x = .526 * radius * Math.cos(a), z = .429 * radius * Math.sin(a);
    const h = .33 + .235 * (1 - radius) + .132 * Math.cos(i * 1.34);
    b.add('rock', i % 2 ? 0x536f35 : 0x688039, x, .035, z, .297, .082, .218, a);
    const dx = .038 * Math.sin(a), dz = -.038 * Math.cos(a);
    b.limb([x, .031, z], [x + dx, h, z + dz], .018, 0x54753d, 'box');
    for (let j = 0; j < 5; j++) {
      const yaw = a + 2.4 * j;
      b.add('bud', [0x487d4b, 0x86ac46, 0x63934b, 0xb6be4a][(i + j) % 4],
        x + .047 * Math.cos(yaw), .113 + .027 * j, z + .047 * Math.sin(yaw),
        .24, .036, .093, -yaw, .16, .962 + .235 * Math.cos(yaw));
    }
    if (i % 5 === 0) {
      // Violet flower spikes among the open, round heads.
      for (let j = 0; j < 8; j++) {
        const yaw = j * 2.4;
        b.add('bud', [0x8260ac, 0xae8be4, 0xc6acff][Math.floor(j / 3)],
          x + dx + .026 * Math.cos(yaw), h - .12 + .032 * j, z + dz + .026 * Math.sin(yaw),
          .067, .13, .06, -yaw, 0, -.36);
      }
      continue;
    }
    const size = .076 + .015 * Math.sin(i * 7.3);
    const tint = [0xfff2c7, 0xff9540, 0xf56350, 0xffdc4c][i % 4];
    for (let j = 0; j < 7; j++) {
      const yaw = a + j * TAU / 7;
      b.add('rock', tint, x + dx + .60 * size * Math.cos(yaw), h + size * .25 * Math.sin(yaw),
        z + dz + .60 * size * Math.sin(yaw), size * 1.24, size * .38, size * .68, -yaw, .13, .21 + .25 * Math.sin(yaw));
    }
    b.add('rock', i % 2 ? 0xb65a2a : GOLD, x + dx, h + .008, z + dz, size, .055, size);
  }
}

function cistern(b: PaintedBatch, water: PaintedBatch, stage: number) {
  // Individual staves leave an open top for the different water levels.
  const z = -.073;
  b.add('round', DARK, 0, .249, z, .837, .087, .837);
  for (const side of SIDES) {
    b.add('box', BARK, side * .237, .106, z, .146, .212, .757);
    b.add('box', TEAL, side * .237, .096, z + .356, .159, .189, .074);
    b.add('hex', GOLD, side * .237, .11, z + .395, .061, .022, .061, 0, Math.PI / 2);
  }
  for (let i = 0; i < 14; i++) {
    const yaw = i * TAU / 14, dx = Math.sin(yaw), dz = Math.cos(yaw);
    b.add('box', BOARDS[(i * 3) % BOARDS.length], dx * .412, .752, z + dz * .412, .19, 1.05, .063, yaw);
    for (const y of [.279, .979, 1.261]) {
      b.add('box', y === 1.261 ? JADE : TEAL, dx * .443, y, z + dz * .443, .208, .088, .036, yaw);
      b.add('box', y === .979 ? BRASS : DARK, dx * .445, y + .039, z + dz * .445, .208, .021, .043, yaw);
    }
    b.add('hex', GOLD, dx * .464, .972, z + dz * .464, .039, .014, .039, yaw, Math.PI / 2);
  }
  // Visible sight glass on the outside, with a brass scale and enamel drop.
  const gauge = TAU / 14;
  const sx = Math.sin(gauge), sz = Math.cos(gauge);
  b.add('box', DARK, .459 * sx, .7, z + .459 * sz, .11, .635, .052, gauge);
  b.add('box', CREAM, .488 * sx, .7, z + .488 * sz, .068, .569, .012, gauge);
  for (let i = 0; i < 5; i++) {
    b.add('box', BRASS, .497 * sx + .044 * sz, .452 + .123 * i, z + .497 * sz - .044 * sx, .042, .016, .014, gauge);
  }
  b.add('round', DARK, 0, .989, .398, .315, .036, .315, 0, Math.PI / 2);
  b.add('round', TEAL, 0, .989, .422, .269, .022, .269, 0, Math.PI / 2);
  b.add('rock', 0x86ece6, 0, .955, .44, .154, .142, .044);
  b.add('bud', 0x86ece6, 0, 1.012, .44, .127, .164, .036);
  b.add('rock', CREAM, -.03, .974, .459, .029, .051, .013, 0, 0, -.4);
  // Tap, valve handle, and the dark mouth of the nozzle.
  b.add('hex', DARK, 0, .523, .39, .158, .076, .158, 0, Math.PI / 2);
  b.add('round', BRASS, 0, .523, .454, .087, .16, .087, 0, Math.PI / 2);
  b.add('round', GOLD, 0, .475, .503, .09, .154, .09);
  b.add('round', DARK, 0, .396, .503, .071, .008, .071);
  b.add('round', DARK, 0, .601, .468, .038, .101, .038);
  b.add('box', 0xd9512f, 0, .654, .468, .206, .042, .057);
  b.add('hex', GOLD, 0, .68, .468, .059, .021, .059);
  if (stage > 0) {
    const level = stage === 1 ? .736 : 1.202;
    water.add('round', 0x398f9e, 0, level, z, .803, .016, .803);
    for (let i = 0; i < 5; i++) {
      water.add('rock', i % 2 ? 0x91d7cd : 0xc1f6ec, .151 * Math.sin(i * .96), level + .01, z + .104 * (i - 2),
        .081 + .054 * i, .011, .043, .25);
    }
    const fill = stage === 1 ? .277 : .566;
    water.add('box', 0x3bc3ca, .497 * sx, .416 + fill / 2, z + .497 * sz, .064, fill, .014, gauge);
  }
}

function lantern(b: PaintedBatch, glass: PaintedBatch, lit: boolean, wheat: boolean) {
  b.add('box', DARK, 0, .04, 0, .48, .08, .48);
  b.add('trunk', TEAL, 0, .152, 0, .396, .169, .396);
  b.add('box', TIMBER, 0, .882, 0, .144, 1.38, .144);
  for (const side of SIDES) {
    b.add('box', PINE, .039 * side, .866, .074, .014, 1.194, .006);
    b.add('box', OAK, .074 * side, .868, .021, .006, 1.175, .036);
    for (const end of SIDES) b.add('hex', BRASS, .183 * side, .093, .183 * end, .041, .028, .041);
  }
  for (const y of [.243, 1.342, 1.492]) {
    b.add('box', TEAL, 0, y, 0, .184, .102, .184);
    b.add('box', GOLD, 0, y + .047, 0, .188, .022, .188);
  }
  b.add('box', BRASS, 0, 1.156, .084, .244, .244, .022, 0, 0, Math.PI / 4);
  b.add('box', TEAL, 0, 1.156, .102, .214, .214, .022, 0, 0, Math.PI / 4);
  sprig(b, 0, 1.151, .116, .185);
  for (const y of [1.568, 2.004]) {
    b.add('hex', DARK, 0, y, 0, .426, .07, .426);
    b.add('hex', GOLD, 0, y - .031, 0, .439, .021, .439);
  }
  for (let i = 0; i < 6; i++) {
    const yaw = i * TAU / 6;
    b.add('box', DARK, .182 * Math.sin(yaw), 1.787, .182 * Math.cos(yaw), .026, .411, .027, yaw);
  }
  if (wheat) {
    // A copper shade with a wheat silhouette on each of its six panes.
    // The lamp's existing switch still owns every luminous surface.
    for (let i = 0; i < 6; i++) {
      const yaw = (i+.5)*TAU/6;
      const x = Math.sin(yaw), z = Math.cos(yaw);
      (lit ? glass : b).add('box', lit ? 0xffce64 : 0x547e76, .155*x,1.787,.155*z,.169,.39,.012,yaw);
      b.add('box', DARK,.166*x,1.77,.166*z,.018,.257,.009,yaw);
      b.add('bud', DARK,.166*x,1.905,.166*z,.056,.099,.011,yaw);
      for(const side of SIDES) for(const y of [1.735,1.816])
        b.add('bud', DARK,.166*x+.035*z*side,y,.166*z-.035*x*side,.04,.103,.013,yaw,0,-side*.71);
    }
  } else (lit ? glass : b).add('hex', lit ? 0xffeab0 : 0x627776, 0, 1.787, 0, .35, .389, .35);
  b.add('spire', wheat ? 0xc16432 : TEAL, 0, 2.116, 0, .497, .176, .497, Math.PI / 8);
  b.add('round', BRASS, 0, 2.21, 0, .106, .045, .106);
  b.add('bud', GOLD, 0, 2.287, 0, .094, .177, .094);
}

function path(b: PaintedBatch) {
  // Flush bedding runs to the exact two-metre edges. Split alternate rows
  // into half bricks, so consecutive tiles retain a continuous running bond.
  b.add('box', 0x685e57, 0, .022, 0, 2, .044, 2);
  for (let row = 0; row < 8; row++) {
    const offset = row % 2, z = -.875 + row * .25;
    for (let col = 0; col < 4 + offset; col++) {
      const x0 = Math.max(-1, -1 + col * .5 - offset * .25);
      const x1 = Math.min(1, -.5 + col * .5 - offset * .25);
      const face = [0x92816c, 0xa7957e, 0xac9880, 0xb8a68c, 0x9d8b74][(row * 3 + col * 2) % 5];
      b.add('box', face, (x0 + x1) * .5, .058, z, x1 - x0 - .012, .032, .237);
    }
    for (const side of SIDES) {
      b.add('box', DARK, side * .885, .075, z, .136, .004, .237);
      b.add('box', GOLD, side * .885, .078, z, .061, .004, .237);
    }
  }
  for (const side of SIDES) {
    b.add('box', DARK, side * .145, .075, .01, .404, .004, .126, side * .52);
    b.add('box', GOLD, side * .139, .078, .01, .352, .004, .065, side * .52);
  }
}

/** Feet at y=0, front +Z. Only a lit lens or reflective water needs a second
 * material. Every returned mesh has independent geometry and material so a
 * placement ghost can replace its tint without modifying an installed piece. */
export function buildHomesteadModel(kind: Structure, stage: number, wheat = false): THREE.Group {
  if (kind === 'warehouse') return buildWarehouse();
  const group = new THREE.Group(), body = new PaintedBatch(), accent = new PaintedBatch();
  group.name = 'homestead_' + kind;
  switch (kind) {
    case 'shelter': shelter(body, accent); break;
    case 'plot': plot(body, stage); break;
    case 'maple': maple(body, stage); break;
    case 'flowers': flowers(body); break;
    case 'cistern': cistern(body, accent, stage); break;
    case 'lantern': lantern(body, accent, stage > 0, wheat); break;
    case 'path': path(body); break;
  }
  const solid = new THREE.Mesh(body.bake(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .86 }));
  solid.castShadow = kind !== 'path';
  solid.receiveShadow = true;
  solid.name = kind + ' painted body';
  group.add(solid);
  const lit = kind === 'shelter' || (kind === 'lantern' && stage > 0);
  if (lit || (kind === 'cistern' && stage > 0)) {
    const mesh = new THREE.Mesh(accent.bake(), new THREE.MeshStandardMaterial({
      vertexColors: true, roughness: lit ? .48 : .22,
      emissive: lit ? (wheat ? 0xff7c27 : 0xffab41) : 0x136f77, emissiveIntensity: lit ? 1.65 : .21,
    }));
    mesh.name = kind + (lit ? ' lamp' : ' water');
    group.add(mesh);
  }
  return group;
}
