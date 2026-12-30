import * as THREE from 'three';
import { planet } from './Planet';
import { cloudLight, cloudUniforms } from './CloudLight';
import skyRadiance from './SkyRadiance.glsl?raw';
import cloudscape from './Cloudscape.glsl?raw';
import { getBrushField } from './BrushField';
import type { WeatherState } from '../core/Weather';

// Tileable value noise, baked once. The sky and two belts of mountain mist
// can drift at different rates without evaluating noise octaves per pixel.
function cloudNoise(): THREE.DataTexture {
  const side = 256;
  const density = new Float32Array(side * side);
  let seed = 472;
  for (let cells = 4; cells <= 128; cells *= 2) {
    const lattice = new Float32Array(cells * cells);
    for (let i = 0; i < lattice.length; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      lattice[i] = seed / 4294967296 - 0.5;
    }
    const sample = (x: number, y: number) => lattice[(y % cells) * cells + x % cells];
    const fade = (n: number) => THREE.MathUtils.smoothstep(n % 1, 0, 1);
    const weight = 0.84 * Math.pow(4 / cells, 0.8);
    for (let i = 0; i < density.length; i++) {
      const u = i % side * cells / side;
      const v = Math.floor(i / side) * cells / side;
      const x = Math.floor(u), y = Math.floor(v);
      const a = THREE.MathUtils.lerp(sample(x, y), sample(x + 1, y), fade(u));
      const b = THREE.MathUtils.lerp(sample(x, y + 1), sample(x + 1, y + 1), fade(u));
      density[i] += THREE.MathUtils.lerp(a, b, fade(v)) * weight;
    }
  }
  const data = Uint8Array.from(density, n => THREE.MathUtils.clamp(127 + n * 255, 0, 255));
  const tex = new THREE.DataTexture(data, side, side, THREE.RedFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

// Long, level sky strokes behind the closer, moving volume. Each cloud is
// stamped as a low, flat anvil under a few overlapping rounded lobes. RG
// holds the coverage and vertical wash, B is signed sunward slope and A
// holds the thin bright rim. Reuse one tile for every sky and PMREM camera.
let cumulus: THREE.DataTexture | undefined;
export function paintedBanks() {
  if(cumulus)return cumulus;
  const w=1024,h=144;
  const rgba=new Uint8Array(w*h*4);
  let seed=275;
  const random=()=>(seed=seed*16807%2147483647)/2147483647;
  const clamp=THREE.MathUtils.clamp;
  function daub(cx:number,cy:number,rx:number,ry:number,foot:number,shade:number){
    for(let y=Math.max(0,Math.floor(cy-ry));y<=Math.min(h-1,cy+ry);y++) {
      const v=(y-cy)/ry;
      const bottom=clamp((y-foot)*.16,0,1);
      for(let x=Math.floor(cx-rx);x<=cx+rx;x++){
        const u=(x-cx+.084*v*rx)/rx;
        const shell=1-u*u-v*v;
        if(shell<=0)continue;
        const k=4*(((x+w)%w)+w*y);
        const cover=255*Math.min(bottom,shell*5.1);
        const level=clamp(shade+v*.19+.13*shell+.17*bottom,0,1);
        // The front lobes cast a broad blue-grey wash over the back ones.
        if(cover>rgba[k] || cover>=253) {
          rgba[k]=cover;
          rgba[k+1]=255*level;
          rgba[k+2]=128+114*u;
          rgba[k+3]=255*Math.max(0,v)*Math.max(0,1-2.8*shell);
        }
      }
    }
  }
  for(let i=0;i<13;i++){
    const x=(i+.39*random())*w/13,foot=24+random()*19;
    const span=27+random()*25, rise=(i%3===1? .48:1)*(37+random()*39);
    const top=x+span*(random()-.5)*.7;
    daub(x,foot+7,span*1.23,12,foot,.14);
    // A high, sunlit head. Successively shorter strokes cut into its base.
    daub(top,foot+rise*.58,span*.46,rise*.49,foot,.45);
    for(let j=0;j<12;j++) {
      const u=2*random()-1;
      const size=.12+random()*.24;
      const lift=(1-Math.abs(u))*(.29+.43*random());
      daub(x+u*span,foot+7+rise*lift,span*size,5+size*rise,
        foot,.21+.18*lift+random()*.13);
    }
    for(let j=0;j<4;j++)daub(x+(random()-.5)*span*2,foot+4+random()*10,
      span*(.51+random()*.42),3+random()*6,foot,.12+random()*.22);
  }
  const texture=cumulus=new THREE.DataTexture(rgba,w,h);
  texture.wrapS=THREE.RepeatWrapping;
  texture.generateMipmaps=true;
  texture.minFilter=THREE.LinearMipmapLinearFilter;
  texture.magFilter=THREE.LinearFilter;
  texture.needsUpdate=true;
  return texture;
}

// Clamp the angular atlas near the zenith and drift on a cylinder. Explicit
// LOD avoids a derivative discontinuity where atan crosses its seam.
export const paintedDeck=`
  uniform sampler2D uBanks;
  vec4 bankPaint(vec3 ray,float clock,vec2 mark) {
    vec2 uv=vec2(atan(ray.x,-ray.z)*.159154943+.5+.00064*clock,ray.y*1.86);
    return textureLod(uBanks,uv+mark*vec2(.009,.026),.0);
  }
`;

// Start and end of the transition to the sky, in world metres. The
// weather cycle already eases between fronts. Wet ground alone does
// not shorten the view after a shower.
export function visibilityRange({rain,mist}: Pick<WeatherState,'rain'|'mist'>, out:THREE.Vector2) {
  const density=Math.min(1,mist+.52*rain);
  return out.set(106-26*density,171-35*density);
}

export function skyUniforms(optics = new THREE.Vector4(0,0,1,0)) {
  return {
    ...cloudUniforms,
    uVisibility: { value: visibilityRange({rain:0,mist:0},new THREE.Vector2()) },
    uFine: { value: true },
    uPlanet: planet,
    uSkyOptics: { value: optics },
    uNoise: { value: cloudNoise() },
    uBanks: { value: paintedBanks() },
    uPigment: { value: getBrushField() },
    uTime: { value: 0 },
    uWeather: { value: new THREE.Vector4(0,0,0,0) },
    uDusk: { value: 0 },
    uNight: { value: 0 },
    uZenith: { value: new THREE.Color() },
    uHorizon: { value: new THREE.Color() },
    uGround: { value: new THREE.Color() },
    uSunDir: { value: new THREE.Vector3() },
    uSunColor: { value: new THREE.Color() },
    uCloud: { value: new THREE.Color() },
  };
}

export type SkyUniforms=ReturnType<typeof skyUniforms>;

const skyInputs = `
  uniform sampler2D uNoise, uPigment;
  uniform float uTime, uDusk, uNight;
  uniform vec3 uHorizon, uZenith, uGround, uSunDir, uSunColor, uCloud;
`;

export const weatherUniforms = skyInputs + cloudLight + 'uniform vec4 uWeather;\n';

// The dome and the outermost geometry must converge on the *same ray*,
// including its moving clouds and light sources. Mix before tone mapping
// so the direct, HDR and reflection cameras all see the same horizon.
export const skyField = weatherUniforms + skyRadiance + paintedDeck + cloudscape + `
  uniform vec2 uVisibility;
  vec3 intoSky(vec3 color, vec3 point) {
    vec3 ray=point-cameraPosition;
    // The upper storeys look through less of the ground layer than
    // the street. Preserve the landmark as haze gathers at its base.
    float reach=length(ray*vec3(1.,.72,1.));
    if (reach<=uVisibility.x) return color;
    float haze=smoothstep(uVisibility.x,uVisibility.y,reach);
    // Resolve distant clouds only where the wall is almost lost in air.
    return mix(color,skyForRay(normalize(ray),smoothstep(.67,1.,haze)),haze);
  }
`;
