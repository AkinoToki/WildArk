import { Color, Vector4, type DataTexture } from 'three';
import type { WeatherState } from '../core/Weather';

// Share the particle height field. Interpolate visibility, not the roof
// heights: otherwise a tall pier casts a wetness shadow beyond its edge.
export const rainWidth = 100;
// Stack 100 m squares vertically so the original valley keeps its texel grid.
export const rainTiles = 3;
export const rainCoords = `
  vec2 roofUV(vec2 p) {
    vec2 q=.5+p/${rainWidth}.;
    float tile=clamp(floor(q.x),0.,${rainTiles-1}.);
    return vec2(q.x-tile,(clamp(q.y,.002,.998)+tile)/${rainTiles}.);
  }
`;
// A cutaway removes the roof from the depth buffer. Reproject particle centres
// onto floor and shoulder planes to keep foreground streaks off the exposed view.
export const cutawayRain = `
  uniform sampler2D uRoof;
  uniform float uFloor;
  ${rainCoords}
  float top(vec2 p) { return texture2D(uRoof,clamp(roofUV(p),0.,1.)).r; }
  bool overRoom(vec3 p) {
    if(uFloor<-100. || cameraPosition.y<=p.y+.01 || p.y<=uFloor) return false;
    vec2 ray=(p.xz-cameraPosition.xz)/(cameraPosition.y-p.y);
    vec2 atFloor=cameraPosition.xz+ray*(cameraPosition.y-uFloor);
    return top(atFloor)>uFloor+1.9 || (p.y>uFloor+1.6 && top(atFloor-ray*1.6)>uFloor+1.9);
  }
`;
export const rainRoof = { value: null as DataTexture | null };
export const rainAccess = `
  ${rainCoords}
  uniform sampler2D uRainRoof;
  float openSky(ivec2 xy, float y) {
    ivec2 limit = textureSize(uRainRoof,0) - 1;
    float roof = texelFetch(uRainRoof,clamp(xy,ivec2(0),limit),0).r;
    return 1.-smoothstep(.32,.82,roof-y);
  }
  float exposedWetness(float wet, vec3 p) {
    if (wet <= 0.) return 0.;
    vec2 uv = roofUV(p.xz);
    if (any(greaterThan(abs(uv-.5),vec2(.5)))) return wet;
    vec2 tap = uv * vec2(textureSize(uRainRoof,0)) - .5;
    ivec2 q = ivec2(floor(tap));
    vec2 t = fract(tap);
    float access = mix(mix(openSky(q,p.y),openSky(q+ivec2(1,0),p.y),t.x),
      mix(openSky(q+ivec2(0,1),p.y),openSky(q+ivec2(1,1),p.y),t.x),t.y);
    return wet * access;
  }
`;

// Shared by all vegetation, the flat road and the terrain. w is the total
// travel time of gusts, integrated once per landscape tick. Multiplying the
// absolute clock by wind speed would reverse the wind as a shower subsides.
export const fieldWeather = { value: new Vector4(0, 0, 0, 0) };
export const fieldHorizon = { value: new Color('#c6e5ef') };

export function setGroundWeather({ wind, wet, rain }: Readonly<WeatherState>, horizon?: Color): void {
  const v = fieldWeather.value;
  v.set(wind, wet, rain, v.w);
  if (horizon) fieldHorizon.value.copy(horizon);
}

export function advanceGroundWeather(dt: number): void {
  fieldWeather.value.w += dt * (1 + 1.4 * fieldWeather.value.x);
}

// At the end of the lighting pass, before chemistry, fog and tone mapping.
// Reuse the two low-frequency washes of the landscape brush. As water dries
// the shoreline recedes inside a darker band of damp stone.
export function waterFilm(onGrass: boolean): string {
  return `
    if (uFieldWeather.y > .0) {
      #ifdef WF_PAVING
        float moisture = wfWet;
      #else
        float moisture = exposedWetness(uFieldWeather.y,meadowWorld);
      #endif
      vec4 wash = texture2D(uPigment, meadowXZ * .104, 1.7);
      vec4 tooth = texture2D(uPigment, meadowXZ.yx * vec2(.29,-.35), 1.3);
      float basin = .70 * wash.r + .30 * tooth.r - .23 * (1. - moisture);
      vec3 up = viewMatrix[1].xyz;
      float level = smoothstep(.995,.9998,dot(nonPerturbedNormal,up));
      float depth = basin - ${onGrass ? '.704' : '.585'};
      float fringe = smoothstep(-.090,.0,depth);
      float pool = smoothstep(-.012,.025,depth) * level;
      outgoingLight *= mix(vec3(1.),vec3(.57,.66,.74),
        moisture * (${onGrass ? '.34' : '.58'} + .39 * fringe));
      if (pool > 0.) {
        // A slight disturbance in the reflected sky while rain is falling.
        vec3 view = normalize(vViewPosition);
        float ripple = uFieldWeather.z * sin(8. * uWindTime + 14. * wash.g + 5. * tooth.g);
        vec2 slope = (vec2(wash.g,tooth.g)-.5) * (.040 + .052 * uFieldWeather.z);
        slope += vec2(.017,-.026) * ripple;
        vec3 n = normalize(mat3(viewMatrix) * vec3(slope.x,1.,slope.y));
        float grazing = 1. - clamp(dot(view,n),0.,1.);
        vec3 reflection = uFieldHorizon;
        #if NUM_HEMI_LIGHTS > 0
          // Pick up the orange horizon at dusk and cool skylight from above.
          reflection = mix(hemisphereLights[0].skyColor, uFieldHorizon, .48 + .47 * grazing);
        #endif
        reflection *= .62 + .43 * grazing + .26 * tooth.g + .13 * wash.g;
        #if NUM_DIR_LIGHTS > 0
          float alignment = max(0., dot(reflect(-view,n), directionalLights[0].direction));
          reflection += directionalLights[0].color * pigment.x * pow(alignment,95.);
        #endif
        float cover = moisture * pool * ${onGrass ? '.24' : '.83'} * (.31 + .67 * grazing * grazing);
        outgoingLight = mix(outgoingLight, reflection, cover);
      }
    }
  `;
}
