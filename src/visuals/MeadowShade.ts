import type { DataTexture, Material, IUniform } from 'three';
import { getBrushField } from './BrushField';
import { highlandWind } from './HighlandWind';

// Broad variation in the height of the canopy and the turf beneath it.
export function meadowGrowth(x: number, z: number): number {
  const u = x * .071 + z * .048, v = z * .096 - x * .023;
  const ix = Math.floor(u), iz = Math.floor(v);
  const a = u - ix, b = v - iz;
  const s = a * a * (3 - 2 * a), t = b * b * (3 - 2 * b);
  const value = (i: number, j: number) => {
    const n = Math.sin(i * 127.1 + j * 311.7) * 43758.5453;
    return n - Math.floor(n);
  };
  const near = value(ix, iz) * (1 - s) + value(ix + 1, iz) * s;
  const far = value(ix, iz + 1) * (1 - s) + value(ix + 1, iz + 1) * s;
  return near * (1 - t) + far * t;
}

// A curved front and its softer wake travel down the valley. Evaluate on the
// ground grid too, so the moving light continues through gaps in the grass.
export const meadowWave = `
  vec2 windFront(vec2 p, float time) {
    float across = dot(p, vec2(.6, .8));
    float lane = gustLane(p, time);
    float arc = .78 * sin(across * .32 + lane * .26) + .32 * sin(across * .63 - time * .54);
    float roll = sin(lane + arc);
    float wake = sin(2.27 * lane + arc - time * .74);
    float lead = smoothstep(.08, .91, roll);
    return vec2(lead, wake);
  }
`;

export const meadowShade = `
  uniform sampler2D uPigment;
  // Lambert receives a radiance, foliage receives a chromaticity. Divide out
  // the intensity so they change to the moonlit wash at the same instant.
  float moonWash(vec3 key) {
    return smoothstep(.1, .58, (key.b - key.r) / max(.001, max(key.r, key.b)));
  }
  vec4 meadowPigment(vec2 p, float time) {
    vec2 uv = p / 32.;
    vec2 diagonal = mat2(.83, -.55, .55, .83) * uv;
    vec4 strokes = texture2D(uPigment, diagonal);
    vec2 drift = vec2(-.0013, .0008) * time;
    float lobe = texture2D(uPigment, uv * .60 + drift + vec2(.29, .64)).r;
    float offset = texture2D(uPigment, diagonal * .37 + drift * .4 + vec2(.57, .17)).r;
    float sun = .70 * lobe + .30 * offset + .12 * (strokes.g - .5);
    return vec4(smoothstep(.395, .56, sun), strokes.gba);
  }
  vec3 meadowTurf(vec4 pigment) {
    vec3 shade = mix(vec3(.026, .070, .060), vec3(.048, .109, .073), pigment.y);
    vec3 light = mix(vec3(.19, .37, .072), vec3(.404, .63, .123), pigment.y);
    return mix(shade, light, pigment.x);
  }
`;

// The simulation writes one texel per metre. Slightly break up the square grid
// along the reaction front, consistently on the turf and at the roots.
export const meadowReactions = `
  uniform sampler2D uMeadow;
  uniform sampler2D uLean;
  vec2 leanAt(vec2 p) {
    return (texture2D(uLean, p / 100. + .5).rg * 255. - 128.) / 127.;
  }
  vec4 meadowAt(vec2 p) {
    vec2 ripple = sin(p.yx * 5.3 + p * 2.1) * .115;
    return texture2D(uMeadow, (p + ripple) / vec2(textureSize(uMeadow, 0)) + .5);
  }
`;

