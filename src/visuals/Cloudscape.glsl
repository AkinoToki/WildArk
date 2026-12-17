// A finite world-space layer. The wind translates the main body while
// smaller curls turn over inside it. The two tiers share the same silhouette.
varying vec3 vRay;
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
  return h*h*(h<0. ? .31 : .14);
}

vec3 cloudscape(vec3 ray, vec3 sky, float halo) {
  if (ray.y < .045) return sky;
  float sun = max(.04,uSunDir.y);
  float rain = uWeather.x;
  float day = 1.-uDusk-uNight;
  float elevation = max(.055,ray.y);
  // Limit the grazing path as it disappears into distant haze.
  vec2 slope = ray.xz/elevation;
  vec2 center = cameraPosition.xz + (waCloudHeight-cameraPosition.y)*slope - cloudDrift();
  // At grazing angles blend to a thinner, low frequency silhouette.
  // This limits the distance between consecutive density samples.
  float thickness = min(10., elevation * 15.);
  float lod = clamp(1.-ray.y*1.8,0.,1.)*2.6;
  vec2 offset = slope * thickness;
  vec3 mass = columns(center,offset*.714);
  if (max(mass.x,max(mass.y,mass.z))<.31) return sky;
  vec2 lit = center + uSunDir.xz*5.;
  vec3 sideMass = uFine ? columns(lit,offset*.714) : vec3(cloudMass(uPigment,lit));
  vec2 curl = center/47. + uTime*.0016;
  float billow = textureLod(uNoise,curl,lod).r;
  vec2 uv = mat2(.6,.8,-.8,.6)*center/16.;
  float edge = textureLod(uNoise,uv+billow*.12-uTime*.002,lod).r-.5;
  float detail = .070*edge + .018*(billow-.5);
  int steps = uFine ? 10 : 5;
  float stride = 2./float(steps);
  vec3 light = vec3(0.);
  float transmission = 1.;
  vec3 ceiling = mix(uHorizon,uZenith,.70);
  vec3 ambient = mix(ceiling*vec3(.35,.39,.47) + uGround*.074, vec3(.161,.099,.139), uDusk);
  vec3 bright = uCloud * (1.39 + .39*day) + uSunColor*(.26 + .35*uDusk);
  float depth = (3.05 + 1.25*rain)*stride / (.45 + .55*elevation);
  for (int i=0; i<10; i++) {
    if (i>=steps || transmission<.018) break;
    float h = (float(i)+.5)*stride - 1.;
    float base = sampleBank(mass,h) - profile(h);
    if (base<.34) continue;
    float tuft = uFine ? textureLod(uNoise,curl + h * (offset*.67+vec2(1.65,-.4))/47.,1.65+lod*.68).r : billow;
    float rho = base + detail + .197*(tuft-.5);
    float density = smoothstep(.47,.639,rho);
    if (density < .002) continue;
    // Light the view-facing surface from the density difference toward the sun.
    // Soft filtering keeps tiny edge breakup out of the large shadow shapes.
    float side = sampleBank(sideMass,h) - profile(h + sun*.56) + (billow-.5)*.09;
    float key = smoothstep(-.065,.19,rho-side+.074*h);
    float thin = (1.-smoothstep(.49,.65,rho));
    float silver = thin * (.17+.83*key) + .22*key*key;
    vec3 bounce = mix(ambient,ceiling,.16+.16*h);
    vec3 source = mix(bounce,bright, (.032 + .89*key + .03*h)*(1.-.53*rain));
    source += uSunColor * silver * (.24 + .73*halo + .33*uDusk) * (1.-.72*rain);
    source = mix(source, (.46*uCloud+.31*ceiling)*(.62+.55*key)+uSunColor*.47*silver*halo, uNight);
    float absorb = 1.-exp(-density*depth);
    light += transmission * absorb * source;
    transmission *= 1.-absorb;
  }
  float air = smoothstep(.065,.33,ray.y) * (1.-.16*uWeather.y-.026*day*(1.-rain));
  vec3 vapor = light + sky*transmission;
  // Sunlit vapour between the eye and the cloud softens distant gaps.
  vec3 veil = uHorizon*(.27+.82*halo)*exp(-4.*elevation);
  return mix(sky,vapor,air) + veil*(1.-uNight)*(1.-rain);
}

void main() {
  vec3 ray = normalize(vRay);
  float elevation = max(ray.y,0.);
  float mu = clamp(dot(ray,uSunDir),0.,1.);
  float halo = pow(mu,17.);
  float core = smoothstep(.99949,.99970,mu);
  vec3 sky = mix(uHorizon,uZenith,1.-exp(-3.7*elevation));
  sky = mix(sky,uGround,smoothstep(.0,.42,-ray.y));
  sky += mix(vec3(.53,.18,.071),vec3(1.2,.59,.15),halo) * uDusk * exp(-abs(elevation-.21)*6.);
  sky += uSunColor*(.061*halo+1.19*pow(mu,155.))*(1.-.90*uNight)*(1.-.86*uWeather.x);
  if (uNight>0.) {
    float arc = dot(ray,vec3(.67,.53,.52))+.14;
    float dust = texture2D(uNoise,ray.xy*.81+ray.z*.25).r;
    sky += uNight * (vec3(.025,.051,.10)*exp(-49.*arc*arc)*smoothstep(.08,.49,elevation)*dust
                  + vec3(.048,.13,.23)*(pow(mu,137.)+pow(mu,770.)));
  }
  sky += mix(vec3(4.,3.4,2.3),vec3(.72,1.,1.65),uNight)*core*(1.-.985*uWeather.x);
  gl_FragColor = vec4(cloudscape(ray,sky,halo),1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
