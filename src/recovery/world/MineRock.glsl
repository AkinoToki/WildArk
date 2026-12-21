uniform float grotto;
void main() {
  vec3 normal = normalize(n) * (gl_FrontFacing ? 1. : -1.);
  vec3 eye = normalize(cameraPosition-p);
  float large = field(p*vec3(.73,1.02,.62));
  float broken = field(p*2.7 + large*1.45);
  float scale = field(p * vec3(11.,16.,9.) + broken);
  float grit = field(p*52.);
  // Faults taper out across creases rather than contouring the whole wall.
  float layer = p.y*1.23 + p.x*.28 + p.z*.14 + large*.91 + broken*.26 + scale*.17;
  float bedding = smoothstep(.34,.76,field(p*vec3(.54,.83,.71)+7.1));
  float cleft = bedding*(1.-smoothstep(.01,.074,abs(fract(layer)-.5)));
  float detail = 1.-smoothstep(.018,.062,length(fwidth(p)));
  float relief = large*.20 + broken*.128 - cleft*.013 + scale*.029*detail;
  vec3 px=dFdx(p), py=dFdy(p);
  vec3 bx=cross(py,normal), by=cross(normal,px);
  float det=dot(px,bx);
  vec3 bump = normalize(abs(det)*normal - sign(det)*(dFdx(relief)*bx+dFdy(relief)*by));
  float weather = smoothstep(.18,.79,large*.54+broken*.33+scale*.19);
  float sheen = smoothstep(.32,.71,large+.25*scale-.18*grit);
  vec3 wetNormal = normalize(mix(normal,bump,.66));
  vec3 reflected = reflect(-eye,wetNormal);
  float grazing = pow(1.-clamp(abs(dot(wetNormal,eye)),0.,1.),4.);
  float fleck = smoothstep(.76,.99,grit);
  vec3 slate = mix(vec3(.024,.021,.021),vec3(.154,.119,.098),weather);
  vec3 ochre = mix(vec3(.038,.025,.019),vec3(.223,.151,.087),weather);
  vec3 stone = mix(slate,ochre,grotto)*(.57 + .31*scale + .39*grit)*(1.-.71*cleft);
  vec3 color;
  if (grotto < .5) {
    float portal = smoothstep(-15.,-4.,p.z);
    float falls = 1. - smoothstep(-27.,-20.,p.z);
    vec3 wash = vec3(.081,.119,.155) + vec3(.85,.91,.98)*portal;
    wash += vec3(.36,.61,.54)*falls*(.35+.65*max(-bump.z,0.));
    wash += lampLight(p,bump,eye,sheen);
    float deck = (p.z+4.)*.32727;
    float river = (1.-smoothstep(.3,1.61,abs(p.x-50.83))) * (1.-smoothstep(-1.4,1.1,p.y-deck));
    wash += vec3(.047,.36,.37)*river;
    float wetGlint = pow(max(dot(reflected,normalize(vec3(-.66,.54,-.39))),0.),10.);
    color = (stone*(1.-sheen*.18) + fleck*.026 + .021*grazing + wetGlint*sheen*.19)*wash;
    color *= .77 + .17 * large;
  } else {
    // Cool light wells between the quartz fans. Let the underlying stone
    // stay brown, with a thin white specular layer along the waterline.
    float margin = max(abs(p.x-53.)-4.1, -p.z-41.);
    float bed = 1.-smoothstep(-7.18,-6.48,p.y);
    float level = smoothstep(-7.22,-6.68,p.y);
    float shaft = 1.-smoothstep(-36.,-26.4,p.z);
    float canopy = smoothstep(-4.,-1.9,p.y);
    float caustic = field(vec3((p.x+.39*p.z)*.62,p.z*.82,1.)+.45*broken);
    vec3 source = normalize(vec3(-.41,.64,-.78));
    vec3 inside = normalize(vec3(53. - p.x,-5.7 - p.y,-36. - p.z));
    float key = max(dot(bump,source),0.);
    float bounce = smoothstep(-.12,.91,dot(bump,inside));
    float sparks = pow(max(dot(wetNormal,normalize(eye+source)),0.),17.);
    float rim = pow(max(dot(reflected,inside),0.),14.);
    float cove = 1.-smoothstep(.12,2.34,margin);
    vec3 gallery = vec3(.11,.101,.108) + vec3(.59,.48,.32)*bounce*(.46+.53*shaft);
    gallery += vec3(.59,.69,.61) * (key*.7+.22) * (1.-canopy*.83);
    vec3 lime = mix(stone*.61,vec3(.175,.168,.127)*(.63+.66*scale),smoothstep(.32,.86,caustic));
    stone = mix(stone,lime,bed);
    float damp = smoothstep(.13,.73,caustic*.51 + .64*sheen);
    color = stone*gallery*(.55+.64*scale);
    color += vec3(.82,.89,.75) * (sparks*(.037+.19*damp)+.032*fleck+rim*sheen*.13);
    color += vec3(.034,.073,.075)*grazing*(1.-canopy*.7);
    color *= mix(1.,.23+.66*cove,bed);
    float bounceBand = sin(1.61*p.x + p.z*.63 + .76*large);
    float pools = smoothstep(.02,.82,bounceBand + .29*caustic);
    color *= 1.-canopy*(.56-.27*caustic);
    color *= 1.-bed*(.46-.44*pools);
    color += vec3(.047,.071,.078)*bed*cove*(.18+.72*caustic)*shaft*pools;
    color += vec3(.071,.097,.089) * level * (1.-canopy)*shaft*max(0.,-bump.y);
  }
  gl_FragColor=vec4(shaftAir(color,p),1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}
