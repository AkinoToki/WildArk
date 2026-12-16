import * as THREE from 'three';

let field: THREE.DataTexture | undefined;

// One tile for all landscape materials. Sample in surface space so neither
// the brush marks nor the breaks in their edges follow the camera.
export function getBrushField(): THREE.DataTexture {
  if (field) return field;
  const size = 512;
  const data = new Uint8Array(size * size * 4);
  let seed = 427;
  const rand = () => (seed = Math.imul(seed, 16807) >>> 0) / 4294967296;
  const index = (x: number, y: number) => 4 * ((y & (size-1)) * size + (x & (size-1)));
  const byte = (v: number) => Math.min(255, Math.max(0, v));

  // Lay down a wash under the opaque strokes. The lattice wraps at each
  // octave. This also keeps wind-driven light continuous across tile seams.
  const wash = new Float32Array(size * size);
  for (let cells = 4; cells <= 32; cells *= 2) {
    const lattice = Float32Array.from({length: cells * cells}, () => rand() - .5);
    const scale = cells / size;
    const strength = 178 * (4 / cells) ** .88;
    for (let y = 0; y < size; y++) {
      const row = Math.floor(y * scale);
      const next = (row + 1) % cells;
      const ty = THREE.MathUtils.smoothstep(y * scale - row, 0, 1);
      for (let x = 0; x < size; x++) {
        const col = Math.floor(x * scale), right = (col + 1) % cells;
        const tx = THREE.MathUtils.smoothstep(x * scale - col, 0, 1);
        const a = THREE.MathUtils.lerp(lattice[row*cells+col], lattice[row*cells+right], tx);
        const b = THREE.MathUtils.lerp(lattice[next*cells+col], lattice[next*cells+right], tx);
        wash[y*size+x] += THREE.MathUtils.lerp(a, b, ty) * strength;
      }
    }
  }

  // G is the flat of a slant-cut brush. B carries parallel bristle tracks
  // and tooth. Leave gaps in the tips and reserve A for sparse scuffs.
  for (let i = 0; i < data.length; i += 4) {
    data[i+1] = 128;
    data[i+2] = rand()*255;
  }
  for (let n = 0; n < 3800; n++) {
    const x = rand()*size, y = rand()*size;
    const slope = (rand()-.5) * .65 + (n%5 ? .22 : -.64);
    const span = 6 + rand()**2 * 43, width = 2 + span * (.08 + rand()*.34);
    const paint = rand()*210 + 22, cut = (rand()-.5)*1.8;
    const scuff = n % 8 === 0;
    for (let j = 0; j < width; j++) {
      const head = Math.floor(j*cut + rand()**3 * span*.38);
      const tail = span + j*cut - rand()**4 * span*.55;
      const streak = rand()*150 + 50;
      for (let k = head; k < tail; k++) {
        const i = index(Math.floor(x+k), Math.floor(y+j+k*slope));
        data[i+1] = data[i+1]*.19 + paint*.81;
        data[i+2] = data[i+2]*.55 + streak*.45;
        data[i+3] = scuff && data[i+2] > 137 ? byte(streak*1.35) : 0;
      }
    }
  }
  const mean = wash.reduce((sum, v) => sum + v, 0) / wash.length;
  for (let i = 0; i < wash.length; i++) {
    data[i*4] = byte(128 + wash[i] - mean + .23*(data[i*4+1]-128) + .13*(data[i*4+2]-128));
  }
  field = new THREE.DataTexture(data, size, size);
  field.wrapS = field.wrapT = THREE.RepeatWrapping;
  field.generateMipmaps = true;
  field.magFilter = THREE.LinearFilter;
  field.minFilter = THREE.LinearMipmapLinearFilter;
  field.needsUpdate = true;
  return field;
}
