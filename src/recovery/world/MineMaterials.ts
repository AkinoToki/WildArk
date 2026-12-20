import * as THREE from 'three';

// One set of world-space positions drives both the suspended fixtures and
// their falloff on steel, water and rock. No lights are added to the scene.
export const workLights = [
  new THREE.Vector3(51.35, -.25, -9.8),
  new THREE.Vector3(51.3, -1.25, -15.7),
  new THREE.Vector3(51.15, -2.24, -20.9),
  new THREE.Vector3(51.35, -3.85, -25.3),
];

const vertexShader = `
  varying vec3 p, n, pigment;
  varying vec2 st;
  #include <fog_pars_vertex>
  void main() {
    vec4 local = vec4(position, 1.);
    vec3 localNormal = normal;
    pigment = vec3(1.);
    #ifdef USE_INSTANCING
      local = instanceMatrix * local;
      mat3 basis = mat3(instanceMatrix);
      localNormal /= vec3(dot(basis[0], basis[0]), dot(basis[1], basis[1]), dot(basis[2], basis[2]));
      localNormal = basis * localNormal;
    #endif
    #ifdef USE_COLOR
      pigment = color;
    #endif
    #ifdef USE_INSTANCING_COLOR
      pigment = instanceColor;
    #endif
    p = (modelMatrix * local).xyz;
    n = normalize(mat3(modelMatrix) * localNormal);
    st = uv;
    vec4 mvPosition = modelViewMatrix * local;
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`;

const noise = `
  float hash(vec3 p) {
    p = fract(p * vec3(.1031,.11369,.13787));
    p += dot(p, p.yzx + 19.19);
    return fract((p.x + p.y) * p.z);
  }
  float field(vec3 p) {
    vec3 i = floor(p), f = fract(p);
    f = f*f*(3.-2.*f);
    return mix(
      mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),
      mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),
      f.z);
  }
`;

const lampLight = `
  uniform vec3 lamps[4];
  vec3 lampLight(vec3 p, vec3 n) {
    vec3 light = vec3(0.);
    for(int i=0; i<4; i++) {
      vec3 d = lamps[i]-p;
      float dist2 = dot(d,d);
      float facing = .30+.70*max(dot(n,normalize(d)),0.);
      float shade = mix(.35,1.,smoothstep(-.4,.6,d.y));
      light += vec3(1.50,.76,.34) * facing * shade * exp(-dist2*.115);
    }
    return light;
  }
`;

const fragmentHeader = `
  varying vec3 p, n, pigment;
  varying vec2 st;
  #include <fog_pars_fragment>
  ${noise}
`;

const fragmentOutput = `
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
`;

function mineMaterial(fragmentShader: string, uniforms: Record<string, THREE.IUniform> = {}) {
  return new THREE.ShaderMaterial({
    fog: true,
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), ...uniforms },
    vertexShader,
    fragmentShader,
  });
}

/** Dark canal rock and ochre grotto share a continuous mineral grain. */
export function rockMaterial(grotto: boolean) {
  return mineMaterial(`
    ${fragmentHeader}
    ${lampLight}
    uniform float grotto;
    void main() {
      vec3 worldNormal = normalize(n) * (gl_FrontFacing ? 1. : -1.);
      float large = field(p*.62);
      float broken = field(p*2.12 + large*.95);
      float grit = field(p*23.);
      // Discontinuous beds of rock with a damp falloff at the edges of the floor.
      float layer = p.y*1.41+p.x*.23+p.z*.14+large*1.64+broken*.59;
      float bedding = smoothstep(.25,.67,field(p*vec3(.44,.68,.33)+7.1));
      float cleft = bedding*(1.-smoothstep(.003,.074,abs(fract(layer)-.5)));
      // Derivatives of sub-pixel grit give 2x2 sparkles on the floor.
      // Keep high frequencies in albedo, shape wet reflections with broad facets.
      float relief = broken*.108 + large*.19 - cleft*.019;
      vec3 px=dFdx(p), py=dFdy(p);
      vec3 bx=cross(py,worldNormal), by=cross(worldNormal,px);
      float det=dot(px,bx);
      vec3 bumped = normalize(abs(det)*worldNormal - sign(det)*(dFdx(relief)*bx+dFdy(relief)*by));
      float weathering = smoothstep(.20,.75,large*.63+broken*.37);
      vec3 slate = mix(vec3(.023,.020,.017),vec3(.13,.095,.066),weathering);
      vec3 ochre = mix(vec3(.046,.030,.021),vec3(.235,.146,.084),weathering);
      vec3 stone = mix(slate,ochre,grotto) * (1.-.64*cleft) * (.72 + grit*.48);
      vec3 view = normalize(cameraPosition-p);
      float mineral = smoothstep(.75,.91,field(p*60.))*.17;
      float grazing = pow(1.-clamp(abs(dot(worldNormal,view)),0.,1.),3.);
      vec3 wash = vec3(.14,.19,.205) + lampLight(p,bumped);
      vec3 uplight = mix(vec3(.025,.12,.115),vec3(.10,.23,.27),grotto);
      wash += uplight*(.4+.6*max(-bumped.y,0.));
      if(grotto>.5) {
        vec3 key=normalize(vec3(.38,.67,-.53));
        wash += vec3(.72,.55,.40)*(.6+.4*max(dot(bumped,key),0.));
      }
      if(grotto<.5) wash+=vec3(.53,.48,.38)*smoothstep(-10.,-3.,p.z);
      float wet = smoothstep(.32,.76,large+.2*broken-.11*grit);
      vec3 reflected = reflect(-view, bumped);
      float edgelight = pow(max(dot(reflected,normalize(vec3(-.5,.6,-.72))),0.),12.);
      float floorMask = grotto * (1.-smoothstep(-7.12,-6.6,p.y));
      float side = smoothstep(2.1,6.9,abs(p.x-53.));
      vec3 color=stone*wash + (.027*grazing+mineral*.19)*wash;
      color *= 1.-.21*wet;
      color += (.06+wet*.47)*vec3(.37,.42,.42)*edgelight*wash;
      float caustic=field(vec3(.49*p.x,.47*p.z,.69*p.y)+broken*.21);
      color = mix(color,color*vec3(.60,.79,.83)+vec3(.047,.056,.047)*caustic, floorMask*.8);
      color += floorMask*vec3(.11,.16,.16)*smoothstep(.40,.78,caustic)*(1.-side);
      color *= 1.-side*floorMask*.47;
      color += (1.-grotto)*vec3(.045,.085,.091)*smoothstep(3.,17.,length(p-cameraPosition));
      gl_FragColor=vec4(color,1.);
      ${fragmentOutput}
    }
  `, { lamps: { value: workLights }, grotto: { value: Number(grotto) } });
}

