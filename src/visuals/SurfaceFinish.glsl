// Opaque geometry. The base painting and signs stay visible through the
// mineral wash. Normal and ORM data never pass through sRGB decoding.
uniform sampler2D wfInk, wfN, wfOrm, wfTooth;
uniform float wfReady;
uniform vec4 wfWeather;
uniform vec3 wfHorizon;
#ifdef WF_TRANSIT
  uniform sampler2D wfRailInk, wfRailN, wfRailOrm;
  uniform float wfRailReady;
#endif
struct WetCoat { float occlusion; float sheen; float opening; float steel; };

vec2 mineralUV(vec3 p, vec3 axis) {
  vec3 a = abs(axis);
  if (a.y >= max(a.x,a.z)) return vec2(p.x,-p.z);
  return vec2(a.x > a.z ? -p.z : p.x, p.y);
}

WetCoat coatSurface(vec3 p, vec3 axis, float up, float wet, float id, vec3 eyePos, inout vec3 color,
                    inout vec3 n, inout float rough, inout float metal) {
  bool iron = id > 3.5 && id < 4.5;
  bool enamel = id > 4.5;
  vec2 plane = mineralUV(p, axis);
  vec2 uv = plane * (iron ? .44 : .245);
  // A broad diagonal stroke changes local hue, never the alignment of
  // cracks and their normals. Use projected metres even on UV-less piers.
  vec2 large = mat2(.81,-.59,.59,.81) * plane * .063;
  vec4 tooth = texture2D(wfTooth,large);
  vec2 at = uv + .095 * (tooth.gb-.5);
  vec2 dx = dFdx(at), dy = dFdy(at);
  vec3 vx = dFdx(eyePos), vy = dFdy(eyePos);
  float loaded = wfReady;
  vec3 ink, orm;
  vec2 slope;
  #ifdef WF_TRANSIT
    if (id < .5) return WetCoat(1.,0.,0.,0.);
    if (iron) {
      ink = textureGrad(wfRailInk,at,dx,dy).rgb;
      orm = textureGrad(wfRailOrm,at,dx,dy).rgb;
      slope = textureGrad(wfRailN,at,dx,dy).rg;
      loaded = wfRailReady;
    } else
  #endif
  {
    ink = textureGrad(wfInk,at,dx,dy).rgb;
    orm = textureGrad(wfOrm,at,dx,dy).rgb;
    slope = textureGrad(wfN,at,dx,dy).rg;
  }
  float distanceFade = 1.-smoothstep(18.,58.,length(eyePos));
  float layer = loaded * (enamel ? .24 : 1.) * (.30+.70*distanceFade);
  vec3 mid = iron ? vec3(.315,.335,.36) : vec3(.52,.51,.47);
  #ifdef WF_SLATE
    mid = vec3(.339,.384,.417);
    layer *= .66;
  #elif defined(WF_PAVING)
    mid = vec3(.48,.46,.41);
  #endif
  float value = tooth.r + .20*(tooth.g-.5);
  float light = smoothstep(.38,.63,value);
  vec3 modulation = clamp(ink/mid,.34,1.72);
  float pigment = iron ? .58 : .72;
  color *= mix(vec3(1.),modulation,layer*pigment);
  color *= mix(vec3(.74,.82,.91),vec3(1.12,1.09,1.01),light);
  float wear = smoothstep(.47,.60,value)*smoothstep(.09,.42,tooth.a);
  color += .036 * wear * vec3(1.,.94,.78);
  float ao = mix(1.,orm.r,layer);
  rough = mix(rough,orm.g,layer);
  if (iron) {
    // Oxide scatters the light. Exposed metal retains a cold sky edge
    // even on the direct path where there is no reflection probe.
    metal = mix(metal,orm.b,layer*.88);
    float rust = (1.-smoothstep(.18,.58,orm.b))*layer;
    color *= mix(vec3(1.),vec3(1.14,.87,.73),rust);
  }
  // Construct the tangent frame from the projected metres. The derivatives
  // are taken before material selection, including on thin rail silhouettes.
  vec3 a = cross(vy,n), b = cross(n,vx);
  vec3 t = a*dx.x + b*dy.x, bin = a*dx.y + b*dy.y;
  float scale = inversesqrt(max(1.e-16,max(dot(t,t),dot(bin,bin))));
  vec2 rise = (2.*slope-1.) * layer * distanceFade * (iron ? .56 : .71);
  n = normalize(n + (t*rise.x + bin*rise.y)*scale);
  float upper = smoothstep(.48,.98,up);
  #ifdef WF_PAVING
    // MeadowShade already blends the puddles and the reflected sky.
    rough *= 1. - .43*wet;
    return WetCoat(ao,0.,1.,0.);
  #else
    float wall = smoothstep(-.32,.14,up);
    float absorption = smoothstep(.22,.73, .68*value + .32*ao);
    float film = wet * wall * mix(.29,1.,upper) * (.38+.62*absorption);
    rough = mix(rough,iron ? .18 : .22, film);
    color *= mix(vec3(1.),vec3(.57,.66,.76),film);
    return WetCoat(ao,film*(.12+.64*upper),absorption,iron ? metal*wall : 0.);
  #endif
}

vec3 wetSky(vec3 shaded, WetCoat coat, vec3 normalEye, vec3 view) {
  float fresnel = 1.-clamp(dot(normalEye,view),0.,1.);
  float rim = fresnel*fresnel;
  vec3 sky = wfHorizon * vec3(.80,.90,1.) * (.42+.41*coat.opening);
  #ifndef USE_ENVMAP
    shaded += sky * coat.steel * (.034+.136*rim);
  #else
    // PMREM already supplies most of the reflected light in GI+.
    rim *= .35;
  #endif
  return mix(shaded,sky,coat.sheen*(.035+.87*rim));
}
