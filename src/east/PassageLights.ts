import * as T from 'three';
import { PaintedParts, cargoPaint } from '../visuals/CargoCase';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import { ferryFrame } from './DryDock';
import { stations, windRing, type WhaleTrail } from './WhaleTrail';

const charcoal=0x28363b,cream=0xece6cc,brass=0xaf814d;
const paint=[0xca5439,0xe6ac31,0x3282ab];
const glow=[0xff6928,0xffc536,0x55deff];

export function instruments(physics:PhysicsWorld) {
  const mount=(i:0|2)=>{
    const {x,y,z,name}=stations[i];
    return physics.addStaticBox(new T.Vector3(x,y+.8,z),new T.Vector3(.62,.8,.62),new T.Group(),
      name, i===0 ? ['Flammable'] : ['Freezable','Mechanical']);
  };
  return {burner:mount(0),cooler:mount(2)};
}

function lantern(parts:PaintedParts,i:0|2) {
  // The ceramic collars protect a red stove or a bank of blue cooling fins.
  const cold=i===2;
  parts.cylinder(.73,.2,[0,.1,0],charcoal);
  parts.cylinder(.59,.94,[0,.7,0],paint[i]);
  parts.cylinder(.63,.08,[0,.38,0],cream);
  parts.cylinder(.44,.88,[0,1.14,0],charcoal);
  for(let j=0;j<8;j++){
    parts.turn=j*Math.PI/4;
    parts.bevel([.11,1.23,.13],[0,.88,.54],j%2===0?cream:charcoal,.027);
    parts.box([.22,.11,.05],[0,.82,.57],cream,.28);
    parts.cylinder(.035,.04,[0,1.52,.55],brass);
  }
  parts.turn=0;
  parts.cylinder(.67,.12,[0,1.41,0],charcoal);
  parts.cylinder(.6,.05,[0,1.5,0],brass);
  if(cold){
    parts.cylinder(.38,.23,[0,1.68,0],paint[i]);
    for(let j=0;j<5;j++) parts.cylinder(.49,.05,[0,.98+j*.17,0],cream);
    parts.cylinder(.29,.062,[0,1.84,0],charcoal);
  } else {
    for(let j=0;j<6;j++){
      parts.turn=j*Math.PI/3;
      parts.box([.08,.14,.28],[0,1.58,.36],charcoal);
    }
    parts.turn=0;
  }
}

function windVane(parts:PaintedParts) {
  for(let i=0;i<12;i++){
    parts.turn=i*Math.PI/6;
    parts.bevel([.66,.115,.21],[0,.087,windRing.radius],i%3===0?paint[1]:cream,.048);
    parts.box([.58,.04,.115],[0,.155,windRing.radius],charcoal);
    if(i%3)continue;
    for(const s of [-1,1]){
      parts.add(new T.BoxGeometry(.48,.03,.108).rotateY(-s*.6),[s*.19,.075,1.55],cream);
    }
  }
  parts.turn=0;
}

// Cast light back through the same inclined bridge and salon windows as the
// grounded hull. Match its coordinate frame so no light floats off the wreck.
function cabin(group:T.Group) {
  const lit=new PaintedParts();
  for(const side of [-1,1]){
    for(let k=-2;k<=2;k++){
      const tint=(k+side)%3===0?0xa07148:0xffca80;
      lit.box([.865,1.15,.028],[k,1.61,-4.72+1.748*side],tint);
      lit.box([.88,.038,.035],[k,1.81,-4.72+1.772*side],0x553932);
    }
    for(let k=-1;k<=1;k++){
      lit.box([.035,1.13,.926],[2.51*side,1.61,-4.72+k*1.14],k===0?0xfcce81:0xb5744e);
    }
    for(let k=0;k<7;k++){
      if(k===2 || k===5)continue;
      lit.box([.018,k===0?.42:1.19,1.19],[3.776*side,-1.04,-5+9.95*(k+.5)/7],k%2?0x99694b:0xd5a46a);
    }
    for(let k=0;k<6;k++) lit.box([.07,.03,.26],[side*3.18,.04,k*1.64-3.28],0x73e3dc);
  }
  lit.add(new T.SphereGeometry(.205,8,6),[0,5.45,-4.3],0xff9156);
  const light=new T.MeshBasicMaterial({vertexColors:true});
  const windows=new T.Mesh(lit.merge(),light);
  windows.position.copy(ferryFrame.origin).sub(group.parent!.position);
  windows.quaternion.copy(ferryFrame.list);
  group.add(windows);
  return light;
}

