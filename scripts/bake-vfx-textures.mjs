// Offline authoring only. Run node scripts/bake-vfx-textures.mjs to rebuild.
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const clamp = x => Math.max(0, Math.min(1, x));
const fade = x => x*x*x*(x*(6*x-15)+10);
const mix = (a,b,t) => a+(b-a)*t;

// Wrap the lattice indices, not the displacement to each point. Both the
// value and the slope then agree when a scrolling texture crosses UV 1.
function hash(x,y,n,seed) {
  let h = Math.imul((x%n+n)%n,1597334677) ^ Math.imul((y%n+n)%n,3812015801) ^ seed;
  h = Math.imul(h^(h>>>16),0x7feb352d);
  h = Math.imul(h^(h>>>15),0x846ca68b);
  return (h^(h>>>16))>>>0;
}

const directions = Array.from({length:16}, (_,i) => [Math.cos(Math.PI*i/8), Math.sin(Math.PI*i/8)]);
function noise(u,v,n,seed) {
  const x = n*u, y = n*v, a = Math.floor(x), b = Math.floor(y);
  function slope(i,j) {
    const d = directions[hash(i,j,n,seed)&15];
    return d[0]*(x-i) + d[1]*(y-j);
  }
  const t = fade(x-a);
  return mix(mix(slope(a,b),slope(a+1,b),t),mix(slope(a,b+1),slope(a+1,b+1),t),fade(y-b));
}

export function fbm(u,v) {
  const x = u + .091*noise(u,v,3,801), y = v + .091*noise(u,v,3,327);
  let value = 0, weight = .605;
  for (let k=0;k<6;k++) {
    value += weight * noise(x,y,5<<k,61+k);
    weight *= .54;
  }
  return clamp(.5 + value);
}

export function voronoi(u,v) {
  const n = 9;
  const x = n*u + .26*noise(u,v,7,324), y = n*v + .26*noise(u,v,7,263);
  const a = Math.floor(x), b = Math.floor(y);
  let first = Infinity, second = Infinity;
  for (let j=b-2;j<=b+2;j++) for (let i=a-2;i<=a+2;i++) {
    const dx = i+.1+.8*hash(i,j,n,419)/4294967296 - x;
    const dy = j+.1+.8*hash(i,j,n,295)/4294967296 - y;
    const d = dx*dx + dy*dy;
    if (d < first) { second = first; first = d; }
    else if (d < second) second = d;
  }
  // Where two cells tie, a fine white fracture sits inside a dimmer halo.
  const delta = Math.sqrt(second) - Math.sqrt(first);
  return 1 - .84*fade(clamp(delta/.079)) - .16*fade(clamp(delta/.228));
}

export function soft(u,v) {
  return clamp(1 - (2*u-1)**2 - (2*v-1)**2)**3;
}

export function streak(u,v) {
  const along = clamp(1-(2*v-1)**2);
  const width = .32*along;
  return width ? along*along * clamp(1-((2*u-1)/width)**2)**3 : 0;
}

export const masks = [
  ['vfx_noise_fbm',512,fbm],
  ['vfx_noise_voronoi',512,voronoi],
  ['vfx_particle_soft',256,soft],
  ['vfx_spark_streak',256,streak],
];

function bake(name,size,sample) {
  // Replicate the linear mask into RGB so no grey profile or gamma
  // conversion is applied. Shader samplers use the red channel.
  const input = Buffer.alloc(3*size*size);
  for (let y=0;y<size;y++) for (let x=0;x<size;x++) {
    const i = 3*(y*size+x);
    const value = sample((x+.5)/size, (y+.5)/size);
    input[i] = input[i+1] = input[i+2] = Math.round(255*value);
  }
  const data = execFileSync('magick',['-size',size+'x'+size,'-depth','8','rgb:-','-strip',
    '-define','webp:method=6','-quality','94','webp:-'],{input});
  const dest = new URL('../src/assets/vfx/',import.meta.url);
  mkdirSync(dest,{recursive:true});
  writeFileSync(new URL(name+'.webp',dest),data);
  console.log(name,size,data.length);
}

if (process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  for (const mask of masks) bake(...mask);
}
