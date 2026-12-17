import * as THREE from 'three';
import { LAKE } from '../sandbox/LakePlan';
import { getBrushField } from './BrushField';
import { PaintedParts, cargoPaint, Finish } from './CargoCase';
import { reflectInLake } from './LakeReflection';

const ink = 0x1d2930, slate = 0x48606b, pearl = 0xe3e7de, saffron = 0xffb61e, copper = 0xb46e42;
const { hub, ring, tower, wheel } = LAKE;
const tau = Math.PI * 2;
const V = THREE.Vector3;
const smooth = THREE.MathUtils.smoothstep;

// The three indicator windows read in the same order from every side of
// the island. Each uses the same channel as its incoming tracer.
function housing(glass: PaintedParts) {
  const steel = new PaintedParts();
  for (const [width, height, bottom, color] of [
    [1.6,.13,0,ink], [1.49,.19,.13,slate], [1.18,.93,.32,ink],
    [1.43,.12,1.24,slate], [1.34,.43,1.36,ink], [1.45,.105,1.79,pearl],
  ]) steel.bevel([width,height,width],[0,bottom+height/2,0],color,.045);
  for (let face = 0; face < 4; face++) {
    glass.turn = steel.turn = face * tau/4;
    steel.bevel([.91,.78,.081],[0,.84,.615],pearl,.04,Finish.Enamel);
    steel.box([.88,.22,.021],[0,.59,.662],saffron);
    for (const side of [-1,1]) {
      steel.box([.43,.083,.02],[.15*side,.91,.67],ink,-.755*side);
      steel.bevel([.19,1.02,.21],[.593*side,.80,.59],slate,.042);
      steel.box([.16,.14,.08],[.585*side,1.56,.67],saffron);
      steel.cylinder(.04,.09,[.57*side,.24,.74],ink,Math.PI/2);
    }
    for (let i=0;i<3;i++) {
      const x = (i-1)*.33;
      steel.bevel([.29,.32,.084],[x,1.575,.667],slate,.025);
      glass.box([.187,.21,.046],[x,1.575,.704],0xffffff,0,i);
    }
    // Exposed copper cable returns to the plinth below the guard rail.
    const lead = new THREE.CatmullRomCurve3([
      new V(.41,1.25,.68),new V(.41,.83,.75),new V(.49,.48,.727),new V(.48,.31,.62),
    ]);
    steel.add(new THREE.TubeGeometry(lead,9,.042,6),[0,0,0],copper);
    steel.bevel([.205,.8,.29],[.586,2,.386],ink,.025);
    steel.bevel([.24,.38,.315],[.586,2.19,.386],pearl,.03,Finish.Enamel);
    steel.box([.19,.075,.321],[.586,2.29,.386],saffron);
  }
  steel.turn = 0;
  steel.cylinder(.59,.13,[0,1.96,0],ink);
  steel.cylinder(.55,.08,[0,2.057,0],copper);
  steel.cylinder(.44,.13,[0,2.13,0],slate);
  // Channel 3 belongs to the emitter. It wakes once all three inputs are live.
  glass.add(new THREE.CylinderGeometry(.395,.395,.045,16),[0,2.212,0],0xffffff,0,3);
  return steel;
}

// A faceted suspended lens, enclosed by two opposed arcs of a gimbal.
function lens() {
  const dial = new PaintedParts();
  const shape = new THREE.OctahedronGeometry(.38).scale(1,1.73,1);
  dial.add(shape,[0,0,0],0x85f6ff);
  for (let i=0;i<2;i++) {
    const arc = new THREE.TorusGeometry(.875,.067,6,26,2.52).rotateZ(.33+i*Math.PI);
    dial.add(arc,[0,0,0],i ? slate : pearl);
    const inside = new THREE.TorusGeometry(.78,.022,5,22,2.42).rotateZ(.38+i*Math.PI);
    dial.add(inside,[0,0,0],0x80faff);
    for (const side of [-1,1]) {
      const angle = i*Math.PI + .33 + (side>0 ? 2.50 : 0);
      dial.box([.13,.15,.17],[.875*Math.cos(angle),.875*Math.sin(angle),0],saffron,angle);
    }
  }
  const mat = new THREE.MeshStandardMaterial({vertexColors:true, roughness:.42, metalness:.19});
  const gain = { value: 0 };
  mat.customProgramCacheKey = () => 'lake-lens';
  mat.onBeforeCompile = shader => {
    shader.uniforms.uGain = gain;
    shader.fragmentShader = 'uniform float uGain;\n' + shader.fragmentShader.replace('#include <emissivemap_fragment>',`
      if (vColor.b > .85 && vColor.r < .44) {
        float face = .54 + .46*dot(normal,normalize(vec3(-1.,1.,1.)));
        totalEmissiveRadiance = vec3(.017,.82,1.56) * uGain * (.06 + face * face);
        diffuseColor.rgb *= .31 + .68*face;
      }`);
  };
  return { rotor: dial.mesh(mat), gain };
}

