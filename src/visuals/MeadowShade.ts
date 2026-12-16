import type { DataTexture, Material, IUniform } from 'three';

// The same broad windswept seams run through the turf and its grass canopy.
export function meadowGrowth(x: number, z: number): number {
  const fold = Math.sin(x * 0.13 - z * 0.16 + 0.8 * Math.sin(x * 0.12 + z * 0.08));
  const bend = Math.sin(z * 0.24 + x * 0.19);
  return 0.5 + 0.34 * fold + 0.16 * bend;
}

// A common high-altitude cloud field across otherwise separate blade and ground draws.
export const meadowShade = `
  vec3 meadowLight(vec3 lit, vec2 p, float time) {
    p += vec2(-.54,.32) * time;
    float n = sin(dot(p, vec2(.15,.24)) + .96 * sin(p.x * .18 - p.y * .07));
    n += .45 * sin(dot(p, vec2(-.12,.16))) + .16 * sin(p.y * .52 + p.x * .43);
    vec3 shade = lit * vec3(.14,.36,.74) + vec3(0.,0.,.07) * lit.g;
    return mix(lit, shade, smoothstep(.13,.55,n));
  }
`;

// The simulation writes one texel per metre. Slightly break up the square grid
// along the reaction front, consistently on the turf and at the roots.
export const meadowReactions = `
  uniform sampler2D uMeadow;
  vec4 meadowAt(vec2 p) {
    vec2 ripple = sin(p.yx * 5.3 + p * 2.1) * .115;
    return texture2D(uMeadow, (p + ripple) / vec2(textureSize(uMeadow, 0)) + .5);
  }
`;

const soilReactions = `
  vec4 field = meadowAt(meadowXZ);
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

export function shadeGround(mat: Material, time: IUniform<number>, reactions?: DataTexture): void {
  mat.customProgramCacheKey = () => reactions ? 'meadow' : 'path';
  mat.onBeforeCompile = shader => {
    shader.uniforms.uWindTime = time;
    if (reactions) shader.uniforms.uMeadow = { value: reactions };
    shader.vertexShader = 'varying vec2 meadowXZ;\n' + shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      meadowXZ = (modelMatrix * vec4(position, 1.)).xz;
    `);
    shader.fragmentShader = meadowShade + (reactions ? meadowReactions : '') +
      'varying vec2 meadowXZ; uniform float uWindTime;\n' +
      shader.fragmentShader.replace('#include <opaque_fragment>', `
        outgoingLight = meadowLight(outgoingLight, meadowXZ, uWindTime);
        ${reactions ? soilReactions : ''}
        #include <opaque_fragment>
      `);
  };
}