// Fading local pools share one unlit batch per site. A handheld lens can
// see the tiny signal from either side without adding a single point light.
function signal(group:T.Group,i:number) {
  const sparks=new PaintedParts(), pools=new PaintedParts();
  const add=(x:number,y:number,z:number,r:number,drop:number)=>{
    sparks.add(new T.SphereGeometry(r,10,6).scale(1,.6,1),[x,y,z],0xffffff);
    if(drop>0) pools.add(new T.PlaneGeometry(drop,drop).rotateX(-Math.PI/2),[x,.066,z],0xffffff);
  };
  if(i===0) {
    add(-20.35,5.023,5.60,.365,6.8);
    add(8.65,5.023,-1.21,.365,7);
    for(const side of [-1,1]) for(let j=0;j<12;j++) {
      const x=-17+j*3.25,z=2.8+side*2.5;
      add(x,.115,z,.078,1.45);
    }
  } else if(i===1) {
    // The near survey arch faces the road with a 0.19 radian yaw.
    for(let k=0;k<36;k++){
      if([4,11,12,18,21,22,23,30,31].includes(k))continue;
      const u=13.7*Math.cos(k*Math.PI/18),v=13.7*Math.sin(k*Math.PI/18);
      add(-3+u*Math.cos(.19)+.28,7+v,-32-u*Math.sin(.19)-v*.18+1.4,.25,0);
    }
  } else {
    for(let k=0;k<12;k++){
      for(const s of [-1,1])add(-21+k*3.8,3.18,s>0?12.03:-20.01,.185,0);
    }
  }
  const light=new T.MeshBasicMaterial({color:glow[i]});
  const lit=new T.Mesh(sparks.merge(),light);
  group.add(lit);
  if(i===0) {
    const pool=new T.Mesh(pools.merge(),new T.ShaderMaterial({
      uniforms:{lamp:{value:light.color}}, transparent:true,depthWrite:false,blending:T.AdditiveBlending,
      vertexShader:`varying vec2 st;
      void main(){st=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader:`varying vec2 st;uniform vec3 lamp;
        void main(){float a=max(0.,1.-dot(st,st));gl_FragColor=vec4(lamp,.092*a*a*a);}`,
    }));
    group.add(pool);
  }
  return light;
}

export function passageLights(parent:T.Group) {
  const metal=cargoPaint();
  const sites=stations.map((s,i)=>{
    const group=new T.Group();
    group.name=s.name;
    group.position.set(s.x,s.y,s.z);
    const parts=new PaintedParts();
    if(i===1) windVane(parts);
    else lantern(parts,i===0?0:2);
    group.add(parts.mesh(metal));
    const bands=new PaintedParts();
    const top=i===1?windRing.y-s.y:1.56;
    const radius=i===1?windRing.radius:.5;
    const tube=(r:number,y:number,t:number,a=2*Math.PI,offset=0)=>{
      bands.add(new T.TorusGeometry(r,t,6,54,a).rotateZ(offset).rotateX(-Math.PI/2),[0,y,0],0xffffff);
    };
    tube(radius,top,.032);
    if(i===1) tube(radius,.095,.026);
    else tube(.61,.46,.035);
    for(let j=0;j<3;j++) tube(radius*1.12,top+.12,.046,1.62,j*2.094);
    if(i!==1) {
      for(let j=0;j<8;j++) {
        bands.turn=(j+.5)*Math.PI/4;
        bands.box([.128,.155,.04],[0,.61,.564],0xffffff);
      }
    }
    bands.turn=0;
    const glass=new T.MeshBasicMaterial({color:glow[i]});
    const lens=new T.Mesh(bands.merge(),glass);
    group.add(lens);
    const crest=new T.Mesh(new T.OctahedronGeometry(i===1?.12:.18),glass);
    crest.scale.y=1.7;
    group.add(crest);
    const activated=new T.Group();
    group.add(activated);
    const light=signal(activated,i);
    const cabinLight=i===2?cabin(activated):undefined;
    parent.add(group);
    const base=new T.Color(glow[i]),done=new T.Color(i===0 ? 0xffba67:0x67ffe3);
    return (time:number,daylight:number,trail:WhaleTrail,eye:T.Vector3,playing:boolean)=>{
      group.visible=eye.distanceToSquared(group.position)<95*95 && (playing || trail.lit[i]);
      if(!group.visible) return;
      const active=trail.lit[i], phase=time*2+i;
      lens.visible=playing || i!==1;
      lens.rotation.y=time*(active?-.54:.21);
      glass.color.copy(active?done:base).multiplyScalar(active?2.2:1.22+.43*Math.sin(phase)+trail.charge[i]);
      crest.visible=playing && !active;
      crest.position.y=top+(i===1?-.44:.78)+.097*Math.cos(phase);
      crest.rotation.y=time;
      activated.visible=active;
      if(cabinLight && active)cabinLight.color.setScalar(.86+.84*daylight+.032*Math.cos(phase));
      if(active)light.color.copy(i===1?done:base).multiplyScalar(1.75+daylight*1.6+.35*Math.cos(phase));
    };
  });
  return (time:number,daylight:number,trail:WhaleTrail,eye:T.Vector3,playing:boolean)=>{
    for(const update of sites)update(time,daylight,trail,eye,playing);
  };
}