const soilReactions = `
  vec4 field = meadowAt(meadowXZ);
  // A cooler stroke connects the shadowed roots where the canopy opens up.
  float pressure = length(leanAt(meadowXZ));
  float flattened = smoothstep(.2, .92, pressure) * (1. - smoothstep(.09, .7, max(field.g, field.b)));
  outgoingLight *= mix(vec3(1.), vec3(.51, .65, .77), flattened);
  if (any(greaterThan(field, vec4(0.)))) {
    float ash = smoothstep(.09,.76,field.g);
    float ice = smoothstep(.23,.72,field.b);
    float wet = smoothstep(0.,.3,field.b);
    float lightOnSoil = outgoingLight.g;
    // Coal flecks pulse against cold ash. Keep a dark bed beneath the flames.
    vec2 p = meadowXZ * 7.8 + sin(meadowXZ.yx * 3.1) * .75;
    vec2 f = smoothstep(vec2(0.),vec2(1.),fract(p));
    float cell = dot(floor(p), vec2(1.,823.));
    vec4 noise = fract(sin(cell + vec4(0.,1.,823.,824.)) * 43758.54);
    float grain = 3. * (mix(mix(noise.x,noise.y,f.x),mix(noise.z,noise.w,f.x),f.y) - .5);
    float spark = smoothstep(1.08,1.47,grain + .18*sin(uWindTime * 8. + dot(p,vec2(.57,.83))));
    vec3 coal = vec3(.16,.108,.095) * (.06 + lightOnSoil) * (1. + .23 * grain);
    outgoingLight = mix(outgoingLight, coal, max(ash, smoothstep(.06,.88,field.r)));
    outgoingLight *= mix(vec3(1.), vec3(.39,.68,.92), wet);
    outgoingLight = mix(outgoingLight, vec3(.81,1.45,1.96) * lightOnSoil + vec3(.036,.094,.14), ice);
    outgoingLight += vec3(1.,.074,.002) * field.r * (.29 - .19 * ash + .048 * grain + 1.85 * spark);
    outgoingLight += vec3(.04,.53,.22) * field.a;
  }
`;

export function shadeGround(mat: Material, time: IUniform<number>, field?: { reactions: DataTexture; lean: DataTexture }): void {
  mat.customProgramCacheKey = () => field ? 'meadow' : 'path';
  mat.onBeforeCompile = shader => {
    shader.uniforms.uWindTime = time;
    if (field) {
      shader.uniforms.uMeadow = { value: field.reactions };
      shader.uniforms.uLean = { value: field.lean };
    }
    shader.uniforms.uPigment = { value: getBrushField() };
    const wave = field ? 'varying vec2 sweep;\n' : '';
    shader.vertexShader = (field ? highlandWind + meadowWave + wave + 'uniform float uWindTime;\n' : '') +
      'varying vec2 meadowXZ;\n' + shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      meadowXZ = (modelMatrix * vec4(position, 1.)).xz;
      ${field ? 'sweep = windFront(meadowXZ, uWindTime);' : ''}
    `);
    shader.fragmentShader = meadowShade + (field ? meadowReactions + wave : '') +
      'varying vec2 meadowXZ; uniform float uWindTime;\n' +
      (field ? shader.fragmentShader.replace('#include <color_fragment>', `
        #include <color_fragment>
        vec4 pigment = meadowPigment(meadowXZ, uWindTime);
        diffuseColor.rgb *= meadowTurf(pigment) * (.88 + .21 * pigment.z + .045 * sweep.y);
        diffuseColor.rgb += vec3(.080, .060, .012) * pigment.x * (sweep.x + .38 * pigment.w);
        // The shadow-casting sun/moon is the first directional light.
        #if NUM_DIR_LIGHTS > 0
          vec3 nightTurf = vec3(.063,.111,.135) * (.72 + .36*pigment.x + .16*pigment.y + .14*sweep.x);
          diffuseColor.rgb = mix(diffuseColor.rgb, nightTurf, moonWash(directionalLights[0].color));
        #endif
      `).replace('#include <opaque_fragment>', soilReactions + '\n#include <opaque_fragment>') :
        shader.fragmentShader.replace('#include <opaque_fragment>', `
          vec4 pigment = meadowPigment(meadowXZ, uWindTime);
          outgoingLight *= mix(vec3(.27,.32,.45), vec3(.96,.94,.83), pigment.x);
          outgoingLight *= .87 + .25*pigment.g + .18*pigment.a;
          #include <opaque_fragment>
        `));
  };
}
