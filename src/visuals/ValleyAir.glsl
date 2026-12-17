// Ridges and towers share a low, wind-driven bank of haze. Only integrate
// the far part of the ray here: the near mist shells already cover the meadow.
uniform vec4 uWeather;
vec3 throughValley(vec3 radiance, vec3 point, float layer) {
  vec3 ray = point - cameraPosition;
  float reach = max(length(ray), .01);
  float path = min(.48 * reach, 70.);
  vec3 start = point - ray * (path / reach);
  vec2 flow = (start.xz + point.xz) * .0028 - vec2(.0026, .0007) * uTime;
  flow -= vec2(.004,-.003)*uWeather.w;
  float bank = texture2D(uNoise, flow).r;

  // Mean exponential density over the segment. Evaluate from the lower
  // end so both upward and downward views stay finite, even at the horizon.
  vec2 h = max(vec2(start.y, point.y), vec2(0.)) / (9. + 5. * bank);
  float dh = abs(h.y - h.x);
  float mean = dh < .01 ? 1. - .5 * dh : (1. - exp(-dh)) / dh;
  float mist = path * exp(-min(h.x, h.y)) * mean * (.019 + .017 * bank);
  mist *= 1. + .54*uWeather.y + .19*uWeather.x;
  float air = reach * (.00108 + .00198 * layer + .0011*uWeather.x);
  radiance *= mix(vec3(1.),vec3(.64,.74,.86),uWeather.x);
  float day = 1. - uDusk - uNight;
  // Warm terrain fades a little faster than the blue sky fill. Dense
  // moisture converges on a neutral veil instead of tinting nearby objects.
  vec3 extinction = mix(vec3(1.), vec3(1.19,1.03,.90), day*(1.-.7*uWeather.x));
  // The lowest band catches the haze while upper stories and the
  // crowns of the near hills sit in cool, clear air.
  float crown = smoothstep(6.,38.,point.y) * day * (1.-uWeather.x);
  vec3 transmission = exp(-extinction*air*(1.-.32*crown) - mist*(1.-.3*day));

  // Sun-facing haze warms up at dusk. Keep skylight in the shaded valleys.
  float mu = clamp(dot(ray / reach, uSunDir), 0., 1.);
  float phase = .36 * mu * mu + .64 * pow(mu, 12.);
  vec3 ambient = mix(uHorizon, uZenith, .38 + .16 * uDusk);
  vec3 scatter = ambient + uSunColor * (.04 + phase * (.22 + .61 * uDusk))
               * (.68 + .56 * bank) * (1. - uNight);
  scatter *= mix(vec3(1.),vec3(.39,.566,.79),day);
  // Leave the high silhouettes cool and warm the lower, sun-facing banks.
  scatter += vec3(.40,.24,.096)*phase*mean*day*(1.-uWeather.x)*(1.-.73*crown);
  return mix(scatter, radiance, transmission);
}
