import * as THREE from 'three';

import { mineLamps, mineLight } from '../../visuals/MineLighting';
import rock from './MineRock.glsl?raw';
import canal from './MineWater.glsl?raw';
import quartz from './Quartz.glsl?raw';

const vertexShader = `
  #ifdef PRISM
    attribute vec4 spine;
    attribute vec3 growth;
    varying vec4 vein;
    varying vec3 axis;
  #endif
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
    #ifdef PRISM
      vein = spine;
      axis = growth;
    #endif
    vec4 mvPosition = modelViewMatrix * local;
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`;

export const noise = `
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
  ${mineLight}
  vec3 lampLight(vec3 p, vec3 n, vec3 eye, float wet) {
    vec3 light = vec3(.0);
    for(int i=0; i<bulbCount; i++) {
      vec3 d = minePositions[i]-p;
      float d2 = dot(d,d);
      vec3 l = d*inversesqrt(.001+d2);
      float nl = dot(n,l);
      float shine = pow(max(dot(n,normalize(eye+l)),0.),33.);
      float facing = .105 + .83*max(nl,0.);
      light += mineFalloff(i,d2)*(facing + (wet * 4. + .18)*shine);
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
  return mineMaterial(fragmentHeader + lampLight + rock,
    { ...mineLamps, grotto: { value: Number(grotto) } });
}

/** Instance pigments distinguish ironwork, worn treads and hazard paint. */
export function ironMaterial() {
  return mineMaterial(`
    ${fragmentHeader}
    ${lampLight}
    void main() {
      vec3 normal = normalize(n);
      float grain = field(p*21.);
      float rust = smoothstep(.70,.89,field(p*2.7)*.72+grain*.28);
      vec3 iron = pigment;
      #ifndef USE_INSTANCING_COLOR
        iron = vec3(.08,.07,.056);
      #endif
      vec3 base = mix(iron*(.65+.41*grain),vec3(.21,.057,.017),rust*.82);
      float deck = (p.z+4.)*.32727;
      if (normal.y>.89 && abs(p.y-deck)<.09) {
        // Crosswise slip strips, worn brass at the bolted ends and two
        // broad dark tracks. The ribs fade before they become subpixel.
        float lane = abs(p.x-53.55);
        float strip = 1.-smoothstep(.008,.024,abs(fract(st.y*2.)-.42));
        float tread = strip * (1.-smoothstep(.02,.18,fwidth(st.y)));
        float worn = smoothstep(.15,.41,abs(lane-.61)+.16*grain);
        base *= (.55+.33*worn)*(.69+.43*smoothstep(.01,.073,min(st.y,1.-st.y)))+tread*.47;
        float verge = smoothstep(1.27,1.29,lane)*(1.-smoothstep(1.36,1.37,lane));
        base = mix(base,vec3(.42,.22,.063),verge*smoothstep(.27,.76,grain)*.86);
      }
      vec3 view = normalize(cameraPosition-p);
      float patina = smoothstep(.32,.71,grain*.28+field(p*.81)*.64+rust*.2);
      vec3 fill = vec3(.104,.153,.169) + lampLight(p,normal,view,patina);
      fill += vec3(.63,.59,.48)*smoothstep(-11.,-3.,p.z);
      float edge=pow(1.-clamp(dot(normal,view),0.,1.),3.);
      vec3 color=base*fill + fill*edge*.033;
      float glint=pow(max(dot(normal,normalize(view+vec3(.04,.65,-.76))),0.),30.);
      float spill = 1.-smoothstep(-26.,-13.,p.z);
      color += glint*vec3(.25,.39,.34)*(.31+grain*patina);
      color += vec3(.075,.148,.148)*spill*(.077+.82*edge);
      color += smoothstep(.79,.87,grain)*.031*fill;
      gl_FragColor=vec4(shaftAir(color,p),1.);
      ${fragmentOutput}
    }
  `, mineLamps);
}

/** The meandering canal and north pool share one current and reflection model. */
export function canalMaterial() {
  return mineMaterial(fragmentHeader + mineLight + canal, { ...mineLamps, seconds: { value: 0 } });
}

export function quartzMaterial() {
  const material = mineMaterial(fragmentHeader + mineLight + quartz);
  material.vertexColors = true;
  material.defines.PRISM = 1;
  return material;
}

/** Oxidized copper and iron have different hues at both the host and the cut. */
export function oreMaterial(copper: boolean, exposed = false) {
  return mineMaterial(`
    ${fragmentHeader}
    ${mineLight}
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
      tint *= .21 + .79 * smoothstep(-7.25,-6.32,p.y);
      tint += vec3(.38,.54,.55)*rim*max(face.y+.16,0.)*.77;
      gl_FragColor=vec4(shaftAir(tint,p),1.);
      ${fragmentOutput}
    }
  `, { copper: { value: Number(copper) }, exposed: { value: Number(exposed) } });
}