/** Instance pigments distinguish ironwork, worn treads and hazard paint. */
export function ironMaterial() {
  return mineMaterial(`
    ${fragmentHeader}
    ${lampLight}
    void main() {
      vec3 normal = normalize(n);
      float grain = field(p*33.);
      float rust = smoothstep(.70,.89,field(p*2.7)*.72+grain*.28);
      vec3 iron = pigment;
      #ifndef USE_INSTANCING_COLOR
        iron = vec3(.08,.07,.056);
      #endif
      vec3 base = mix(iron*(.73+.44*grain),vec3(.15,.070,.026),rust*.65);
      vec3 fill = vec3(.37,.43,.46) + lampLight(p,normal);
      fill += vec3(.63,.59,.48)*smoothstep(-11.,-3.,p.z);
      vec3 view = normalize(cameraPosition-p);
      float edge=pow(1.-max(dot(normal,view),0.),3.);
      vec3 color=base*fill + fill*edge*.033;
      float glint=pow(max(dot(normal,normalize(view+vec3(.04,.65,-.76))),0.),30.);
      color+=glint*vec3(.21,.29,.3)*(.45+.55*grain);
      color+=vec3(.016,.056,.066)*smoothstep(3.,15.,length(cameraPosition-p));
      gl_FragColor=vec4(color,1.);
      ${fragmentOutput}
    }
  `, { lamps: { value: workLights } });
}

/** The meandering canal and north pool share one current and reflection model. */
export function canalMaterial() {
  return mineMaterial(`
    ${fragmentHeader}
    ${lampLight}
    uniform float seconds;
    void main() {
      vec3 v = normalize(cameraPosition-p);
      float current = seconds*.88;
      vec3 wide = vec3(p.x*3.1, (p.z+current)*.78, 2.);
      float wave = field(wide);
      float cap = field(vec3(p.x*7.+wave*.8,(p.z+current*1.56)*3.8,5.));
      float crossWave = sin(p.z*19.+p.x*6.+seconds*8.+wave*7.);
      float broken = smoothstep(.39,.77,.66*cap+.22*wave+.12*crossWave);
      float channel = sqrt(max(0.,1.-st.x*st.x));
      float bank = (1.-smoothstep(.025,.25,channel)) * broken;
      float fresnel = pow(1.-clamp(v.y,0.,1.),3.);
      vec3 color = mix(vec3(.010,.078,.065),vec3(.025,.265,.206),wave*channel);
      color *= .79+.21*cap;
      color += vec3(.025,.11,.12)*fresnel;
      color += vec3(.21,.43,.32)*bank*.28;
      vec3 normal = normalize(vec3((cap-.5)*.23,1.,crossWave*.15+(wave-.5)*.45));
      vec3 reflected = reflect(-v,normal);
      for(int i=0;i<4;i++) {
        vec3 toward = lamps[i]-p;
        float nearLamp = exp(-dot(toward,toward)*.105);
        float lobe = pow(max(0.,dot(reflected,normalize(toward))),22.);
        float offset = p.x-lamps[i].x+(wave-.5)*.80;
        float stripe = exp(-offset*offset*2.6);
        color += vec3(1.40,.73,.31) * nearLamp * (lobe*.65+stripe*broken*.61);
      }
      float pool = 1.-smoothstep(-42.,-39.,p.z);
      float silver = smoothstep(.58,.90,broken)*pow(max(0.,dot(reflected,normalize(vec3(-.4,1.,.32)))),12.);
      color+=vec3(.53,.8,.81)*silver*(.18+.46*pool);
      gl_FragColor=vec4(color,1.);
      ${fragmentOutput}
    }
  `, { lamps: { value: workLights }, seconds: { value: 0 } });
}

