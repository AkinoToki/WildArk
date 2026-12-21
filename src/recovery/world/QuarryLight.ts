import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { modelUrl } from '../../core/ModelAsset';
import {noise} from './MineMaterials';
import excavator from '../../assets/environment/deep-mine/Excavator.glb?url';

// Light from the ceiling fracture and scattered blue light from the sump.
// Keep the shaft independent of day/night and of the outdoor shadow map.
const rockLight = `
  vec3 qn = inverseTransformDirection(normal,viewMatrix);
  vec3 qp = vQuarry;
  vec3 eye = normalize(cameraPosition-qp);
  float up = max(0., dot(qn,normalize(vec3(-.48,1.,-.59))));
  float rim = max(0., dot(qn,normalize(vec3(.68,.27,-.42))));
  float edge = pow(1.-max(0.,dot(eye,qn)),4.);
  float sky = smoothstep(76.,102.,qp.x);
  float pool = 1.-smoothstep(-34.,-16.,qp.y);
  vec2 shaft = qp.xz - vec2(104.-.38*qp.y,-22.-.41*qp.y);
  float hole = exp(-dot(shaft,shaft)*.0035);

  float tungsten = 0.;
  // Warm work lights run at deck height, away from the open water.
  vec3 ql = vec3(qp.x < 76. ? 71. : qp.x<90.? 84.:96.,qp.y< -17.? -20. : -10.,floor((qp.z+5.)/9.)*9.-1.);
  vec3 deltaQ = ql - qp;
  tungsten = 7.8/(3.+dot(deltaQ,deltaQ))*(1.-sky)*(.34+.66*max(0.,dot(qn,normalize(deltaQ))));
  vec3 base = diffuseColor.rgb;
  float grain = fract(sin(dot(floor(qp*61.),vec3(14.37,73.1,9.13)))*4024.1);
  float wash = sin(qp.x*.98-qp.z*.53+sin(qp.y*.6))*sin(qp.y*2.7+qp.z*.4+qp.x*.31);
  float farRock=max(smoothstep(119.,125.,qp.x),smoothstep(24.,28.,abs(qp.z+12.)));
  // The new eastern plant sits beyond the old rock face. Keep its plate
  // floors and painted panels legible under the pendant work lights.
  float plant = smoothstep(129.,134.,qp.x);
  farRock *= 1.-plant*.88;
  vec3 task = vec3(floor((qp.x-1.)/5.+.5)*5.+1.,qp.z< -30.? -8.2 : qp.z>7.? -23.3 : -16.6,
      qp.z< -30.? -37.5 : qp.z>7.? 12. : -12.);
  vec3 throwQ = task-qp;
  tungsten += plant*12./(6.+dot(throwQ,throwQ))*(.48+.52*max(0.,dot(qn,normalize(throwQ))));
  float strata = field(qp*vec3(.69,1.17,.52));
  float grit = field(qp*4.1+strata);
  float stratum = qp.y*1.27-qp.z*.04+sin(qp.x*.38+qp.y*.7)*.36 + strata*.74 + grit*.25;
  float ledge = smoothstep(.07,.18,fract(stratum+wash*.08));
  float mottled = (strata-.5)*.77+(grit-.5)*.46;
  float weathered = .76+.23*ledge+mottled;
  float lightLeak = (.65+strata*.56)*(.88+.13*sin(qp.z*.25+qp.y*.26));
  base *= (.93+.11*grain+.048*wash)*mix(1.,weathered*lightLeak,farRock);
  float seams = min(abs(fract(.44*qp.x)-.5),abs(fract(.44*qp.z)-.5));
  float deck = step(.93,qn.y)*max(1.-smoothstep(98.,102.,qp.x),plant);
  base *= mix(1.,.54+.36*smoothstep(.0,.009+fwidth(seams),seams),deck);
  vec3 ambientQ = vec3(.056,.058,.057)*plant + vec3(.116,.185,.25) + vec3(.09,.16,.2)*pool*(1.-qn.y);
  ambientQ*=mix(1.,.49+.71*strata,farRock);
  vec3 keyQ = vec3(1.15,1.28,1.35)*up*(.34+sky*(.34+1.77*hole));
  vec3 specQ = vec3(.22,.42,.48)*rim*(.35+edge)*sky;
  vec3 litQ = base*(ambientQ+keyQ+.6*rim+vec3(1.,.45,.14)*tungsten);
  litQ += specQ*.14 + edge*.014 + vec3(.22,.12,.035)*tungsten*.16;
  float dQ = max(0.,distance(cameraPosition,qp)-3.);
  vec3 haze = mix(vec3(.021,.058,.083),vec3(.196,.317,.362),hole*.72+.26*pool);
  float fogQ = 1.-exp(-dQ*dQ*.00037);
  outgoingLight = mix(litQ,haze,fogQ*.87);
`;

