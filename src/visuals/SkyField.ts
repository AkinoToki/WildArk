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
export const skyField = weatherUniforms + skyRadiance + cloudscape + `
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