// One continuous path per station follows the water, runs up the quay and
// then over the deck. Longitudinal UV drives the inbound light pulses.
function conduits(glass: PaintedParts) {
  glass.turn = 0;
  [ring,wheel,tower].forEach((station,key) => {
    const dx = station.x - hub.x, dz = station.z - hub.z;
    const dir = new V(dx,0,dz).normalize();
    const edge = 3.5 / Math.max(Math.abs(dir.x),Math.abs(dir.z));
    const start = Math.hypot(dx,dz) - [ring.radius,.6,tower.width/2][key];
    const water = ring.y - hub.y + .123;
    const p = (r:number,h:number) => new V(dir.x*r,h,dir.z*r);
    const track = new THREE.CatmullRomCurve3([
      p(start,water),p(edge+.99,water),p(edge+.32,water+.08),p(edge+.13,-.18),
      p(edge-.12,.058),p(edge-.81,.049),p(.73,.047),
    ]);
    // Dark paint separates wires from windows. Keep path UVs intact.
    glass.add(new THREE.TubeGeometry(track,48,.042,5,false),[0,0,0],0x101010,0,key);
  });
}

function circuit(glass: PaintedParts, time: THREE.IUniform<number>, levels: THREE.IUniform<THREE.Vector3>) {
  return new THREE.Mesh(glass.merge(), new THREE.ShaderMaterial({
    uniforms:{ uTime:time, uLevels:levels },
    vertexShader:`
      uniform vec3 uLevels;
      attribute float paintFinish;
      attribute vec3 color;
      varying vec3 state;
      void main(){
        float level = paintFinish > 2.5 ? min(uLevels.x,min(uLevels.y,uLevels.z))
          : uLevels[int(min(paintFinish,2.))];
        state=vec3(level, uv.x, color.r);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      uniform float uTime;
      varying vec3 state;
      void main(){
        bool wire = state.z < .1;
        float on = state.x;
        if(wire && on < .01) discard;
        float packet = 1.-smoothstep(.01,.15,abs(fract(state.y*1.92-uTime*.92)-.5));
        float v = wire ? .27+packet*2.4 : 1.35;
        vec3 off = vec3(.43,.122,.012)*(.87+.13*sin(uTime*2.));
        vec3 lit = vec3(.065,1.23,1.5)*v + vec3(.7,.42,.14)*packet*float(wire);
        gl_FragColor=vec4(mix(off,lit,on),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
}

interface LakeLight {
  uTime: THREE.IUniform<number>;
  uRestored: THREE.IUniform<number>;
  uHaze: THREE.IUniform<THREE.Color>;
  uPigment: THREE.IUniform<THREE.Texture>;
}

// Two shallow, broken banks of mist. Clip to the vertical cylinder, so
// clearing the lake doesn't lift the mountain fog or wash the character.
function mist(light: LakeLight) {
  const banks = new PaintedParts();
  for (const radius of [6.05,11.2]) {
    banks.add(new THREE.CylinderGeometry(radius,radius,2.65,36,1,true).scale(1,1,1.15),
      [0,ring.y-hub.y+1.311,0],0xffffff);
  }
  const mat = new THREE.ShaderMaterial({
    uniforms:{...light}, transparent:true, depthWrite:false, side:THREE.DoubleSide, forceSinglePass:true,
    vertexShader:`
      varying vec3 basin;
      varying vec2 eye;
      void main(){
        basin = vec3(position.xz,uv.y);
        eye = cameraPosition.xz-(modelMatrix*vec4(position,1.)).xz;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      uniform float uTime, uRestored;
      uniform vec3 uHaze;
      uniform sampler2D uPigment;
      varying vec3 basin;
      varying vec2 eye;
      void main(){
        vec2 gust = basin.xy*.052 + vec2(-.015,.009)*uTime;
        vec2 up = vec2(.13,.17)*basin.z;
        float patchy = texture2D(uPigment,gust+up).r;
        float detail = texture2D(uPigment,gust*1.65+up*1.9).g;
        float h = basin.z - .13*patchy;
        float fog = 1.-smoothstep(.03,.34+.36*patchy,abs(h-.15-.1*detail));
        fog *= smoothstep(.0,.14,basin.z)*smoothstep(.19,.71,patchy+.1*detail);
        // The two faces meet at the grazing silhouette. Fade both with
        // the chord length through the ellipse, also fading at eye contact.
        vec2 n = normalize(basin.xy*vec2(1.,.756));
        fog *= smoothstep(.08,.64,abs(dot(n,eye))/max(3.,length(eye)));
        fog *= 1.-smoothstep(.0,.4,uRestored-.026*length(basin.xy));
        gl_FragColor = vec4(uHaze*1.28,.32*fog);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const result = new THREE.Mesh(banks.merge(),mat);
  result.renderOrder = 2;
  return result;
}

// A thin solid core and a soft envelope on a single cylindrical surface.
// The rising edge climbs ahead of the travelling clearance ring.
function dawn(light: LakeLight) {
  const parts = new PaintedParts();
  for (const width of [.092,.58]) {
    parts.add(new THREE.CylinderGeometry(width*1.54,width,38,20,1,true),[0,19,0],0xffffff);
  }
  parts.add(new THREE.RingGeometry(.865,1,96).rotateX(-Math.PI/2),[0,-1,0],0xffffff);
  const mat = new THREE.ShaderMaterial({
    uniforms:{...light}, transparent:true, depthWrite:false, blending:THREE.AdditiveBlending,
    vertexShader:`
      uniform float uRestored;
      varying vec4 band;
      void main(){
        vec3 p=position;
        if(position.y<0.){
          p.xz*=.18+20.*smoothstep(.06,.82,uRestored);
          p.y=-1.31;
          band=vec4(0.,0.,length(position.xz),1.);
        }else{
          float core=1.-step(.36,length(position.xz));
          p.y=p.y*smoothstep(0.,.39,uRestored)+2.23;
          vec3 eye=cameraPosition-(modelMatrix*vec4(p,1.)).xyz;
          band=vec4(uv.y,core,max(0.,dot(normalize(eye),normal)),0.);
        }
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }`,
    fragmentShader:`
      uniform float uTime,uRestored;
      varying vec4 band;
      void main(){
        float flash=1.-smoothstep(.18,.6,uRestored);
        float opacity;
        if(band.w>.5){
          float crest=1.-smoothstep(.003,.025,abs(band.z-.975));
          opacity=(.1+crest*.56)*(1.-smoothstep(.48,.82,uRestored));
        }else{
          float fade=1.-smoothstep(.13,1.,band.x);
          float drift=sin(44.*band.x-uTime*3.5);
          float column=mix(.19*pow(band.z,4.),.93*band.z,band.y);
          opacity=column*fade*(.9+.1*drift)*(.78+.68*flash);
        }
        vec3 tone=mix(vec3(.06,1.,1.48),vec3(1.,1.83,1.99),max(flash,band.y));
        gl_FragColor=vec4(tone,opacity*smoothstep(.01,.15,uRestored));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const beam = new THREE.Mesh(parts.merge(),mat);
  // Vertex expansion can move the ring far outside its rest bounds.
  beam.geometry.boundingSphere = new THREE.Sphere(new V(0,16,0),29);
  beam.renderOrder = 3;
  return beam;
}

export class LakeBeacon {
  readonly group = new THREE.Group();
  private readonly levels = { value: new V() };
  private readonly clock = { value: 0 };
  private readonly power = { value: 0 };
  private readonly crown = lens();
  private readonly banks: THREE.Mesh;
  private readonly light: THREE.Mesh;

  constructor(scene: THREE.Scene) {
    this.group.name = 'Lake beacon';
    this.group.position.set(hub.x,hub.y,hub.z);
    const glass = new PaintedParts();
    const base = housing(glass).mesh(cargoPaint());
    conduits(glass);
    const signal = circuit(glass,this.clock,this.levels);
    const light = { uTime:this.clock, uRestored:this.power, uPigment:{value:getBrushField()},
      uHaze:{value:scene.fog?.color ?? new THREE.Color(0x98bfd2)} };
    this.banks = mist(light);
    this.light = dawn(light);
    base.name = 'Beacon housing';
    signal.name = 'Beacon circuits';
    this.crown.rotor.name = 'Beacon lens';
    this.banks.name = 'Lake mist';
    this.light.name = 'Beacon pillar';
    this.group.add(base, signal, this.crown.rotor, this.light);
    reflectInLake(this.group);
    this.group.add(this.banks);
    scene.add(this.group);
    this.update(0,[0,0,0],0);
  }

  update(time: number, levels: readonly number[], restored: number) {
    this.clock.value = time;
    this.levels.value.set(levels[0],levels[1],levels[2]);
    this.power.value = restored;
    const ready = Math.min(levels[0],levels[1],levels[2]);
    const rise = smooth(restored,0,.45);
    const {rotor,gain} = this.crown;
    rotor.position.y = 3.17+.15*ready+.68*rise+.045*Math.sin(time*2.);
    rotor.rotation.set(-.11, .61+.14*Math.sin(time*.86)+tau*rise, -.16+.11*Math.cos(time*1.45));
    gain.value = .17+.38*(levels[0]+levels[1]+levels[2])/3+ready*(.72+.23*Math.sin(4*time))+rise;
    this.banks.visible = restored < .76;
    this.light.visible = restored > .01;
  }
}
