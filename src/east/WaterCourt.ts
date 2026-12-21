import type { Quaternion } from 'three';
import { SurfacePaint as Paint } from '../visuals/Weathering';
import { CanyonBatch,rot,type P } from './CanyonBatch';
import { deck,canal,jib,jibPoint } from './CourtPlan';

type Solid=(centre:P,size:P,label:string,q?:Quaternion)=>void;
const steel=0x35464d, frame=0x222f39, concrete=0x929382;

export function waterCourt(shell:CanyonBatch,block:Solid,plain:boolean) {
  const mass=(p:P,size:P,tint:number,label:string)=>{
    shell.box(p,size,plain?0xcdd1d1:tint,rot(),Paint.Steel);
    block(p,size,label);
  };
  // Flush with the old roof slab. A single unbroken walkable top,
  // independent of the panel and grating layout.
  const {y,inner,outer,rear,edge}=deck;
  const mid=(inner+outer)/2, span=inner-outer;
  mass([mid,y-.15,(rear+edge)/2],[span,.3,edge-rear],steel,'水庭 · 检修台');
  for(const z of [rear+.22,edge-.22]){
    shell.box([mid,y-.47,z],[span,.38,.19],frame,rot(),Paint.Steel);
    shell.rod([inner,y-3.5,z],[outer+.7,y-.6,z],.24,steel);
  }
  brokenJib(shell,block,plain);
  // A low, wadeable runnel. Only the projecting toe needs a new floor.
  const {x,width,lip,end,inlet,spout,floor}=canal;
  mass([x,floor-.14,lip+.425],[width+.4,.28,.85],frame,'水庭 · 泄水口');
  shell.box([x,floor+.022,(end+lip)/2],[width,.03,end-lip],0x244a4e,rot(),Paint.Steel);
  for(const side of [-1,1]) {
    mass([x+side*(width/2+.09),floor+.09,(lip+end)/2],[.18,.18,end-lip],concrete,'水庭 · 渠岸');
  }
  mass([x,floor+.09,end+.09],[width+.36,.18,.18],concrete,'水庭 · 渠尾');
  // Supply mast and its return over the settling pool.
  const post=119.22, top=spout+.85;
  mass([post,(floor+top)/2,inlet],[1.16,top-floor,1.16],steel,'水庭 · 输水立管');
  mass([(x+post)/2,top,inlet],[post-x+1.16,1.07,1.16],steel,'水庭 · 导水臂');
  mass([x,spout+.16,inlet],[1.08,.32,1.08],frame,'水庭 · 出水管');
}

// Surviving boom of the rooftop crane. Keep the top flush with the landing.
// The main plate alone carries the operator. Rivets, web and broken lines
// share the existing architectural batch, with clear air above the deck.
function brokenJib(shell:CanyonBatch,block:Solid,plain:boolean) {
  const {length,width,yaw}=jib, q=rot(0,yaw);
  const p=jibPoint, half=length/2;
  const slab=p(half,0,-.133), size:P=[width,.266,length];
  block(slab,size,'水庭 · 断梁',q);
  shell.box(slab,size,plain?0xcdd1d1:0x263539,q,Paint.Steel);
  if(plain)return;
  const line=(a:P,b:P,r=.043,tint=frame)=>shell.rod(a,b,r,tint);
  const plate=(s:number,t:number,h:number,size:P,tint:number)=>
    shell.box(p(s,t,h),size,tint,q,Paint.Steel);
  const rust=0x734534, yellow=0xd09138;
  plate(half+.14,0,.011,[width-.18,.016,length-.28],0x34423e);
  for(const sign of [-1,1]) {
    const rim=sign*(width*.5-.115);
    plate(half,rim,-.31,[.25,.115,length],0x202932);
    plate(half-.13,rim*.86,-.67,[.124,.71,length-.28],0x303537);
    plate(half-.13,rim*.86,-1.04,[.33,.09,length-.28],rust);
    line(p(6.9,rim,-1),p(1.7,rim,-4.28),.22,steel);
    for(let i=1;i<8;i++){
      const s=i*1.29-.19;
      plate(s,rim,-.666,[.19,.77,.098],steel);
      plate(s,rim*.96,.024,[.074,.022,.076],0x646660);
      if(i===4 || (i===6 && sign<0))continue;
      plate(s+.08,rim*.81,.021,[.061,.009,i===7?.38:.93],i===2?rust:yellow);
    }
    for(const s of [1.61,3.17,9.98]) {
      plate(s,rim,.047,[.2,.076,.44],steel);
      plate(s,rim,.09,[.124,.027,.286],0xffcb77);
    }
    // A worn landing plate with two flush tie-downs and a torn corner.
    for(const s of [8.83,9.47])plate(s,rim,.034,[.155,.037,.104],0x556268);
    line(p(9.53,rim,.055),p(10.18,rim*.65,.064),.035,rust);
    line(p(10.18,rim*.65,.064),p(10.41,rim*.76,-.17),.035,steel);
  }
  for(const s of [1.48,3.2,6.83,9.44]){
    plate(s,0,.022,[width-.29,.009,.027],frame);
    plate(s,0,-.93,[width-.4,.14,.19],steel);
  }
  for(const s of [.51,.85,1.19,1.53]){
    for(const t of [-1,1])line(p(s-.27,.39*t,.028),p(s,0,.028),.065,yellow);
  }
  // A broken handrail bends away from the path. Its last cable hangs
  // in a catenary, followed by two loose ends below the steel flange.
  for(const s of [.72,2.26,3.95])line(p(s,.99,-.3),p(s,1,.87),.069,steel);
  line(p(.67,1,.87),p(4.08,1,.87),.066,0xb16d2d);
  line(p(4.05,1,.87),p(5.13,1.37,.13),.066,0x805337);
  line(p(5.13,1.37,.13),p(5.52,1.4,-.18),.056,steel);
  let last=p(4.03,1,.48);
  for(let i=1;i<=14;i++){
    const t=i/14, b=p(4.03+t*5.47,1.1+t*.12,.48-.77*t-10.9*t*(1-t));
    line(last,b,.036); last=b;
  }
  for(const s of [-.87,.86]){
    const a=p(9.85,s,-.87), b=p(10.12,s*1.26,-1.36), c=p(10.1,s*1.26,-4.73+1.68*s);
    line(a,b); line(b,c,.031);
    line(p(10.11,s,-.35),p(10.67+s*.25,s,-.42),.074,rust);
  }
}
