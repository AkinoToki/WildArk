// Broad sky radiance in linear light, shared by the dome and the analytic
// lake reflection. The disc is separate: waves resolve it as a specular lobe.
// x sunset, y night (including Astra), z clarity, w sunlit airborne spray.
uniform vec4 uSkyOptics;

vec3 skyRadiance(float h, float mu, vec3 horizon, vec3 zenith, vec3 sun) {
  float dusk = uSkyOptics.x, night = uSkyOptics.y, clearAir = uSkyOptics.z;
  float day = max(0.,1.-night-dusk);
  float forward = max(0.,mu);
  // A longer optical path lifts the low sky. Deep blue returns more quickly
  // off the solar axis, where the pale forward scatter falls away.
  vec3 high = zenith * mix(vec3(1.),vec3(.30,.763,1.15),day*clearAir);
  float path = exp(-h*(3.76+3.72*day*clearAir));
  vec3 col = mix(high,horizon,path);
  // Thin blue air above the valley, a narrow parchment glow near the horizon.
  col += vec3(.19,.073,.006)*day*clearAir*path;
  float haze = exp(-6.5*(1.-mu));
  col += sun * haze * (.14*day + .033*night) * (.36+.64*clearAir);

  if (dusk > 0.) {
    // The highland key stays above the ridgeline at sunset. Stage the cool
    // Earth shadow and the rose band above it around the opposite azimuth.
    float back = smoothstep(.05,.82,-mu);
    float low = 1.-smoothstep(.12,.32,h);
    float rose = exp(-63.*(h-.295)*(h-.295));
    col = mix(col,vec3(.12,.19,.33),back*low*dusk*.8*clearAir);
    col += vec3(.32,.064,.15)*rose*back*dusk*clearAir;
    col += (vec3(.39,.126,.035)+vec3(1.52,.57,.115)*haze) *
           dusk*exp(-abs(h-.21)*6.)*(.16+.84*clearAir)*(1.-.92*back);
  }
  // A white aureole around the key, with a cooler, narrower lunar counterpart.
  col += sun*mix(.83,.22,night)*pow(forward,143.)*clearAir;
  return col;
}
