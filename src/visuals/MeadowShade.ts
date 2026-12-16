import type { DataTexture, Material, IUniform } from 'three';
import { getBrushField } from './BrushField';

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

export const meadowShade = `
  uniform sampler2D uPigment;
  vec4 meadowPigment(vec2 p, float time) {
    vec2 uv = p / 32.;
    vec2 diagonal = mat2(.83, -.55, .55, .83) * uv;
    vec4 strokes = texture2D(uPigment, diagonal);
    vec2 drift = vec2(-.0013, .0008) * time;
    float lobe = texture2D(uPigment, uv * .60 + drift + vec2(.29, .64)).r;
    float offset = texture2D(uPigment, diagonal * .37 + drift * .4 + vec2(.57, .17)).r;
    float sun = .70 * lobe + .30 * offset + .16 * (strokes.g - .5);
    return vec4(smoothstep(.41, .55, sun), strokes.gba);
  }
  vec3 meadowTurf(vec4 pigment) {
    vec3 shade = mix(vec3(.023, .052, .051), vec3(.046, .084, .062), pigment.y);
    vec3 light = mix(vec3(.325, .45, .081), vec3(.55, .70, .18), pigment.y);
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
    shader.vertexShader = 'varying vec2 meadowXZ;\n' + shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      meadowXZ = (modelMatrix * vec4(position, 1.)).xz;
    `);
    shader.fragmentShader = meadowShade + (field ? meadowReactions : '') +
      'varying vec2 meadowXZ; uniform float uWindTime;\n' +
      (field ? shader.fragmentShader.replace('#include <color_fragment>', `
        #include <color_fragment>
        vec4 pigment = meadowPigment(meadowXZ, uWindTime);
        diffuseColor.rgb *= meadowTurf(pigment) * (.86 + .31 * pigment.z);
        diffuseColor.rgb += vec3(.048, .041, .009) * pigment.x * pigment.w;
      `).replace('#include <opaque_fragment>', soilReactions + '\n#include <opaque_fragment>') :
        shader.fragmentShader.replace('#include <opaque_fragment>', `
          vec4 pigment = meadowPigment(meadowXZ, uWindTime);
          outgoingLight *= mix(vec3(.27,.32,.45), vec3(.96,.94,.83), pigment.x);
          outgoingLight *= .87 + .25*pigment.g + .18*pigment.a;
          #include <opaque_fragment>
        `));
  };
}
