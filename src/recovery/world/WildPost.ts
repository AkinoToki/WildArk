import * as T from 'three';
import { PaintedBatch } from './PaintedBatch';
import { stations } from '../sim/homestead';

const enamel = [0x388881, 0xb75c32, 0x4579a1],
  frame = 0x253e42,
  brass = 0xe0a957,
  cream = 0xf5e0b5;
/** A seed stall, a shuttered canteen and a winch. Their field signs share the map colours. */
export function wildPost(i: number, repaired: boolean) {
  const group = new T.Group(),
    b = new PaintedBatch(),
    glow = new PaintedBatch(),
    paint = enamel[i];
  const side = i === 0 ? -1 : 1;
  b.add('box', 0x56615b, 0, 0.09, 0, 2.6, 0.18, 1.42);
  for (let j = -4; j <= 4; j++)
    b.add('box', j % 2 ? 0x9e764f : 0xb2885d, j * 0.28, 0.2, 0, 0.269, 0.05, 1.4);
  const tall = i === 2 ? 2.95 : 2.3;
  for (const x of [-1.05, 1.05]) {
    b.add('box', frame, x, tall * 0.5, -0.36, 0.11, tall, 0.13);
    b.add('box', brass, x, 0.44, -0.36, 0.16, 0.4, 0.16);
    b.limb([x, tall - 0.65, -0.36], [x, tall - 0.14, 0.32], 0.068, frame, 'box');
  }
  b.add('box', paint, 0, tall, -0.36, 2.48, 0.21, 0.2);
  b.add('box', frame, 0, 0.6, -0.075, 2.1, 0.69, 0.69);
  b.add('box', 0xcea268, 0, 0.96, -0.02, 2.32, 0.095, 0.93);
  b.add('box', paint, 0, 0.62, 0.28, 1.92, 0.46, 0.045);
  for (let j = 0; j < i + 1; j++)
    b.add('box', cream, -0.71 + j * 0.155, 0.64, 0.312, 0.074, 0.32, 0.02, 0, 0, -0.28);
  for (const x of [-0.44, 0.24, 0.72]) {
    b.add('box', 0x895738, x, 1.095, -0.06, 0.42, 0.22, 0.6);
    b.add('box', 0xd69f57, x, 1.14, -0.06, 0.45, 0.045, 0.62);
  }
  if (i === 2) {
    b.add('box', brass, 0.12, 2.96, 0, 0.17, 0.17, 1.73);
    b.add('round', frame, 0.12, 2.84, 0.69, 0.4, 0.14, 0.4, 0, 0, Math.PI / 2);
    b.limb([0.12, 2.86, 0.83], [0.12, 1.6, 0.83], 0.032, frame);
    b.add('hex', brass, 0.12, 1.64, 0.83, 0.36, 0.2, 0.36);
    for (let n = 0; n < 9; n++)
      b.add(
        'rock',
        n % 3 ? 0x5b635f : 0xaa5a37,
        Math.sin(n * 5) * 0.75,
        1.3,
        -0.05,
        0.32,
        0.42,
        0.37,
        n,
        n,
      );
  } else {
    // Alternating canvas seams stay legible at gliding height.
    for (let j = -4; j <= 4; j++) {
      const c = j % 3 === 1 ? cream : paint;
      b.add('box', c, j * 0.299, 2.27, 0.08, 0.3, 0.06, 1.53, 0, 0.145);
      b.add('box', c, j * 0.299, 2.08, 0.83, 0.295, 0.2, 0.054);
    }
    b.add('box', frame, 0, 1.55, -0.46, 2.04, 1.03, 0.08);
    for (let j = 0; j < 5; j++) {
      const x = (j - 2) * 0.38;
      (repaired ? glow : b).add('box', repaired ? 0xffda7e : 0x4c625d, x, 1.62, -0.4, 0.35, 0.73, 0.03);
    }
    if (!repaired) b.add('box', 0x9c7857, 0, 1.53, -0.32, 1.86, 0.18, 0.04, 0, 0, 0.32);
  }
  if (i === 0 || repaired)
    for (let j = 0; j < 18; j++) {
      const x = Math.sin(j * 13) * 1.02,
        z = 0.2 * Math.cos(j * 6.6);
      const y = 1.22 + 0.09 * Math.cos(j);
      b.add('canopy', j % 2 ? 0x759338 : 0x577337, x, y, z, 0.32, 0.24, 0.24, j);
      if (repaired) b.add('bud', j % 3 ? 0xffbd39 : 0xfff7cd, x, y + 0.11, z, 0.103, 0.11, 0.09);
    }
  if (repaired) {
    for (let j = 0; j < 7; j++) b.add('box', 0xbd8d5e, 0, 1 + j * 0.28, -0.56, 2.04, 0.09, 0.1);
    for (let j = 0; j < 14; j++)
      b.add(
        'canopy',
        j % 2 ? 0x63904e : 0x8aab46,
        side * (1 + 0.15 * Math.cos(j)),
        1 + j * 0.096,
        -0.1,
        0.38,
        0.28,
        0.47,
        j,
      );
  }
  b.add('box', frame, side * 1.04, tall + 0.45, -0.36, 0.07, 1.4, 0.07);
  b.add('box', cream, side * 0.66, tall + 0.77, -0.36, 0.72, 0.38, 0.055, 0, 0, -0.04);
  b.add('box', paint, side * 0.66, tall + 0.77, -0.33, 0.42, 0.13, 0.03);
  glow.add('box', repaired ? 0x72ffe0 : 0xffcf4e, 0, 0.83, 0.314, 1.88, 0.041, 0.034);
  const body = new T.Mesh(b.bake(), new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.83 }));
  body.castShadow = body.receiveShadow = true;
  group.add(body, new T.Mesh(glow.bake(), new T.MeshBasicMaterial({ vertexColors: true })));
  group.name = stations[i].name;
  return group;
}
