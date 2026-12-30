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
  vec3 high = zenith * mix(vec3(1.),vec3(.66,.92,1.395),day*clearAir);
  float path = exp(-h*(3.76+8.48*day*clearAir));
  vec3 col = mix(high,horizon,path);
  // Thin blue air above the valley, a narrow parchment glow near the horizon.
  col += vec3(.046,.045,.016)*day*clearAir*path;
  // A turquoise band along the bright shoulder of the horizon.
  col += vec3(.012,.082,.103)*day*clearAir*exp(-17.*(h-.32)*(h-.32));
  float haze = exp(-(6.5+5.*day)*(1.-mu));
  col += sun * haze * (.072*day + .033*night) * (.36+.64*clearAir);

  if (dusk > 0.) {
    // The highland key stays above the ridgeline at sunset. Stage the cool
    // Earth shadow and the rose band above it around the opposite azimuth.
    float back = smoothstep(.05,.82,-mu);
    float low = 1.-smoothstep(.12,.32,h);
    float rose = exp(-63.*(h-.295)*(h-.295));
    col = mix(col,vec3(.12,.19,.33),back*low*dusk*.8*clearAir);
    col += vec3(.32,.064,.15)*rose*back*dusk*clearAir;
    col += (vec3(.31,.079,.024)+vec3(1.24,.36,.086)*haze) *
           dusk*exp(-abs(h-.21)*6.)*(.16+.84*clearAir)*(1.-.92*back);
  }
  // A white aureole around the key, with a cooler, narrower lunar counterpart.
  col += sun*mix(.83,.22,night)*pow(forward,143.)*clearAir;
  return col;
}

// Gas giant behind the moving clouds. Project the view ray into a fixed
// equatorial frame so turns, translations and changing FOV cannot slide it.
uniform vec4 uPlanet;
vec3 giant(vec3 sky, vec3 ray, vec3 sun, sampler2D field, float lod) {
  vec3 axis = uPlanet.xyz;
  float d = dot(ray,axis) - uPlanet.w;
  float aa = clamp(fwidth(d),.0003,.004);
  if (d < -aa*2. || uSkyOptics.z < .01) return sky;
  vec3 east = normalize(cross(axis,vec3(0.,1.,0.)));
  vec3 pole = cross(east,axis);
  vec2 p = vec2(dot(ray,east),dot(ray,pole))*inversesqrt(1.-uPlanet.w*uPlanet.w);
  float z = sqrt(max(0.,1.-dot(p,p)));
  // Tilted ochre belts, high wisps and an oval storm bending the jet.
  vec2 q = mat2(.921,.389,-.389,.921)*p;
  q.y += .22*z;
  vec2 storm = (q-vec2(.23,.46))*vec2(4.8,10.);
  float r = dot(storm,storm);
  float spin = 2.65*exp(-.53*r);
  q.y += .10*(sin(spin)*storm.x+(cos(spin)-1.)*storm.y);
  float eddy = textureLod(field,q*vec2(.35,1.4),lod).r-.5;
  float curl = textureLod(field,q*vec2(1.2,3.4)+eddy*.32,lod).r-.5;
  float lat = q.y + .089*eddy + .026*curl;
  float wash = textureLod(field,vec2(.15*q.x,lat*2.8),lod).r;
  float band = .5+.22*sin(19.*lat+1.6*sin(7.*lat))+.12*sin(56.*lat)+.68*(wash-.5);
  vec3 gas = mix(vec3(.33,.23,.24),vec3(1.2,1.05,.82),smoothstep(.12,.86,band));
  gas = mix(gas,vec3(.89,.45,.24),.76*(1.-smoothstep(.15,.91,r+.58*eddy)));
  float dusk = uSkyOptics.x, night = uSkyOptics.y;
  vec3 light = normalize(vec3(dot(sun,east), dot(sun,pole)+.25, .18+.25*night));
  float phase = dot(vec3(p,z),light);
  float lit = smoothstep(-.17,.91,phase);
  vec3 shade = sky*vec3(.55,.65,.83);
  vec3 disc = mix(shade,gas*mix(vec3(.95,.86,.85),vec3(.99,.54,.32),dusk)
            *mix(vec3(1.),vec3(.18,.29,.49),night),.08+.92*lit);
  disc += vec3(.51,.79,1.)*exp(-7.*z)*(.16+.68*lit);
  float fade = smoothstep(.065,.42,ray.y)*smoothstep(-aa,aa,d);
  // In daylight only a soft crescent survives the blue air. The belts
  // return at dusk and stay aligned with the stars and lake reflection.
  float day=max(0.,1.-night-dusk);
  float crescent=smoothstep(.03,.81,phase)*exp(-7.4*z);
  vec3 limb=mix(sky,disc,.06)+vec3(1.37,1.58,1.66)*crescent;
  disc=mix(disc,limb,day);
  return mix(sky,disc,fade*uSkyOptics.z*(.61+.22*night));
}