/** Facet UVs control the bright edges and growth bands inside each crystal. */
export function quartzMaterial() {
  const material = mineMaterial(`
    ${fragmentHeader}
    void main() {
      vec3 normal = normalize(n), view = normalize(cameraPosition-p);
      vec3 key = normalize(vec3(-.45,.77,.40));
      vec3 rimLight = normalize(vec3(.76,.28,-.59));
      float tilt=clamp(dot(normal,view),0.,1.);
      float rim=pow(1.-tilt,3.);
      float broad=field(p*1.7);
      float fogBank=field(p*.86+vec3(.0,st.y*4.,0.));
      float inclusion=field(p*12.+vec3(st.x*6.,st.y*17.,0.));
      float sheets=st.y*(11.+pigment.r*4.) + broad*1.2 + st.x*.29;
      float plane=1.-smoothstep(.015,.14,abs(fract(sheets)-.5));
      float cloud=smoothstep(.24,.81,broad*.35+fogBank*.45+inclusion*.20);
      float waterline=1.-smoothstep(.025,.11,min(st.x,1.-st.x));
      float rough=field(p*48.);
      vec3 pale=vec3(.76,.75,.67)*pigment;
      vec3 blue=vec3(.13,.23,.25);
      float facet=.51+.66*max(dot(normal,key),0.)+.27*max(dot(normal,rimLight),0.);
      vec3 ray = refract(-view,normal,.675);
      // One interior sample at a virtual back facet, independent of screen captures or GI.
      vec3 inner=p+ray*(.56+.32*tilt);
      float core=field(inner*vec3(2.4,.67,2.4)+vec3(.1,.3,2.3));
      vec3 color=mix(blue,pale,cloud*.69+.12+.15*plane)*facet;
      color+=vec3(.25,.32,.32)*rim*.54;
      color+=vec3(.49,.49,.42)*waterline*(.15+.29*rough);
      color+=vec3(.49,.54,.47)*smoothstep(.27,.78,core*.59+cloud*.27+st.y*.28);
      color+=vec3(.35,.33,.26)*smoothstep(.78,.99,st.y);
      color *= .29+.71*smoothstep(-7.34,-5.67,p.y+cloud*.38);
      color += vec3(.13,.19,.2)*pow(1.-tilt,2.)*smoothstep(.1,.4,st.y);
      float polish=pow(max(dot(normal,normalize(view+key)),0.),44.);
      float glints=smoothstep(.74,.95,rough)*(.20+.65*polish);
      color+=vec3(.86,.91,.88)*(polish*.49+glints*.49);
      gl_FragColor=vec4(color,1.);
      ${fragmentOutput}
    }
  `);
  material.vertexColors = true;
  return material;
}

/** Oxidized copper and iron have different hues at both the host and the cut. */
export function oreMaterial(copper: boolean, exposed = false) {
  return mineMaterial(`
    ${fragmentHeader}
    uniform float copper, exposed;
    void main() {
      vec3 face = normalize(n);
      vec3 eye = normalize(cameraPosition - p);
      float plate = field(p*3.4);
      float fleck = field(p*27.);
      float fracture = field(p*vec3(3.1,4.9,3.4)+plate*.93);
      float band = smoothstep(.26,.71,fracture*.62 + plate*.40 + .10*sin(p.y*7.+p.x*2.4 + fleck));
      float lode = smoothstep(.66,.91,band+.38*fleck-.32*plate);
      float grain = field(p*49. + face*1.4);
      vec3 gangue = vec3(.045,.038,.039) * (.46 + plate + grain*.5);
      vec3 oxide = mix(vec3(.53,.076,.026),vec3(.012,.39,.33),copper);
      vec3 cut = mix(vec3(.93,.39,.105),vec3(.18,.91,.73),copper);
      vec3 normal = normalize(face + (field(floor(p*18.))-.5)*vec3(.35,.24,.42));
      vec3 lamp = normalize(vec3(-.28,.86,.4));
      float gloss = pow(max(0., dot(normal,normalize(lamp + eye))),20.);
      float rim = pow(1.-clamp(dot(eye,face),0.,1.), 3.);
      float shine = smoothstep(.61,.81,grain)*(.32+gloss);
      vec3 vein = mix(oxide,cut,clamp(plate*.62+grain*.35,0.,1.));
      vec3 tint = mix(gangue, vein, mix(lode,.63+.28*lode, exposed));
      tint *= .43+.49*max(dot(face,lamp),0.)+.12*grain;
      tint += cut*(shine+rim*.21+gloss*.63)*(.08+lode+exposed*.54);
      tint *= .33 + .67 * smoothstep(-7.25,-6.32,p.y);
      gl_FragColor=vec4(tint,1.);
      ${fragmentOutput}
    }
  `, { copper: { value: Number(copper) }, exposed: { value: Number(exposed) } });
}
