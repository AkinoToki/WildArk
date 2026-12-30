// A finite world-space layer. The wind translates the main body while
// smaller curls turn over inside it. The two tiers share the same silhouette.
uniform bool uFine;

// The low frequencies vary slowly along a short ray. Reconstruct them
// from three columns; only billow detail needs sampling inside the loop.
vec3 columns(vec2 q, vec2 span) {
  return vec3(cloudMass(uPigment,q-span),cloudMass(uPigment,q),cloudMass(uPigment,q+span));
}
float sampleBank(vec3 bank, float h) {
  return mix(bank.y, h<0. ? bank.x : bank.z, min(abs(h)*1.4,1.));
}

float profile(float h) {
  // A shallow base with room for rounded towers at the top.
  return h*h*(h<0. ? .46 : .235);
}

vec3 cloudscape(vec3 ray, vec3 sky, float halo) {
  if (ray.y < .045) return sky;
  float sun = max(.04,uSunDir.y);
  float rain = uWeather.x;
  float day = 1.-uDusk-uNight;
  float elevation = max(.055,ray.y);
  // Flat gouache, the silver lining and one warm edge are deliberately
  // broader than the brush grain. The distant belt must remain legible when
  // the near volume is reduced to five steps for integrated graphics.
  if (elevation < .535) {
    vec2 uv=vec2(atan(ray.x,-ray.z)*.159154943+.5+.00064*waCloudTime,elevation);
    vec2 strokes=textureLod(uPigment,uv*vec2(4.,2.1),1.55).rg-.5;
    vec4 marks=bankPaint(ray,waCloudTime,strokes);
    float sunny=dot(vec2(-ray.z,ray.x),uSunDir.xz);
    float value=marks.g+.17*(marks.b-.5)*sunny+.11*strokes.g;
    value=.22*smoothstep(.23,.4,value)+.48*smoothstep(.39,.68,value)
      +.3*smoothstep(.54,.84,value);
    vec3 cool=mix(vec3(.19,.324,.58),vec3(.231,.116,.21),uDusk);
    cool=mix(cool,vec3(.031,.055,.118),uNight);
    vec3 cream=uCloud*(1.27+.33*day+.46*halo);
    vec3 bank=mix(cool,cream,value);
    bank+=uSunColor*marks.a*(.31+.23*halo)*(1.-uNight);
    bank*=.974+.14*strokes.g;
    float coverage=marks.r*smoothstep(.064,.185,elevation)
      *(1.-smoothstep(.45,.53,elevation))*(1.-.7*rain);
    sky=mix(sky,bank,coverage*(.95-.41*uNight));
  }
  // Limit the grazing path as it disappears into distant haze.
  vec2 slope = ray.xz/elevation;
  vec2 center = cameraPosition.xz + (waCloudHeight-cameraPosition.y)*slope - cloudDrift();
  // At grazing angles blend to a thinner, low frequency silhouette.
  // This limits the distance between consecutive density samples.
  float thickness = min(16., elevation * 26.);
  float lod = clamp(1.-ray.y*1.8,0.,1.)*2.6;
  vec2 offset = slope * thickness;
  // Shear the upper lobes downwind. Keep the centre column exactly
  // where the shadow and water shaders expect it.
  offset -= vec2(3.2,-2.4);
  vec3 mass = columns(center,offset*.714);
  // Empty columns still see the same air. A mass cutoff must never
  // stamp the contour of the noise tile into the clear sky.
  vec3 veil = uHorizon*(.042+.27*halo)*exp(-4.*elevation)
            * (1.-uNight)*(1.-rain)*smoothstep(.045,.14,elevation);
  // A higher, faster veil of ice crystals shows through the gaps.
  // Sample on the wind axes, never in screen space.
  if (uFine && uSkyOptics.z > .01) {
    vec2 upper = cameraPosition.xz + (154.-cameraPosition.y)*slope - 1.73*cloudDrift();
    vec2 uv = mat2(.8,.6,-.6,.8)*upper*vec2(.00135,.008);
    float filaments = textureLod(uNoise,uv,lod).r;
    float cirrus = textureLod(uNoise,uv*vec2(.57,.33)+filaments*.09,lod).r;
    sky += uCloud * smoothstep(.49,.85,.65*cirrus+.35*filaments)
         * (.15+.21*halo)*uSkyOptics.z*smoothstep(.15,.48,elevation);
  }
  if (max(mass.x,max(mass.y,mass.z))<.31) return sky + veil;
  vec2 lit = center + uSunDir.xz*8.;
  vec3 sideMass = uFine ? columns(lit,offset*.714) : vec3(cloudMass(uPigment,lit));
  vec2 curl = center/47. + uTime*.0016;
  float billow = textureLod(uNoise,curl,lod).r;
  vec2 uv = mat2(.6,.8,-.8,.6)*center/16.;
  float edge = textureLod(uNoise,uv+billow*.12-uTime*.002,lod).r-.5;
  float detail = .024*edge + .016*(billow-.5);
  int steps = uFine ? 8 : 5;
  float stride = 2./float(steps);
  vec3 light = vec3(0.);
  float transmission = 1.;
  vec3 ceiling = mix(uHorizon,uZenith,.70);
  vec3 ambient = mix(ceiling*vec3(.157,.215,.358) + uGround*.073, vec3(.132,.084,.144), uDusk);
  // Bring the body of the clouds towards the sky without losing the
  // warm silver edges. Storms need quiet, broad spaces for the skyline.
  ambient = mix(ambient,vec3(.195,.306,.533),day*.62);
  vec3 bright = uCloud * (1.39 + .62*day) + uSunColor*(.26 + .35*uDusk);
  float depth = (3.05 + 1.25*rain)*stride / (.45 + .55*elevation);
  for (int i=0; i<8; i++) {
    if (i>=steps || transmission<.018) break;
    float h = (float(i)+.5)*stride - 1.;
    float base = sampleBank(mass,h) - profile(h);
    if (base<.34) continue;
    float tuft = uFine ? textureLod(uNoise,curl + h * (offset*.67+vec2(1.65,-.4))/47.,1.65+lod*.68).r : billow;
    float rho = base + detail + .169*(tuft-.5);
    float density = smoothstep(.492,.637,rho);
    if (density < .002) continue;
    // Light the view-facing surface from the density difference toward the sun.
    // Soft filtering keeps tiny edge breakup out of the large shadow shapes.
    float side = sampleBank(sideMass,h) - profile(h + sun*.56) + (billow-.5)*.09;
    // Beer attenuation through the sunward lobe distinguishes a dense,
    // cool underside from a sunlit crest even at equal local densities.
    float openSun = exp(-9.*max(0.,side-.485));
    float key = smoothstep(-.085,.18,rho-side+.106*h);
    key = mix(key,smoothstep(.05,.91,key),.46*day);
    key = mix(key, (.12+.88*key)*openSun, .57*(1.-rain)*day);
    float thin = (1.-smoothstep(.49,.65,rho));
    float silver = thin * (.17+.83*key) + .22*key*key;
    vec3 bounce = mix(ambient,ceiling,.16+.16*h);
    bounce += vec3(.18,.125,.101)*day*openSun*max(0.,-h);
    vec3 source = mix(bounce,bright, (.032 + .89*key + .03*h)*(1.-.53*rain));
    source += uSunColor * silver * (.24 + .94*halo + .33*uDusk + day*(.42*key+.48*openSun)) * (1.-.72*rain);
    source = mix(source, (.46*uCloud+.31*ceiling)*(.62+.55*key)+uSunColor*.47*silver*halo, uNight);
    // Forward scattering catches the translucent rims of the bank.
    source += vec3(1.,.85,.59)*halo*thin*thin*(.72*day+.64*uDusk)*(1.-rain);
    float absorb = 1.-exp(-density*depth);
    light += transmission * absorb * source;
    transmission *= 1.-absorb;
  }
  float air = smoothstep(.095,.42,ray.y) * (1.-.16*uWeather.y-.09*day*(1.-rain));
  vec3 vapor = light + sky*transmission;
  float storm = day*rain;
  vec3 overcast = mix(uHorizon,ceiling,.36)*(.9+.25*max(0.,dot(ray,uSunDir)));
  vapor = mix(vapor,overcast,.47*storm);
  vapor += vec3(.09,.11,.14)*(1.-transmission)*storm;
  // Sunlit vapour between the eye and the cloud softens distant gaps.
  return mix(sky,vapor,air) + veil;
}

