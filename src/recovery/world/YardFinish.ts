import * as THREE from 'three';
import { PaintedBatch } from './PaintedBatch';

const labels = [
  ['07', '地下矿道', 'MINE  /  −7.2 M'],
  ['F', '复合检修台', 'SERVICE'],
  ['F', '调度终端', 'FACTORY'],
  ['04', '深井入口', 'DEEP QUARRY'],
] as const;

let signage: THREE.MeshBasicMaterial | undefined;

// All signs sample a different row in the same atlas. The non-DOM
// physics simulation still builds the complete gantry and workbench.
function signMaterial() {
  if (signage || typeof document === 'undefined') return signage;
  const canvas = document.createElement('canvas');
  canvas.width = 768;
  canvas.height = 128 * labels.length;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  for (const [code, title, subtitle] of labels) {
    ctx.fillStyle = '#1c2a2b';
    ctx.fillRect(0, 0, 768, 128);
    ctx.fillStyle = '#f7bb54';
    ctx.fillRect(7, 8, 122, 112);
    ctx.fillRect(140, 8, 621, 5);
    ctx.fillStyle = '#1c2526';
    ctx.font = '900 80px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(code, 68, 92);
    ctx.fillStyle = '#ffecc7';
    ctx.font = 'bold 62px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(title, 151, 90);
    ctx.fillStyle = '#ffcf79';
    ctx.font = 'bold 30px monospace';
    ctx.textAlign = 'right';
    ctx.fillText(subtitle, 737, 88);
    ctx.translate(0, 128);
  }
  const atlas = new THREE.CanvasTexture(canvas);
  atlas.colorSpace = THREE.SRGBColorSpace;
  atlas.anisotropy = 4;
  signage = new THREE.MeshBasicMaterial({ map: atlas });
  return signage;
}

function addSign(group: THREE.Group, row: 0 | 1 | 2 | 3, x: number, y: number, z: number, width: number) {
  const material = signMaterial();
  if (!material) return;
  const geometry = new THREE.PlaneGeometry(width, width / 6);
  const uv = geometry.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) {
    uv.setY(i, (labels.length - 1 - row + .01 + .98 * uv.getY(i)) / labels.length);
  }
  const sign = new THREE.Mesh(geometry, material);
  sign.position.set(x, y, z);
  group.add(sign);
}

const charcoal = 0x303c3e, hazard = 0xffb742, steel = 0x596163;

function addHardware(group: THREE.Group, batch: PaintedBatch) {
  const mesh = new THREE.Mesh(batch.bake(), new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: .68, metalness: .32,
  }));
  mesh.receiveShadow = mesh.castShadow = true;
  group.add(mesh);
}

export function addPortalFinish(group: THREE.Group, quarry = false): void {
  const frame = new PaintedBatch();
  for (const side of [-1, 1]) {
    const x = 53 + side * 3;
    frame.add('box', charcoal, x, .42, -4.08, .47, .86, .56);
    frame.add('box', hazard, x, .78, -4.08, .5, .12, .59);
    frame.add('box', steel, x, 3.36, -4.08, .41, .62, .5);
    frame.limb([x, 2.35, -4.08], [x - side * .98, 3.35, -4.08], .13, steel, 'box');
    for (let i = 0; i < 7; i++) {
      frame.add('box', i % 2 ? charcoal : hazard, x, 1.02 + i * .19, -3.9, .24, .165, .05, 0, 0, -side * .38);
    }
    for (let i = 0; i < 9; i++) {
      frame.add('box', charcoal, x + side * .24, .49, -5 - i * 1.29, .64, 1.02, .14);
    }
    for (let i = 0; i < 6; i++) {
      frame.add('box', hazard, 53 + side * (1.7 + i * .17), 3.49, -3.884, .09, .265, .054, 0, 0, -.42);
    }
    // Approach chevrons point towards the offset steel deck.
    for (let i = 0; i < 4; i++) {
      frame.add('box', 0xe7e4bf, 53.5 + side * .37, .025, -.48 - i * .86, .82, .01, .12, -side * .54);
    }
  }
  frame.add('box', charcoal, 53, 3.62, -3.84, 3.22, .58, .08);
  addSign(group, quarry ? 3 : 0, 53, 3.62, -3.79, 3.16);
  addHardware(group, frame);
}

export function addBenchFinish(group: THREE.Group): void {
  const bench = new PaintedBatch();
  for (const x of [-.94, .94]) {
    for (const z of [-.605, .605]) bench.add('box', steel, x, .47, z, .17, .95, .15);
    bench.add('box', hazard, x, .84, .672, .17, .1, .033);
  }
  // Lower vent, drawers and handles, then the press readout and furnace trim.
  for (let i = 0; i < 10; i++) bench.add('box', 0x13252b, -.78 + i * .074, .45, .661, .04, .58, .027);
  for (const y of [.21, .47, .73]) {
    bench.add('box', steel, .4, y, .662, .91, .22, .046);
    bench.add('box', 0x839390, .4, y + .03, .69, .28, .05, .06);
  }
  for (const x of [.26, .84]) bench.add('box', steel, x, 1.45, .397, .06, .69, .06);
  bench.add('box', charcoal, .55, 1.53, .41, .55, .33, .04);
  bench.add('box', 0x9fd2cd, .55, 1.54, .44, .45, .19, .015);
  for (const y of [1.15, 1.76]) bench.add('box', steel, -.45, y, .61, .79, .085, .11);
  for (const x of [-.83, -.07]) bench.add('box', steel, x, 1.45, .61, .09, .65, .11);
  for (let i = 0; i < 4; i++) bench.add('box', charcoal, -.45, 1.83 + i * .058, .562, .63, .029, .039);
  addSign(group, 1, 0, .965, .72, 1.94);
  addHardware(group, bench);
}

export function addFactorySign(terminal: THREE.Group): void {
  addSign(terminal, 2, 0, .714, .25, .64);
}

/** Release geometry and materials owned by one installation, retaining the
 * shared atlas for neighboring installations and the next arena build. */
export function disposeYardParts(...roots: THREE.Object3D[]) {
  const materials = new Set<THREE.Material>();
  const geometry = new Set<THREE.BufferGeometry>();
  for (const root of roots) {
    root.traverse(part => {
      if (part instanceof THREE.InstancedMesh) part.dispose();
      if (!(part instanceof THREE.Mesh || part instanceof THREE.Line)) return;
      geometry.add(part.geometry);
      if (Array.isArray(part.material)) {
        for (const material of part.material) materials.add(material);
      } else materials.add(part.material);
    });
  }
  for (const buffer of geometry) buffer.dispose();
  for (const material of materials) if (material !== signage) material.dispose();
}
