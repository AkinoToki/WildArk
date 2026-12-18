import * as THREE from 'three';

// Both the sandbox and the sky terrace use these immutable prototypes.
// Keep the mask lazy so a headless terrain build doesn't need a canvas.
let blades: THREE.CanvasTexture | undefined;
let grass: THREE.BufferGeometry | undefined;
let bloom: THREE.BufferGeometry | undefined;

export function bladeMask() {
  return blades ??= paintBlades();
}

export function tuft(flower: boolean) {
  if (flower) return bloom ??= buildTuft(true);
  return grass ??= buildTuft(false);
}

export const wildflowers = [0xfffbec, 0xfffcea, 0xf5f7ee, 0xffdb76, 0xe8b9ec, 0x82e6d9] as const;

// Crossed, tapered cards give a dense carpet without a mesh per blade.
// R varies the pigment, G follows each individual blade to its tip.
function paintBlades(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const c = canvas.getContext('2d')!;
  let seed = 155;
  const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  for (let i = 0; i < 48; i++) {
    const x = 12 + rand() * 232;
    const taper = Math.sin(x * Math.PI / 256);
    const y = 125 - (0.24 + rand() * 0.76) * (0.31 + 0.69 * taper) * 118;
    const offset = THREE.MathUtils.clamp((x - 128) * 0.15 + (rand() - 0.5) * 65, 2 - x, 254 - x);
    const width = (1.5 + rand() * 4.1) * (0.5 + taper * 0.5);
    const tone = Math.floor(rand() * 255);
    const ink = c.createLinearGradient(x, 128, x, y);
    ink.addColorStop(0, `rgb(${tone},0,0)`);
    ink.addColorStop(.56, `rgb(${tone},34,0)`);
    ink.addColorStop(1, `rgb(${tone},255,0)`);
    c.fillStyle = ink;
    c.beginPath();
    c.moveTo(x - width, 128);
    c.quadraticCurveTo(x - 0.3 * width + 0.06 * offset, (y + 128) / 2, x + offset, y);
    c.quadraticCurveTo(x + 0.6 * width + 0.2 * offset, (y + 128) / 2, x + width, 128);
    c.fill();
  }
  return new THREE.CanvasTexture(canvas);
}

// A five-petal bloom with a physical stalk shares the wind deformation. The
// per-vertex mask distinguishes the petals and golden pollen from the foliage.
function buildTuft(flower: boolean): THREE.BufferGeometry {
  const p: number[] = [], mask: number[] = [], index: number[] = [];
  const uv = [];
  if (!flower) {
    for (let i = 0; i < 2; i++) {
      const a = i * Math.PI * 0.5;
      const c = Math.cos(a), s = Math.sin(a);
      // A bend joint leaves the foot upright under a sweeping tip.
      const base = p.length / 3;
      for (const v of [0, .46, 1]) for (let u = 0; u < 2; u++) {
        const dx = (u - 0.5) * 1.55, dz = v * v * 0.21;
        p.push(c * dx - s * dz, v, s * dx + c * dz);
        uv.push(u, v);
        mask.push(-1);
      }
      for (const j of [base, base + 2]) index.push(j, j + 1, j + 2, j + 2, j + 1, j + 3);
    }
  } else {
    for (let i = 0; i < 2; i++) {
      const a = i * Math.PI * 0.5;
      const c = Math.cos(a), s = Math.sin(a);
      const start = p.length / 3;
      for (const y of [0, 0.46, 0.84]) {
        for (const side of [-1, 1]) {
          const width = side * 0.015 * (1 - y * 0.38);
          p.push(c * width, y, s * width);
          mask.push(0);
        }
      }
      for (const j of [start, start + 2]) index.push(j, j + 1, j + 2, j + 2, j + 1, j + 3);
    }
    const center = p.length / 3;
    p.push(0, 0.84, 0);
    mask.push(2);
    for (let j = 0; j < 15; j++) {
      const r = j % 3 === 0 ? .048 : .113, a = j * 2 * Math.PI / 15;
      p.push(Math.cos(a) * r, .84 + r * (.44 + Math.cos(a) * .63), Math.sin(a) * r);
      mask.push(1);
      index.push(center, center + j + 1, center + (j + 1) % 15 + 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  geo.setAttribute('petal', new THREE.Float32BufferAttribute(mask, 1));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(flower ? new Float32Array(mask.length * 2) : uv, 2));
  geo.setIndex(index);
  return geo;
}

export const bladeInk = `
if (maskUV.z < -0.5) {
  vec4 blade = texture2D(uMask, maskUV.xy);
  if (blade.a < .37) discard;
  // Tip ink follows each blade, rather than a line across the card.
  painted *= .92 + .12 * blade.r + vec3(.33,.22,.10) * blade.g;
}
`;
