import * as THREE from 'three';
import { LedgeIvy, swayIvy } from '../visuals/LedgeIvy';
import type { HouseTools } from './TreeHouse';
import { gardenLod, GardenParts } from './GardenLod';
import { ROOF, STOREY } from './HousePlan';

const {cos,sin}=Math;
type V=[number,number,number];

/** One folded-leaf batch for the rooftop meadow, window boxes and office palms. */
export function plantHouse({box,solid,shell}:HouseTools){
  const leaves:number[]=[], colors:number[]=[];
  const plants=new GardenParts(), vines=new GardenParts();
  const ivy=new LedgeIvy(false,(end,strand,size)=>{
    // A strand must outlast even its largest leaf.
    if(size===undefined) vines.keep(end,78,92,strand);
    else vines.keep(end,42+Math.min(15,size*24),55+Math.min(19,size*29));
  });
  const tint=new THREE.Color();
  let seed=93;
  const roll=()=> (seed=seed*16807%2147483647)/2147483647;
  const light=[0x6c962e,0x83ac3e,0xb3ce59,0x8eaf3b,0xa8c45b];
  const shade=[0x345740,0x335b39,0x517943,0x436231,0x718d3f];
  const petals=[0xf8e4ad,0xfcc04d,0xd57748,0xffdf52,0xfca35a];
  const pick=(a:number[])=>a[Math.floor(roll()*a.length)];
  const tri=(a:V,b:V,c:V,color:number,value:number)=>{
    leaves.push(...a,...b,...c);
    const {r,g,b:blue}=tint.setHex(color).multiplyScalar(value);
    colors.push(.54*r,.59*g,.58*blue,r,g,blue,1.13*r,1.14*g,1.05*blue);
  };
  function rosette(x:number,y:number,z:number,size:number,count:number,bright:boolean) {
    for(let j=0;j<count;j++){
      const ang=j*2.4+roll();
      const u=sin(ang),v=cos(ang),height=size*(.5+.54*roll()),spread=size*(.22+.48*roll());
      const width=size*(.057+.088*roll());
      const mid:V=[x+u*spread*.56,y+height*.92,z+v*spread*.56];
      const a:V=[mid[0]+v*width,mid[1]-width*.68,mid[2]-u*width];
      const b:V=[mid[0]-v*width,mid[1]-width*.41,mid[2]+u*width];
      const end:V=[x+u*spread,y+height*(.61+.42*roll()),z+v*spread];
      const foot:V=[x,y,z];
      const color=pick(bright?light:shade);
      tri(foot,a,mid,color,.81);tri(foot,mid,b,color,.66);
      tri(mid,a,end,color,1.33);tri(mid,b,end,color,.96);
      plants.keep(leaves.length/3,42,52+size*10);
    }
  }
  function wildflower(x:number,y:number,z:number,size:number) {
    const dx=.15*size*(roll()-.5), h=y+size;
    const toe:V=[x,y,z], c:V=[x+dx,h,z];
    tri(toe,[x+dx+.018,h,z+.015],c,0x607c39,1);
    const color=pick(petals);
    for(let i=0;i<5;i++){
      const a=i*1.257;
      const p=(v:number):V=>[x+dx+.11*size*cos(v),h+.05*size,z+.11*size*sin(v)];
      tri(c,p(a-.46),p(a+.46),color,1.33);
    }
    plants.keep(leaves.length/3,42,54);
  }
  function planter(x:number,y:number,z:number,height:number){
    const size=height*.27;
    box(x,y+size*.5,z,size,size,size,roll()>.5 ? 0xb6764f : 0xe2d9b4);
    box(x,y+size*.95,z,size*1.15,size*.16,size*1.15,0xa38965);
    box(x,y+size*1.05,z,size*.98,size*.053,size*.98,0x453629);
    // Curved leaves dip at the outer edge. Fold each half into a
    // lighter midrib so the window palms read from inside and outside.
    const n=height>1?13:6;
    for(let j=0;j<n;j++){
      const a=j*2.4+x;
      const h=height*(.48+.45*j/n);
      const spread=height*(.37-.21*j/n);
      const w=h*(.092+.042*sin(a));
      const color=[0x517e49,0x70a349,0x91ad47,0x396948][j%4];
      const point=(t:number,side:number):V=>{
        const r=spread*t*t;
        const width=w*side*Math.sin(Math.PI*t);
        return [x+cos(a)*r+sin(a)*width,y+size+h*(1.87*t-1.13*t*t)-Math.abs(width)*.56,
          z+sin(a)*r-cos(a)*width];
      };
      for(let k=0;k<4;k++){
        const u=k*.25,v=u+.25;
        for(const sign of [-1,1]){
          const outer=point(u,sign),next=point(v,sign);
          if(k>0)tri(outer,point(u,0),point(v,0),color,.91+sign*.18);
          if(k<3)tri(outer,point(v,0),next,color,1.08+sign*.18);
        }
      }
      plants.keep(leaves.length/3,42,53);
    }
  }
  for(let i=0;i<3;i++){
    const y=i*STOREY;
    for(const x of [72,87.83]) planter(x,y,13.73,2.1+roll()*.84);
    planter(88.88,y,-1,2.68);
    planter(78.42,y,-3.78,1.8);
    planter(i===0 ? 82.65 : 80.35,y+1,i===1?2.51:i===2?8.55:7.6,i===0?.55:.41);
    for(const [x,w] of [[65.34,5.57],[86.72,5.98]]) {
      box(x,y+.16,15.52,w,.39,.79,0x455747);
      box(x,y+.315,15.52,w+.15,.088,.95,0x788269);
      if(i===0) solid(x,.19,15.52,w,.39,.86,'树庭 · 花坛');
      for(let j=0;j<16;j++){
        const u=x+w*(roll()-.5);
        rosette(u,y+.34,15.55,.25+.52*roll(),7,j%4===0);
        if(j%2===0) wildflower(u,y+.35,15.54,.54+.3*roll());
      }
      if(i>0) for(let j=0;j<3;j++)
        ivy.ledge(x+(j-1)*w/3,y+.36,16,w/3,1.35+roll()*3.1);
    }
  }
  for(let j=0;j<10;j++){
    const x=63.4+j*2.8;
    ivy.ledge(x,ROOF+.07,15.4,2.81,j===0?7.2:.72+3.75*roll());
    ivy.ledge(x,ROOF+.07,-5.4,2.81,.88+3.4*roll(),-1);
  }
  for(const side of [-1,1]) for(let i=0;i<8;i++){
    const x=76+side*14.4;
    const start=-3.75+i*2.5;
    const length=i===4?11:1+roll()*6;
    ivy.grow((u,t)=>[x,ROOF+.07-t*length,start+(u-.5)*(-side*2.5)]);
  }
  // The path across the roof is kept open to the east lookout.
  for(let j=0;j<905;j++){
    const x=62+28*roll(), z=-5+20*roll();
    if((x>63.53&&x<68.47&&z>-1.35&&z<10.35)) continue;
    const rim=Math.min(14-Math.abs(x-76),10-Math.abs(z-5));
    const r=Math.hypot(x-81,z-4.5);
    if(rim>1.61 && r>4.6 && !(x>69&&x<74.35&&z>.53&&z<9)) continue;
    const width=.29+roll()*.43+.18*sin(x*2+z);
    rosette(x,ROOF,z,width,6,roll()>.27);
    if(roll()>.7) wildflower(x,ROOF,z,width+.21);
  }
  for(let j=0;j<26;j++){
    const x=73+roll()*16;
    const z=roll()>.34?13.86:-4.3;
    rosette(x,ROOF,z,.8+roll()*.64,11,false);
  }
  // Stagger low, folded masses behind the individual flower stalks.
  // The lit edge becomes visible above the parapet from the approach road.
  function thicket(x:number,y:number,z:number,r:number) {
    const arm=roll()*6.28;
    for(let j=0;j<9;j++){
      const a=arm+j*2.4;
      const width=j===0?r*.52:r*(.27+.25*roll());
      const lift=j===0?r*.93:r*(.14+.58*roll());
      const center:V=[x+(j===0?0:cos(a)*r*.51),y+lift,z+(j===0?0:sin(a)*r*.51)];
      const color=pick(lift>r*.5?light:shade);
      if(j%2===0) rosette(center[0],center[1]-.5*width,center[2],width*1.74,11,roll()>.31);
      const rim:V[]=[];
      for(let k=0;k<8;k++){
        const angle=k*Math.PI/4+a;
        rim.push([center[0]+width*cos(angle),center[1]-width*roll()*.56,center[2]+width*sin(angle)]);
      }
      for(let k=0;k<8;k++){
        const tip:V=[center[0],center[1]+.34*width,center[2]];
        const low:V=[center[0],center[1]-.79*width,center[2]];
        tri(rim[k],rim[(k+1)%8],tip,color,.64+roll()*.62);
        tri(low,rim[k],rim[(k+1)%8],pick(shade),.68);
      }
      // The broad, dark shrub volumes hold the parapet silhouette at range.
      plants.keep(leaves.length/3,65,110);
    }
    for(let j=0;j<6;j++){
      const a=roll()*6.28;
      wildflower(x+cos(a)*r*.71,y+r*.37,z+sin(a)*r*.71,r*(.55+.4*roll()));
    }
  }
  for(let j=0;j<21;j++){
    const x=63.25+j*1.28;
    thicket(x,ROOF,13.88+.44*roll(),.62+roll()*.76);
    if(j%2===0) thicket(x,ROOF,-4.15,.86+roll()*.57);
  }
  for(let j=0;j<10;j++) thicket(70+roll()*3.42,ROOF,1+.8*j,.6+.89*roll());
  for(const x of [63.2,64.8,87.94,89.21]) thicket(x,0,16.09,1.35+roll()*.47);
  for(const x of [65.96,70.78]){
    for(let i=0;i<13;i++){
      const u=x-1.31+i*.217;
      rosette(u,4.96,17.09,.34+.37*roll(),6,i%4===1);
      if(i%2===0)wildflower(u,4.99,17.09,.43+.53*roll());
    }
    ivy.ledge(x,4.98,17.38,2.81,1.4);
  }
  const geo=new THREE.BufferGeometry();
  ivy.append(geo,leaves,colors);
  geo.setAttribute('position',new THREE.Float32BufferAttribute(leaves,3));
  geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  const growth=new THREE.Mesh(geo,new THREE.MeshLambertMaterial({
    vertexColors:true,side:THREE.DoubleSide,emissive:0x121d07,
  }));
  growth.name='Tree House · window boxes & meadow';
  growth.castShadow=growth.receiveShadow=true;
  swayIvy(growth);
  shell.add(gardenLod(growth,plants,vines));
}
