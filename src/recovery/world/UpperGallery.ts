import * as T from 'three';
import type { StudioDesign } from '../sim/studio';
import { upperFloor } from '../sim/studioStairs';
import { atriums, deckDoors, decks, normal } from '../sim/upperPlan';
import type { ExteriorSolid } from './StudioExterior';
import { PaintedBatch } from './PaintedBatch';

const steel = 0x253741,
  brass = 0xe8aa57,
  teak = 0xb57244;
const railHeight = 1.04,
  railDepth = 0.104;

// Deck back edge is flush with the continuous wall and has an open threshold.
// An interior opening is guarded on all four sides.
function guards(d: StudioDesign) {
  const rails: { x: number; z: number; side: boolean; length: number }[] = [];
  const add = (x: number, z: number, w: number, depth: number, open = -1) => {
    for (const sign of [-1, 1]) {
      if (open !== (sign > 0 ? 1 : 3)) rails.push({ x: x + (sign * w) / 2, z, side: true, length: depth });
      if (open !== (sign > 0 ? 0 : 2)) rails.push({ x, z: z + (sign * depth) / 2, side: false, length: w });
    }
  };
  for (const { box, side } of deckDoors(d)) add(box.x, box.z, box.w, box.d, (side + 2) % 4);
  for (const v of atriums(d)) add(v.x, v.z, v.w, v.d);
  return rails;
}

export function gallerySolids(d: StudioDesign): ExteriorSolid[] {
  const rails = guards(d).map(({ x, z, side, length }) => ({
    x,
    z,
    y: upperFloor + railHeight / 2,
    h: railHeight,
    w: side ? railDepth : length,
    d: side ? length : railDepth,
  }));
  for (const deck of decks(d)) rails.push({ ...deck, y: upperFloor - 0.07, h: 0.14 });
  return rails;
}

// Work in floor-local coordinates for both the cutaway and the weather shell.
export function addGallery(root: T.Group, d: StudioDesign, base: number, shell: boolean) {
  const rails = guards(d);
  if (!rails.length) return;
  const b = new PaintedBatch(),
    panes = new PaintedBatch();
  // Lay out in a local frame with +Z pointing out of the room, then
  // rotate boards, hardware and both ends of each brace together.
  for (const { side: heading, box, center, projection } of deckDoors(d)) {
    const n = normal(heading);
    const depth = heading % 2 ? box.w : box.d,
      w = heading % 2 ? box.d : box.w;
    const x = 0,
      z = depth / 2;
    const local = (u: number, y: number, v: number): [number, number, number] => [
      center.x + n.z * u + n.x * v,
      y,
      center.z - n.x * u + n.z * v,
    ];
    const stamp = (
      shape: 'box' | 'round',
      color: number,
      u: number,
      y: number,
      v: number,
      a: number,
      h: number,
      c: number,
    ) => b.add(shape, color, ...local(u, y, v), a, h, c, (heading * Math.PI) / 2);
    const front = z + depth / 2;
    stamp('box', steel, x, -0.095, z, w, 0.096, depth);
    stamp('box', teak, x, -0.086, front, w + 0.08, 0.087, 0.079);
    stamp('box', brass, x, -0.082, front + 0.042, w, 0.017, 0.008);
    const rows = Math.ceil(depth / 0.215);
    const boards = [0xc28859, 0xb17449, 0xd69a62, 0xc58450];
    for (let i = 0; i < rows; i++) {
      const pz = front - ((i + 0.5) * depth) / rows;
      stamp('box', boards[(i * 3 + d.seed) % 4], x, -0.024, pz, w, 0.048, depth / rows - 0.009);
      for (const side of [-1, 1])
        stamp('round', steel, x + side * (w / 2 - 0.09), -0.001, pz, 0.025, 0.005, 0.025);
    }
    for (const sign of [-1, 1]) {
      stamp('box', steel, x + (sign * w) / 2, -0.05, z, 0.08, 0.115, depth);
      if (shell && projection) {
        const px = x + sign * (w / 2 - 0.115);
        const wallZ = front - projection;
        stamp('box', steel, px, -0.185, wallZ + projection / 2, 0.135, 0.095, projection);
        b.limb(local(px, -0.44, wallZ), local(px, -0.185, front - 0.16), 0.088, steel, 'box');
        stamp('box', brass, px, -0.184, front, 0.148, 0.067, 0.032);
      }
    }
  }
  for (const { x, z, side, length } of rails) {
    const n = Math.ceil(length / 1.15),
      pitch = length / n;
    const beam = (
      batch: PaintedBatch,
      color: number,
      u: number,
      y: number,
      w: number,
      h: number,
      t: number,
    ) => batch.add('box', color, side ? x : x + u, y, side ? z + u : z, side ? t : w, h, side ? w : t);
    beam(b, steel, 0, 0.065, length + 0.045, 0.13, 0.087);
    beam(b, steel, 0, 0.965, length + 0.045, 0.052, 0.087);
    beam(b, teak, 0, 1.015, length + 0.06, 0.05, railDepth);
    for (let i = 0; i <= n; i++) {
      const u = -length / 2 + pitch * i;
      // Side rails own the corner posts.
      if (side || (i > 0 && i < n)) {
        beam(b, steel, u, 0.51, 0.065, 1.02, 0.075);
        beam(b, brass, u, 0.89, 0.079, 0.049, 0.087);
        beam(b, steel, u, 0.099, 0.097, 0.198, 0.097);
      }
      if (i === n) continue;
      const mid = u + pitch / 2;
      beam(panes, 0x7cc3c2, mid, 0.529, pitch - 0.086, 0.781, 0.019);
      beam(b, 0x91c2b8, mid, 0.918, pitch - 0.086, 0.019, 0.023);
      for (const end of [-1, 1]) beam(b, brass, mid + end * (pitch / 2 - 0.08), 0.191, 0.054, 0.037, 0.038);
    }
  }
  const frame = new T.Mesh(b.bake(), new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.64 }));
  frame.name = 'gallery';
  frame.castShadow = frame.receiveShadow = true;
  const geometry = panes.bake();
  // Store tint opacity on the vertices. Passing through the front door or
  // climbing the stairs animates material.opacity independently.
  const rgb = geometry.getAttribute('color');
  const rgba = new T.BufferAttribute(new Float32Array(4 * rgb.count), 4);
  for (let i = 0; i < rgb.count; i++) rgba.setXYZW(i, rgb.getX(i), rgb.getY(i), rgb.getZ(i), 0.27);
  geometry.setAttribute('color', rgba);
  const glass = new T.Mesh(
    geometry,
    new T.MeshStandardMaterial({
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      roughness: 0.27,
    }),
  );
  glass.material.userData.glass = true;
  glass.name = 'gallery glass';
  glass.position.y = frame.position.y = base;
  root.add(frame, glass);
}