// Squared chord length is stable at the centre of the disc. Keep the
// angular size on every FOV, including the planar reflection camera.
vec3 luminary(vec3 ray, float mu) {
  float r2 = max(0.,1.-mu)/.00039;
  float aa = clamp(fwidth(r2),.035,.7);
  float disc = 1.-smoothstep(1.-aa,1.+aa,r2);
  float limb = sqrt(max(0.,1.-r2));
  vec3 solar = vec3(4.8,4.1,3.15)*mix(vec3(.53,.40,.28),vec3(1.),limb);
  vec3 lunar = vec3(.85,1.18,1.57)*(.72+.28*limb);
  if (r2 < 2. && uNight > .001) {
    // Fixed celestial coordinates keep the maria still as the viewer turns.
    vec2 p = (ray.xy - uSunDir.xy)*13.;
    float basin = textureLod(uNoise,p,.4).r;
    lunar *= .63+.53*smoothstep(.28,.63,basin);
  }
  vec3 light = mix(solar,lunar,uNight)*disc;
  if (uFine) {
    // Soft inner corona and a thin, spectrally split halo near 22 degrees.
    vec3 corona = vec3(1.,.77,.52)*exp(-abs(r2-3.85)*.64)
                + vec3(.56,.79,1.)*exp(-abs(r2-2.66)*.9);
    vec3 arc = (vec3(mu)-vec3(.930,.927,.923))*vec3(114.,101.,90.);
    vec3 ring = exp(-arc*arc);
    float crystal = .36+.55*uWeather.y+.26*uWeather.z;
    light += corona*mix(.12,.032,uNight)
           + ring*mix(vec3(.125,.139,.15),vec3(.031,.052,.08),uNight)*crystal;
  }
  return light*uSkyOptics.z;
}

