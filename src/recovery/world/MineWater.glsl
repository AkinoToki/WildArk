uniform float seconds;
void main() {
  vec3 eye = normalize(cameraPosition-p);
  float pool = 1.-smoothstep(-40.,-32.,p.z);
  float channel = sqrt(max(0.,1.-st.x*st.x));
  float t = seconds * mix(.91,.11,pool);
  vec2 uv = p.xz + vec2(.04*sin(p.z*1.74-t),t);
  float wave = field(vec3(uv * vec2(2.9,1.5),t*.14));
  float cap = field(vec3(uv * vec2(7.8,14.4) + wave*2.4,t*.9));
  float speck = field(vec3(p.x*22.,p.z*45.+t*11.,wave+t*2.));
  float foam = smoothstep(.64,.85,cap*.51+wave*.29+speck*.4);
  float shore = 1.-smoothstep(.025,.42,channel);
  float edge = shore * (1.-pool);
  float fresnel = pow(1.-clamp(eye.y,0.,1.),3.);
  vec3 normal = normalize(vec3((wave-.5)*.27 + (speck-.5)*.28,1.,
                        (pool-1.)*.29 + (cap-.5)*.35 +(speck-.5)*.32));
  vec3 bounce = reflect(-eye,normal);
  vec3 color = mix(vec3(.004,.021,.027),vec3(.014,.122,.095),(.33+.6*wave)*channel);
  color *= .53+.26*speck+.32*cap;
  // Rippling projections of each light. Stretch along the pitched bed.
  for(int i=0; i<bulbCount; i++) {
    vec3 d = minePositions[i]-p;
    float d2 = dot(d,d);
    vec3 toLamp = d*inversesqrt(d2+.001);
    float mirror = max(dot(toLamp,bounce),0.);
    float delta = p.x-minePositions[i].x + (wave-.5)*.65 + (speck-.5)*.22;
    float ribbon = exp(-delta*delta*6.);
    float flare = pow(mirror,98.)*1.52 + ribbon*foam*.78;
    float scatter = ribbon * (.017+pow(mirror,11.)*.57);
    color += mineColors[i] * exp(-d2*.053) * (scatter + flare*5.1);
  }
  // Ivory reflections on the north pool and the last length of the river.
  float shaft = 1.-smoothstep(-26.,-12.,p.z);
  float glimmer = smoothstep(.59,.798,cap*.53+speck*.47)*smoothstep(-.17,.62,bounce.y);
  float drip = (1.-smoothstep(.004,.045,abs(fract(8.*length(p.xz-vec2(50.83,-19.8))-t*1.9+cap*.21)-.5)));
  drip *= 1.-smoothstep(.14,.98,length(p.xz-vec2(50.83,-19.8)));
  float curl = smoothstep(.32,.8,speck) * edge * (.46+.54*cap);
  float shape = field(vec3(p.x*1.34+wave*.48,p.z*.52,3.));
  color+=vec3(.68,.91,.81)*(edge*.03+curl*.26+wave*.024+foam*edge*.09);
  color+=vec3(.48,.76,.73)*shaft*(.054+1.54*glimmer+drip*.039*(1.-pool));
  color+=vec3(.67,.86,.87)*pool*((.26+.47*fresnel)*shape+foam*.13);
  gl_FragColor=vec4(shaftAir(color,p),1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}