export function quarryLight(m=new T.MeshStandardMaterial({vertexColors:true}),machine=false) {
  m.fog=false;
  m.customProgramCacheKey=()=>machine?'mine-R2':'mine-stone';
  m.onBeforeCompile=s=>{
    s.vertexShader='varying vec3 vQuarry;\n'+s.vertexShader.replace('#include <project_vertex>',
      '#include <project_vertex>\n vQuarry=(modelMatrix*vec4(transformed,1.)).xyz;');
    s.fragmentShader='varying vec3 vQuarry;\n'+noise+s.fragmentShader.replace('#include <opaque_fragment>',
      rockLight.replace('vec3 base = diffuseColor.rgb;',machine ?
        'vec3 base=diffuseColor.rgb*1.24;':'vec3 base=diffuseColor.rgb;')
        .replace('fogQ*.87',machine?'fogQ*.43':'fogQ*.87')+'\n#include <opaque_fragment>');
  };
  return m;
}

let model:Promise<T.Group> | undefined;
export function prepareExcavator() {
  return model??=(async()=>{
    const {scene}=await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(await modelUrl(excavator));
    scene.traverse(node=>{
      if (node instanceof T.Mesh) {
        quarryLight(node.material,true);
        node.castShadow=node.receiveShadow=false;
      }
    });
    scene.name='04 · 停机的斗轮采掘机';
    // Local X runs from buckets to ballast. Local +Z faces the visitors.
    scene.rotation.y=-Math.PI/2;
    scene.position.set(114.5,-34.8,-5.35);
    return scene;
  })().catch(e=>{model=undefined;throw e;});
}

const wetVertex=`
  varying vec3 p;
  void main() {
    p=(modelMatrix*vec4(position,1.)).xyz;
    gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
  }`;

export function pitWater(time:T.IUniform<number>) {
  const material=new T.ShaderMaterial({
    uniforms:{clock:time},vertexShader:wetVertex,
    fragmentShader:`
    varying vec3 p; uniform float clock;
    void main(){
      vec3 dir=normalize(p-cameraPosition);
      float t=clock*.42;
      float a=sin(4.3*p.z+1.8*sin(2.*p.x+t)+t);
      float b=sin(p.z*13.+.7*sin(p.z*21.+p.x*6.)+p.x*3.2-t*1.73);
      float c=sin(12.*p.x-2.3*p.z+t+.87*a);
      vec2 ripple=vec2(a+.2*c,b+c);
      vec2 q=p.xz+.11*ripple;
      vec3 refl=reflect(dir,normalize(vec3(.023*ripple.x,1.,.024*ripple.y)));
      float silk=pow(max(0.,dot(refl,normalize(vec3(.77,.45,-.33)))),18.);
      vec3 jade=mix(vec3(.009,.075,.096),vec3(.016,.132,.148),smoothstep(-1.1,2.,sin(q.x*.31+q.y*.08)+a*.24+c*.13));
      vec3 water=mix(jade,vec3(.15,.29,.33),silk)*(.9+.02*b+.016*c);
      vec2 tower=abs(q+refl.xz*max(0.,(114.5-q.x)/max(.04,refl.x))-vec2(114.5,-5.35));
      water*=1.-.58*(1.-smoothstep(2.6,4.,tower.y))*step(q.x,114.5);
      water+=vec3(.08,.135,.18)*pow(max(0.,.5+.2*c+.24*b+.06*a),15.)*(.6+silk);
      gl_FragColor=vec4(water,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`
  });
  const sheet=new T.Mesh(new T.PlaneGeometry(53,64).rotateX(-Math.PI/2),material);
  sheet.position.set(104,-33.55,-12);sheet.name='04 · 沉水区';
  return sheet;
}

// A translucent sheet of suspended moisture at each break in the roof.
export function lightShafts(time:T.IUniform<number>) {
  const m=new T.ShaderMaterial({uniforms:{clock:time},vertexShader:wetVertex,transparent:true,
    side:T.DoubleSide,depthWrite:false,blending:T.AdditiveBlending,
    fragmentShader:`varying vec3 p;uniform float clock;
    void main(){
      float h=clamp((-p.y-1.)/33.,0.,1.);
      float u=(p.z+25.-h*14.)/(.7+h*.6);
      float v=sin(.13*clock+u*.5)+sin(u*1.74+.11*clock);
      float strip=exp(-.019*u*u)*(.68+.12*v+.07*sin(u*3.7));
      gl_FragColor=vec4(.55,.83,.91,.27*strip*(1.-smoothstep(.1,1.,h)));
    }`});
  const plane=new T.Mesh(new T.PlaneGeometry(56,32).rotateY(Math.PI/2),m);
  plane.position.set(105,-17.7,-19);
  return plane;
}
