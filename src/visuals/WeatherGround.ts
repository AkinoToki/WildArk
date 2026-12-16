import { Color, Vector4 } from 'three';
import type { WeatherState } from '../core/Weather';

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
      float moisture = uFieldWeather.y;
      vec4 wash = texture2D(uPigment, meadowXZ * .104, 1.7);
      vec4 tooth = texture2D(uPigment, meadowXZ.yx * vec2(.29,-.35), 1.3);
      float basin = .70 * wash.r + .30 * tooth.r - .23 * (1. - moisture);
      vec3 up = viewMatrix[1].xyz;
      float level = smoothstep(.995,.9998,dot(normal,up));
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
