import { cloudLight, cloudUniforms } from './CloudLight';
import type { DataTexture, Material, IUniform } from 'three';
import { getBrushField } from './BrushField';
import { highlandWind } from './HighlandWind';
import { fieldHorizon, fieldWeather, rainAccess, rainRoof, waterFilm } from './WeatherGround';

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

// Extra exposure relative to the level field. The projected sun used by
// the cloud shadows is already scaled by 1 / sun.y. Limit it at sunset.
// Both the terrain and the card bases face up in world space.
export const meadowAspect = `
  float bankLight(vec3 n, vec4 deck) {
    float facing = dot(n.xz, deck.xy) + n.y - 1.;
    return clamp(facing, -.83, .64) * (1.-deck.z) * (1.-deck.w);
  }
`;

// A curved front and its softer wake travel down the valley. Evaluate on the
// ground grid too, so the moving light continues through gaps in the grass.
export const meadowWave = `
  uniform vec4 uFieldWeather;
  vec2 windFront(vec2 p) {
    float time = uFieldWeather.w;
    float across = dot(p, vec2(.6, .8));
    float lane = gustLane(p, time);
    float arc = .78 * sin(across * .32 + lane * .26) + .32 * sin(across * .63 - time * .54);
    float roll = sin(lane + arc);
    float wake = sin(2.27 * lane + arc - time * .74);
    float lead = smoothstep(.08, .91, roll);
    return vec2(mix(lead, smoothstep(.28,.93,roll), uFieldWeather.x), wake);
  }
`;

export const meadowShade = `
  uniform sampler2D uPigment;
  ${cloudLight}
  vec4 meadowPigment(vec3 world) {
    // Keep the pigment fixed to the soil as the sun moves across the slope.
    vec2 uv = world.xz / 32.;
    vec2 diagonal = mat2(.83, -.55, .55, .83) * uv;
    vec4 strokes = texture2D(uPigment, diagonal);
    float light = cloudVisibility(uPigment, world);
    // The high northern abutments shelter the grass directly beneath them.
    float arch = 1.-smoothstep(1.,8.,abs(world.x + 20.));
    // Break the lip of the bridge shadow with the local brush, so the
    // trailing sunlit grass and exposed earth share the same boundary.
    float lane = -world.z + 2.3*sin(world.x*.41) + 10.*arch + 3.*(strokes.r-.5);
    float shoulder = smoothstep(37.,45.,lane);
    light *= 1.-.92*shoulder;
    // Let the broad wash connect tufts. Only the last third of this
    // colour mix comes from individual slant-cut strokes.
    float seed = smoothstep(.37,.685,strokes.r+.097*(strokes.b-.5));
    float dry = smoothstep(.38,.64,.76*strokes.r+.24*strokes.g);
    light *= .87+.13*dry;
    return vec4(light, mix(strokes.g, seed,.805), strokes.ba);
  }
  vec3 meadowTurf(vec4 pigment) {
    vec3 shade = mix(vec3(.016,.044,.065),vec3(.052,.115,.129), pigment.y);
    vec3 light = mix(vec3(.048,.192,.085),vec3(.573,.621,.138), pigment.y);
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

export const soilReactions = `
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
    Object.assign(shader.uniforms, cloudUniforms);
    shader.uniforms.uWindTime = time;
    shader.uniforms.uRainRoof = rainRoof;
    shader.uniforms.uFieldWeather = fieldWeather;
    shader.uniforms.uFieldHorizon = fieldHorizon;
    if (field) {
      shader.uniforms.uMeadow = { value: field.reactions };
      shader.uniforms.uLean = { value: field.lean };
    }
    shader.uniforms.uPigment = { value: getBrushField() };
    const wave = field ? 'varying vec3 sweep;\n' : '';
    shader.vertexShader = (field ? highlandWind + meadowWave + meadowAspect + 'uniform vec4 waDeck;\n' + wave : '') +
      'varying vec3 meadowWorld;\n' + shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      meadowWorld = (modelMatrix * vec4(position, 1.)).xyz;
      ${field ? 'sweep = vec3(windFront(meadowWorld.xz), bankLight(normal,waDeck));' : ''}
    `);
    shader.fragmentShader = rainAccess + meadowShade + (field ? meadowReactions + wave : '') +
      'varying vec3 meadowWorld; uniform float uWindTime; uniform vec4 uFieldWeather; uniform vec3 uFieldHorizon;\n' +
      (field ? shader.fragmentShader.replace('#include <color_fragment>', `
        #include <color_fragment>
        vec2 meadowXZ = meadowWorld.xz;
        vec4 pigment = meadowPigment(meadowWorld);
        diffuseColor.rgb *= meadowTurf(pigment) * (.88 + .21 * pigment.z + .045 * sweep.y);
        diffuseColor.rgb += vec3(.080, .060, .012) * pigment.x * (sweep.x + .38 * pigment.w);
        // Lambert already responds to the bank normal. Bias only its hue.
        diffuseColor.rgb *= 1. + vec3(.32,.08,-.24) * sweep.z * pigment.x;
        diffuseColor.rgb *= 1. + uFieldWeather.x * (.11 * sweep.y - .31 * sweep.x);
        vec3 nightTurf = vec3(.063,.111,.135) * (.72 + .36*pigment.x + .16*pigment.y + .14*sweep.x);
        diffuseColor.rgb = mix(diffuseColor.rgb, nightTurf, waDeck.w);
      `).replace('#include <opaque_fragment>', waterFilm(true) + soilReactions + '\n#include <opaque_fragment>') :
        shader.fragmentShader.replace('#include <opaque_fragment>', `
          vec2 meadowXZ = meadowWorld.xz;
          vec4 pigment = meadowPigment(meadowWorld);
          outgoingLight *= mix(vec3(.33,.41,.54), vec3(.96,.94,.83), pigment.x);
          outgoingLight *= .87 + .25*pigment.g + .18*pigment.a;
          ${waterFilm(false)}
          #include <opaque_fragment>
        `));
  };
}
