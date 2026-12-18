import type { Quaternion } from 'three';
import { SurfacePaint as Paint } from '../visuals/Weathering';
import { CanyonBatch,rot,type P } from './CanyonBatch';
import { deck,canal } from './CourtPlan';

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
