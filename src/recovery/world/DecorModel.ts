import * as T from 'three';
import type { PaintedBatch } from './PaintedBatch';

// Paint the picture directly into the cutaway wall's indexed batch. The metal
// trim and its recessed canvas stay inside the existing window dimensions.
const disk = new T.CircleGeometry(.5, 32);
const compass = new T.RingGeometry(.48, .5, 40);
const ridge = new T.ShapeGeometry(new T.Shape().moveTo(-.5, -.5).lineTo(-.5, -.11)
  .lineTo(-.3, .05).lineTo(-.12, -.14).lineTo(.18, .18).lineTo(.5, .33).lineTo(.5, -.5).closePath());
const leaf = new T.ShapeGeometry(new T.Shape().moveTo(0, -.5)
  .quadraticCurveTo(-.97, .09, 0, .5).quadraticCurveTo(.82, .06, 0, -.5).closePath(), 4);
const brass = 0xf9c977, paper = 0xffeed5, ink = 0x233942;

export function galleryPrint(b: PaintedBatch, x: number, width: number, art: number) {
  const w = width - .1, h = 1.28, y = 1.66, side = Math.min(w, h);
  b.add('box', ink, x, y, .044, width + .092, h + .212, .074);
  b.add('box', brass, x, y, .086, width + .052, h + .172, .018);
  b.add('box', paper, x, y, .1, width + .024, h + .144, .014);
  if (art === 1) {
    // The sunset rail bridge, an industrial horizon in three depth planes.
    b.add('box', 0xd64839, x, y, .112, w, h, .008);
    for (const [i, color] of [0xf27240, 0xff9d55, 0xffc577].entries())
      b.add('box', color, x, y + .242 - i * .165, .12, w, .165, .004);
    b.add(disk, 0xffefac, x + .12 * w, y + .129, .128, side * .55, side * .55, 1);
    for (const [dx, dy, length] of [[-.28, .41, .31], [.23, .26, .42], [.09, .21, .19]])
      b.add('box', paper, x + dx * w, y + dy, .133, length * w, .023, .005);
    b.add(ridge, 0x9e4640, x, y - .21, .142, w, .86, 1);
    for (const [dx, tall, wide] of [[-.31, .56, .11], [-.226, .81, .114], [-.15, .71, .08], [.35, .47, .1]]) {
      b.add('box', 0x393844, x + dx * w, y - .43 + tall / 2, .152, w * wide, tall, .008);
      b.add('box', brass, x + (dx + .024) * w, y - .5 + tall, .16, w * .019, .11, .005);
    }
    b.add('box', ink, x, y - .137, .171, w, .059, .007);
    for (const s of [-1, 1]) b.add('box', ink, x + s * w * .27, y - .353, .177, w * .064, .384, .008);
    b.add(ridge, 0x274451, x, y - .427, .19, w, .426, 1);
  } else if (art === 2) {
    // A brass celestial chart. Circular bearings keep their aspect on narrow bays.
    b.add('box', 0x1d385c, x, y, .112, w, h, .008);
    for (const n of [.36, .66, .84]) b.add(compass, 0x58849a, x, y, .124, side * n, side * n, 1);
    for (let i = 0; i < 16; i++) {
      const a = i * Math.PI / 8;
      b.add('box', brass, x - .437 * side * Math.sin(a), y + .437 * side * Math.cos(a),
        .13, .014, i % 4 ? .028 : .078, .006, 0, 0, a);
    }
    const stars = [[-.38, .19], [-.24, -.06], [-.12, .04], [.019, -.21], [.19, .09], [.33, .23]];
    for (const [i, [u, v]] of stars.entries()) {
      const px = x + w * u, py = y + h * v, r = i === 4 ? .13 : .073;
      if (i) b.limb([x + stars[i-1][0] * w, y + stars[i-1][1] * h, .14],
        [px, py, .14], .02, brass, 'box');
      b.add(disk, paper, px, py, .162, r, r, 1);
    }
    b.add(disk, brass, x - w * .32, y - .37, .161, side * .21, side * .21, 1);
    b.add(disk, 0x1d385c, x - w * .286, y - .343, .163, side * .18, side * .18, 1);
  } else {
    b.add('box', 0xf4d79c, x, y, .112, w, h, .008);
    b.add(disk, 0xe78c50, x + .09 * w, y + .24, .121, side * .51, side * .51, 1);
    for (const [i, dx] of [-.24, .025, .24].entries()) {
      const px = x + dx * w, py = y + (i === 1 ? .49 : .295);
      b.limb([x, y - .42, .131], [px, py, .131], .019, ink, 'box');
      for (let j = 0; j < 6; j++) {
        const f = .26 + j * .125, sign = j % 2 ? 1 : -1;
        b.add(leaf, [0x31585a, 0x659569, 0x24484c][i], x + dx * w * f + sign * side * .087,
          y - .42 + (py - y + .42) * f + .079, .15 + .004 * (i * 6 + j), side * .132, side * .287, 1,
          0, 0, -.86 * sign);
      }
    }
    b.add('box', ink, x, y - .456, .22, side * .236, .226, .004);
    b.add('box', brass, x, y - .374, .226, side * .254, .034, .004);
  }
  for (const sign of [-1, 1])
    b.add('box', brass, x + sign * (width / 2 - .049), y + .693, .122, .078, .05, .015);
}

export function mullions(b: PaintedBatch, x: number, w: number, frame: number) {
  if (frame === 1) return;
  const color = frame === 2 ? ink : 0xfff4d6;
  const count = frame === 2 ? Math.max(2, Math.round(w / .49)) : 2;
  for (let i = 1; i < count; i++)
    b.add('box', color, x + w * (i / count - .5), 1.655, .155, .042, 1.397, .046);
  for (const dy of frame === 2 ? [-.232, .232] : [.317])
    b.add('box', color, x, 1.655 + dy, .155, w, .042, .046);
  if (frame === 2) for (const s of [-1, 1])
    b.add('box', brass, x + s * .45 * w, 1.065, .164, .08, .052, .019);
}

export function blinds(b: PaintedBatch, x: number, w: number, closed: boolean) {
  if (closed) {
    const n = Math.ceil(w / .148);
    b.add('box', 0x2b4964, x, 1.69, .185, w + .14, 1.5, .021);
    for (let i = 0; i < n; i++) {
      const dx = (w + .14) * ((i + .5) / n - .5);
      b.add('box', i % 2 ? 0x365972 : 0x4d7287, x + dx, 1.69, .209, (w + .14) / n, 1.5, .031,
        i % 2 ? .205 : -.205);
    }
    for (const [height, color] of [[1.0, brass], [1.073, 0x94b9bf], [2.347, brass]])
      b.add('box', color, x, height, .245, w + .14, .029, .008);
  } else {
    for (let i = 0; i < 7; i++)
      b.add('box', i ? 0xb2d1cd : ink, x, 2.376 - i * .101, .195, w + .109, .086, .051, 0, -.62);
    for (const s of [-1, 1]) b.add('box', ink, x + s * w * .383, 2.08, .239, .02, .72, .016);
    b.add('box', ink, x + w * .406, 1.73, .215, .014, .764, .014);
    b.add('hex', brass, x + w * .406, 1.351, .215, .057, .083, .057);
  }
}
