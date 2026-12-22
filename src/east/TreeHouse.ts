import * as THREE from 'three';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import type { ProceduralMaterialSet } from '../visuals/ProceduralMaterials';
import { growHouseTree } from './HouseTree';
import { plantHouse } from './HouseGarden';
import { houseGlass, southGallery } from './HouseFront';
import { gardenStation } from './GardenStation';
import type { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { furnishHouse } from './HouseInterior';

import { STOREY, ROOF } from './HousePlan';
export { STOREY, ROOF } from './HousePlan';
const steel=0x384b47, trim=0x6b7b6c, dark=0x263738, brass=0xd6ac61, ivory=0xf1daaf;
type Fixture = [position: THREE.Vector3, half: THREE.Vector3, name:string, rotation:THREE.Quaternion];
type Coat = 'paint'|'light'|'glass'|'wood';
type Batch = { matrices:THREE.Matrix4[]; colors:number[] };

// Architectural detail uses four instanced draws. Solids are recorded separately
// so refreshing the Rapier world doesn't regenerate geometry or randomise the rooms.
function architect() {
  const batches:Record<Coat,Batch>={
    paint:{matrices:[],colors:[]},glass:{matrices:[],colors:[]},
    light:{matrices:[],colors:[]},wood:{matrices:[],colors:[]},
  };
  const fixtures:Fixture[]=[];
  const shell=new THREE.Group();
  shell.name='East · Tree House';
  const v=new THREE.Vector3(), q=new THREE.Quaternion(), e=new THREE.Euler(), s=new THREE.Vector3();
  function box(x:number,y:number,z:number,w:number,h:number,d:number,color:number,
      coat:Coat='paint',pitch=0,yaw=0,roll=0) {
    const batch=batches[coat];
    batch.colors.push(color);
    batch.matrices.push(new THREE.Matrix4().compose(v.set(x,y,z),q.setFromEuler(e.set(pitch,yaw,roll)),s.set(w,h,d)));
  }
  function solid(x:number,y:number,z:number,w:number,h:number,d:number,name:string,pitch=0){
    fixtures.push([new THREE.Vector3(x,y,z),new THREE.Vector3(w/2,h/2,d/2),name,
      new THREE.Quaternion().setFromEuler(e.set(pitch,0,0))]);
  }
  function assemble(mats:ProceduralMaterialSet) {
    // Local baked light pools from the hanging fixtures avoid adding point lights.
    const plaster=new THREE.MeshLambertMaterial();
    plaster.onBeforeCompile=(shader)=>{
      shader.vertexShader='varying vec3 vHall;\n'+shader.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\nvHall=(instanceMatrix*vec4(position,1.)).xyz;');
      shader.fragmentShader='varying vec3 vHall;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
        vec2 hall=abs(vHall.xz-vec2(76.,5.));
        vec2 delta=vec2(abs(vHall.x-80.25)-4.65,abs(vHall.z-5.)-4.25);
        float glow=max(0.,1.-.046*dot(delta,delta));
        float indoor=(1.-smoothstep(13.4,14.05,hall.x))*(1.-smoothstep(9.51,10.04,hall.y));
        indoor*=1.-step(13.49,vHall.y);
        float level=mod(vHall.y,4.5);
        float amber=1.-smoothstep(1.,4.,length(vHall.xz-vec2(80.15,13.93)));
        float archive=step(4.49,vHall.y)*(1.-step(8.9,vHall.y));
        float edgeAO=.78+.22*smoothstep(.0,.52,min(4.5-level,level));
        outgoingLight*=mix(1.,edgeAO,indoor);
        outgoingLight+=indoor*diffuseColor.rgb*(vec3(1.,.62,.31)*(.30+.73*glow*glow)
            +vec3(1.85,.87,.24)*archive*amber);
        if(abs(vHall.y-13.5)<.006) {
          // Moss and worn paving follow the clear path from the roof hatch.
          vec2 p=vHall.xz;
          float noise=.44*sin(1.21*p.x+sin(1.3*p.y))+.25*cos(3.3*p.y+p.x)
                     +.15*sin(9.4*p.x+cos(4.6*p.y))+.08*sin(23.42*p.y+p.x);
          float edge=min(14.-hall.x,10.-hall.y);
          float lawn=min(edge-1.61,length(p-vec2(81.,4.5))-4.77);
          lawn=min(lawn,length((p-vec2(71.6,4.7))*vec2(1.,.64))-2.7);
          float grass=1.-smoothstep(-.88,.54,lawn+noise);
          vec2 tile=fract(.82*p);
          float path=1.-.24*(1.-smoothstep(.0,.024,min(tile.x,tile.y)))*(1.-smoothstep(.015,.089,max(fwidth(p.x),fwidth(p.y))));
          vec3 limestone=vec3(.82+.47*path+.15*noise,.93+.43*path+.13*noise,1.07+.31*path);
          vec3 moss=vec3(.55,.84,.21)*(.92-.50*noise);
          outgoingLight*=mix(limestone,moss,grass);
        }
        #include <opaque_fragment>`);
    };
    const surfaces:Record<Coat,THREE.Material>={
      paint:plaster, wood:mats.warmWood,
      light:new THREE.MeshBasicMaterial({toneMapped:false}),
      glass:houseGlass(),
    };
    const cube=new THREE.BoxGeometry();
    const tint=new THREE.Color();
    for (const key of Object.keys(batches) as Coat[]){
      const b=batches[key];
      const mesh=new THREE.InstancedMesh(cube,surfaces[key],b.matrices.length);
      for(let i=0;i<mesh.count;i++){
        mesh.setMatrixAt(i,b.matrices[i]); mesh.setColorAt(i,tint.setHex(b.colors[i]));
      }
      mesh.name='Tree House · '+key;
      mesh.receiveShadow=mesh.castShadow=key==='paint'||key==='wood';
      shell.add(mesh);
    }
  }
  return {box,solid,shell,fixtures,assemble};
}
export type HouseTools=ReturnType<typeof architect>;

function stairwell({box,solid}:HouseTools,level:number){
  // Two alternating flights. The upper landing is a genuine opening in the slab,
  // with no invisible floor above the player's head or across the garden exit.
  const y=level*STOREY, x=level===1 ? 71 : 66;
  const end=y+STOREY, rise=level===1 ? -1 : 1, pitch=rise*Math.atan2(STOREY,11);
  const span=Math.hypot(STOREY,11), width=4.2;
  const deck=(left:number,right:number,from:number,to:number)=>{
    const a=(left+right)/2, b=(from+to)/2, w=right-left,d=to-from;
    solid(a,end-.16,b,w,.32,d,'树庭 · 楼板');
    box(a,end-.17,b,w,.30,d,steel);
    box(a,end-.025,b,w,.05,d,level===2 ? 0x77806a : 0xb89772);
  };
  deck(62,x-width/2,-5,15);
  deck(x+width/2,90,-5,15);
  deck(x-width/2,x+width/2,-5,-1);
  deck(x-width/2,x+width/2,10,15);
  const z=4.5-.11*Math.sin(pitch);
  solid(x,y+2.25-.11*Math.cos(pitch),z,width,.22,span,'树庭 · 梯段',pitch);
  box(x,y+2.25-.13*Math.cos(pitch),z,width,.22,span,steel,'paint',pitch);
  for(let i=0;i<25;i++){
    const t=(i+.5)/25, f=y+STOREY*t, at=4.5+rise*(.5-t)*11;
    box(x,f-.097,at,width,.202,.442,0x947554);
    box(x,f+.013,at,width,.044,.435,i%2===0 ? 0xffefce : 0xcdbc95,'wood');
    if(i%4===0) box(x,f-.044,at+rise*.226,width-.58,.024,.014,0xffcf76,'light');
  }
  for(const side of [-1,1]){
    const u=x+side*(width/2-.071);
    solid(u,y+2.25+.48,4.5,.12,1.15,span-.34,'树庭 · 梯栏',pitch);
    for(const h of [.07,.61,1.05]) box(u,y+2.25+h,4.5,.093,.08,span,h>1?brass:steel,'paint',pitch);
    for(let j=0;j<=8;j++) box(u,y+STOREY*j/8+.51,4.5+rise*(.5-j/8)*11,.066,1.05,.066,steel);
    const edge=x+side*(width/2+.07);
    solid(edge,end+.52,4.5,.14,1.04,11,'树庭 · 回廊栏杆');
    rail(box,edge,end,4.5,11,true);
  }
  const closed=4.5+rise*5.5;
  solid(x,end+.52,closed,width,.99,.12,'树庭 · 回廊栏杆');
  rail(box,x,end,closed,width,false);
}

function rail(box:HouseTools['box'],x:number,y:number,z:number,span:number,side:boolean){
  for(const h of [.16,.58,1.04]) box(x,y+h,z,side?.065:span,.056,side?span:.065,h>1?trim:steel);
  const n=Math.ceil(span/1.55);
  for(let i=0;i<=n;i++){
    const u=span*(i/n-.5);
    box(x+(side?0:u),y+.52,z+(side?u:0),.072,1.06,.072,steel);
  }
}

function envelope({box,solid}:HouseTools) {
  box(76,.002,5,28,.012,20,0xb68d66);
  for(const X of [62,90]){
    solid(X,ROOF/2,5,.26,ROOF,20,'树庭 · 侧窗');
    for(const Z of [-5,15]) box(X,ROOF/2,Z,.56,ROOF,.56,dark);
    for(let j=0;j<8;j++) box(X,ROOF/2,-5+j*2.5,.25,ROOF,.117,steel);
    solid(X,ROOF+.5,5,.11,1,20,'树庭 · 花园护栏');
    rail(box,X,ROOF,5,20,true);
  }
  for(const Z of [-5,15]){
    const rear=Z===-5;
    if(rear) solid(76,ROOF/2,Z,28,ROOF,.26,'树庭 · 落地窗');
    else solid(76,8.5,Z,28,10,.26,'树庭 · 门楣');
    for(const X of [62,66,70,74,78,82,86,90]){
      const w=X===74||X===78?.32:.18;
      box(X,ROOF/2,Z,w,ROOF,.386,dark);
      box(X,ROOF/2,Z+(rear?-.2:.2),w*.53,ROOF,.021,trim);
    }
    for(const X of [70,82]) box(X,ROOF/2,Z,.48,ROOF,.74,steel);
    solid(76,ROOF+.5,Z,28,1,.11,'树庭 · 花园护栏');
    rail(box,76,ROOF,Z,28,false);
  }
  for(let k=0;k<3;k++){
    const y=k*STOREY;
    for(const Z of [-5,15]){
      const front=Z===15;
      for(const X of [68,84]){
        if(k===0&&front) solid(X,2.25,Z,12,4.5,.26,'树庭 · 橱窗');
        box(X,y+2.12,Z,12,4.24,.058,0x96dbca,'glass');
        box(X,y+.26,Z,12,.5,.28,steel);
        box(X,y+.54,Z,12,.067,.4,trim);
        box(X,y+1.39,Z,12,.033,.073,trim);
      }
      if(k>0||!front) box(76,y+2.12,Z,4,4.24,.058,0xa3cfc9,'glass');
      box(76,y+3.55,Z,28,.083,.24,steel);
      box(76,y+4.19,Z,28,.68,.49,dark);
      box(76,y+4.48,Z,28.46,.12,.78,trim);
      box(76,y+4.02,Z,28,.05,.515,steel);
    }
    for(const X of [62,90]){
      box(X,y+2.12,5,.058,4.24,20,0x9dc8c0,'glass');
      box(X,y+.44,5,.36,.86,20,steel);
      box(X,y+4.18,5,.45,.66,20,dark);
      box(X,y+3.56,5,.22,.073,20,steel);
      box(X,y+4.48,5,.78,.12,20.36,trim);
    }
    // Exposed services and the shaded mechanical bay.
    box(64,y+2.1,14.93,4,4.2,.33,0x465d50);
    box(64,y+2.55,15.37,2.15,1.04,.69,0xbabc9d);
    for(let i=0;i<17;i++) box(63.1+i*.069,y+2.55,15.72,.037,.88,.026,dark);
    for(let i=0;i<5;i++) box(64.71,y+2.23+.14*i,15.72,.38,.035,.02,steel);
    for(const x of [64,68,72,76,80,84,88]){
      box(x,y+4.16,15.25,.085,.53,.092,steel);
      box(x,y+3.934,15.295,.048,.049,.025,ivory);
    }
  }
  for(const x of [62.5,62.73,89.5]) box(x,6.8,15.39,.12,13.6,.11,trim);
  // Entry canopy and two sliding glass leaves tucked against the jambs.
  box(76,3.64,15.86,5.8,.23,2.68,steel);
  solid(76,3.64,15.86,5.8,.23,2.68,'树庭 · 雨棚');
  box(76,3.51,16.88,5,.05,.083,0xffd789,'light');
  for(const sign of [-1,1]){
    const x=76+sign*2.96;
    box(x,1.75,15.25,2.02,3.5,.04,0x77c6b7,'glass');
    box(x,1.3,15.27,2.02,.075,.052,ivory);
    box(x,1.42,15.27,2.02,.027,.052,ivory);
    box(76+sign*2,1.75,15.25,.13,3.5,.13,trim);
    box(76+sign*2,2.93,15.322,.075,.57,.019,0x96f7d9,'light');
  }
  solid(81,ROOF+2,4.5,1.8,4,1.8,'树庭 · 老树');
}

export function buildTreeHouse(group:THREE.Group,physics:PhysicsWorld,mats:ProceduralMaterialSet,loader?:Pick<GLTFLoader,'loadAsync'>) {
  const plan=architect();
  envelope(plan);
  southGallery(plan);
  for(let level=0;level<3;level++) stairwell(plan,level);
  furnishHouse(plan);
  plantHouse(plan);
  const station=gardenStation(plan,loader);
  growHouseTree(plan.shell,physics.scene);
  plan.assemble(mats);
  group.add(plan.shell);
  for (const [pos,half,name,q] of plan.fixtures) {
    physics.addStaticBox(pos,half,new THREE.Group(),name,[],q);
  }
  return station;
}