vec3 afterShower(vec3 sky, float mu, vec3 ray) {
  float spray = uSkyOptics.w;
  if (spray < .001 || mu > -.66 || ray.y <= .015) return sky;
  // Red on the outside of the antisolar cone, violet on the inside.
  vec3 delta = (vec3(-mu)-vec3(.7385,.749,.7615))*94.;
  vec3 spectrum = exp(-delta*delta);
  float outer = smoothstep(.665,.705,-mu)*(1.-smoothstep(.719,.745,-mu));
  vec2 uv = vec2(dot(ray.xz,vec2(-uSunDir.z,uSunDir.x)),ray.y);
  float gaps = textureLod(uNoise,uv*.46+.0017*uTime,2.).r;
  return sky + spray*smoothstep(.015,.16,ray.y)*(.35+.6*gaps)*
         (.46*spectrum + .086*spectrum.bgr - .072*outer*sky);
}

vec3 skyForRay(vec3 ray, float detail) {
  float elevation = max(ray.y,0.);
  float mu = clamp(dot(ray,uSunDir),-1.,1.);
  float halo = pow(max(0.,mu),17.);
  vec3 sky = skyRadiance(elevation,mu,uHorizon,uZenith,uSunColor);
  sky = mix(sky,uGround,smoothstep(.0,.42,-ray.y));
  if (detail>0.) {
    vec3 broad = sky;
    if (uNight>0.) {
      float arc = dot(ray,vec3(.67,.53,.52))+.14;
      float dust = textureLod(uNoise,ray.xy*.81+ray.z*.25,0.).r;
      sky += uNight * vec3(.025,.051,.10)*exp(-49.*arc*arc)*smoothstep(.08,.49,elevation)*dust;
    }
    sky = giant(sky,ray,uSunDir,uPigment,uFine ? .75 : 2.);
    sky += luminary(ray,mu);
    sky = cloudscape(ray,sky,halo);
    sky = afterShower(sky,mu,ray);
    sky = mix(broad,sky,detail);
  }
  // The shallow layer of mist hides the lower cloud edges. Keep its
  // angular falloff continuous above and below the skyline in flight.
  float veil = (.78*uWeather.y+.16*uWeather.x)*(1.-smoothstep(.085,.65,abs(ray.y)));
  return mix(sky,uHorizon,veil);
}
