// Offline authoring only. Run without arguments for WildArk's painted materials.
// To pack a local scan: node scripts/pack-pbr-orm.mjs concrete_weathered ./my-source
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const materials = ['concrete_weathered','stone_steps','originium_cliff','rusted_steel'];
const size = 512;
const byte = x => Math.round(Math.max(0, Math.min(255, x)));
const ease = x => x*x*(3-2*x);
const ramp = (a,b,x) => ease(Math.min(1, Math.max(0,(x-a)/(b-a))));
const mix = (a,b,t) => a+(b-a)*t;

// Sample a periodic pigment field. The basis may shear or rotate by integer
// turns, keeping every layer continuous across both seams.
function noise(u,v,n,m,salt) {
  const x = u*n, y = v*m;
  const i = Math.floor(x), j = Math.floor(y);
  function pigment(a,b) {
    let t = Math.imul((a%n+n)%n,1597334677) ^ Math.imul((b%m+m)%m,3812015801) ^ salt;
    t = Math.imul(t^(t>>>16),0x7feb352d);
    t = Math.imul(t^(t>>>15),0x846ca68b);
    return ((t^(t>>>16))>>>0)/4294967296;
  }
  const s = ease(x-i);
  return mix(mix(pigment(i,j),pigment(i+1,j),s),mix(pigment(i,j+1),pigment(i+1,j+1),s),ease(y-j));
}

// RGB in sRGB bytes; height in texels at 512 px; AO, dry roughness and metal
// coverage are linear. Break up the edges of broad strokes with the bristles.
export function sampleMaterial(name,u,v) {
  const wash = noise(u,v,5,6,523) - .5;
  const grain = noise(u,v,108,101,385) - .5;
  const cut = noise(u,v,24,30,521) - .5;
  const edge = .08*grain+.18*cut;
  const stroke = noise(u,v+.057*wash+.009*cut,10,40,819) - .5;
  const dragged = ramp(-.12,.10,stroke + edge) - .5;
  const value = 35*wash + 22*cut + 14*grain + 13*dragged;
  const dent = ramp(.30,.47,grain+.21*cut);
  if (name === 'concrete_weathered') {
    const runoff = noise(u+.016*cut,v,43,7,84);
    const damp = ramp(.46,.73,runoff-.6*wash+.24*cut);
    const chalk = ramp(.25,.38,stroke+edge);
    const t = 194+value-18*damp+15*chalk;
    return [t,t-1+2*damp,t-9+7*damp, .42*cut+.35*grain+.17*dragged-.68*dent-.32*damp,
      .985-.24*dent-.06*damp, .68+.09*dragged+.07*damp-.08*chalk+.07*grain,0];
  }
  if (name === 'stone_steps') {
    const vein = noise(u-v,v,6,19,493);
    const chip = ramp(.66,.80,vein+edge-.14*wash);
    const worn = ramp(.32,.62,noise(u,v,7,7,637)+edge);
    const t = 180+value-29*chip+12*worn;
    return [t,t-2,t-13+7*chip,.33*wash+.21*dragged+.39*cut-.90*chip+(.56-.39*worn)*grain,
      .97-.21*chip-.14*dent, .72-.23*worn+.08*chip+.08*cut,0];
  }
  if (name === 'originium_cliff') {
    // Skew the seams by one row in four, with small offsets at fault lines.
    const seam = v+.086*wash+.014*cut;
    const bed = noise(u,seam,9,19,257)-.5;
    const layer = noise(u,seam,7,54,712)-.5;
    const bands = Math.cos(2*Math.PI*(3*u+12*seam)+bed*3);
    const face = ramp(-.03,.06,bed+.25*bands+.15*layer);
    const lip = ramp(.60,.93,bands+edge);
    const t = 132+value+39*face+17*lip+24*layer;
    return [t,t+10-4*lip,t+19-12*lip,1.35*bed+.52*face+.35*lip+.56*layer+.25*grain,
      .84+.14*face+.05*bed-.08*dent, .84-.11*face-.04*lip+.05*grain,0];
  }
  if (name === 'rusted_steel') {
    const streak = noise(u+.009*cut,v,60,7,113)-.5;
    const patch = noise(u,v,8,8,172)+edge+.36*wash+.17*streak;
    const oxide = ramp(.68,.83,patch);
    const rim = ramp(.59,.69,patch)*(1-oxide);
    const t = 153+value*.59+27*streak-22*rim;
    return [mix(t,152+value,oxide),mix(t+8,81+value,oxide),mix(t+13,48+value,oxide),
      .13*streak+.20*grain-.48*rim+oxide*(.64*grain+.4*cut),
      .98-.25*rim-.11*oxide,.39+.09*streak+.13*oxide+.06*rim+.04*grain,.82-.75*oxide-.24*rim];
  }
  throw new Error('Unknown material '+name);
}

// Central differences across the wrap, with image rows counting down and +V up.
export function normalMap(height,n) {
  const result = Buffer.alloc(3*n*n);
  for (let y=0;y<n;y++) for (let x=0;x<n;x++) {
    const dx = (height[n*y+(x+n-1)%n]-height[n*y+(x+1)%n])*.5*n/size;
    const dy = (height[n*((y+1)%n)+x]-height[n*((y+n-1)%n)+x])*.5*n/size;
    const scale = 127.5/Math.hypot(dx,dy,1);
    const i = 3*(y*n+x);
    result[i] = byte(127.5+scale*dx);
    result[i+1] = byte(127.5+scale*dy);
    result[i+2] = byte(127.5+scale);
  }
  return result;
}

function bake(name) {
  const height = new Float32Array(size*size);
  const albedo = Buffer.alloc(3*height.length);
  const orm = Buffer.alloc(albedo.length);
  for (let i=0;i<height.length;i++) {
    const p = sampleMaterial(name, (i%size+.5)/size,(Math.floor(i/size)+.5)/size);
    height[i] = p[3];
    for (let c=0;c<3;c++) {
      albedo[i*3+c] = byte(p[c]);
      orm[i*3+c] = byte(255*p[c+4]);
    }
  }
  return {albedo,normal:normalMap(height,size),orm};
}

const shape = size+'x'+size;
function local(dir) {
  function read(map) {
    const data = execFileSync('magick',[join(resolve(dir),map+'.png'),'-alpha','off',
      '-set','colorspace','sRGB','-resize',shape+'!','-depth','8','rgb:-']);
    if (data.length !== size*size*3) throw new Error('Unexpected image size for '+map);
    return data;
  }
  const orm = Buffer.alloc(size*size*3);
  for (const [index,key] of ['ao','roughness','metalness'].entries()) {
    const data = read(key);
    for (let i=0;i<orm.length;i+=3) orm[i+index] = data[i];
  }
  return {albedo:read('albedo'),normal:read('normal'),orm};
}

function pack(name,dir) {
  if (!materials.includes(name)) throw new Error('Unknown material '+name);
  const maps = dir ? local(dir) : bake(name);
  const dest = new URL('../src/assets/textures/pbr/'+name+'/',import.meta.url);
  mkdirSync(dest,{recursive:true});
  for (const [map,input] of Object.entries(maps)) {
    const bytes = execFileSync('magick',['-size',shape,'-depth','8','rgb:-','-strip',
      '-define','webp:method=5','-define','webp:use-sharp-yuv=true','-quality',map==='albedo'?'81':'88','webp:-'],{input});
    writeFileSync(new URL(map+'.webp',dest),bytes);
    console.log(name,map,bytes.length);
  }
}

if (process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const [, ,name,dir] = process.argv;
  if (name) pack(name,dir); else for (const key of materials) pack(key);
}
