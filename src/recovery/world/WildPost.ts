import * as T from 'three';
import { PaintedBatch } from './PaintedBatch';
import { stations } from '../sim/homestead';

const enamel=[0x388881,0xb75c32,0x4579a1], frame=0x253e42, brass=0xe0a957, cream=0xf5e0b5;
/** A seed stall, a shuttered canteen and a winch. Their field signs share the map colours. */
export function wildPost(i:number, repaired:boolean) {
  const group=new T.Group(), b=new PaintedBatch(), glow=new PaintedBatch(),paint=enamel[i];
  const side=i===0?-1:1;
  b.add('box',0x56615b,0,.09,0,2.6,.18,1.42);
  for(let j=-4;j<=4;j++)b.add('box',j%2?0x9e764f:0xb2885d,j*.28,.2,0,.269,.05,1.4);
  const tall=i===2?2.95:2.3;
  for(const x of [-1.05,1.05]){
    b.add('box',frame,x,tall*.5,-.36,.11,tall,.13);
    b.add('box',brass,x,.44,-.36,.16,.4,.16);
    b.limb([x,tall-.65,-.36],[x,tall-.14,.32],.068,frame,'box');
  }
  b.add('box',paint,0,tall,-.36,2.48,.21,.2);
  b.add('box',frame,0,.6,-.075,2.1,.69,.69);
  b.add('box',0xcea268,0,.96,-.02,2.32,.095,.93);
  b.add('box',paint,0,.62,.28,1.92,.46,.045);
  for(let j=0;j<i+1;j++)b.add('box',cream,-.71+j*.155,.64,.312,.074,.32,.02,0,0,-.28);
  for(const x of [-.44,.24,.72]) {
    b.add('box',0x895738,x,1.095,-.06,.42,.22,.6);
    b.add('box',0xd69f57,x,1.14,-.06,.45,.045,.62);
  }
  if(i===2) {
    b.add('box',brass,.12,2.96,0,.17,.17,1.73);
    b.add('round',frame,.12,2.84,.69,.4,.14,.4,0,0,Math.PI/2);
    b.limb([.12,2.86,.83],[.12,1.6,.83],.032,frame);
    b.add('hex',brass,.12,1.64,.83,.36,.2,.36);
    for(let n=0;n<9;n++)b.add('rock',n%3?0x5b635f:0xaa5a37,Math.sin(n*5)*.75,1.3,-.05,.32,.42,.37,n,n);
  }else{
    // Alternating canvas seams stay legible at gliding height.
    for(let j=-4;j<=4;j++){
      const c=j%3===1?cream:paint;
      b.add('box',c,j*.299,2.27,.08,.3,.06,1.53,0,.145);
      b.add('box',c,j*.299,2.08,.83,.295,.2,.054);
    }
    b.add('box',frame,0,1.55,-.46,2.04,1.03,.08);
    for(let j=0;j<5;j++) {
      const x=(j-2)*.38;
      (repaired?glow:b).add('box',repaired?0xffda7e:0x4c625d,x,1.62,-.4,.35,.73,.03);
    }
    if(!repaired)b.add('box',0x9c7857,0,1.53,-.32,1.86,.18,.04,0,0,.32);
  }
  if(i===0 || repaired)for(let j=0;j<18;j++){
    const x=Math.sin(j*13)*1.02,z=.2*Math.cos(j*6.6);
    const y=1.22+.09*Math.cos(j);
    b.add('canopy',j%2?0x759338:0x577337,x,y,z,.32,.24,.24,j);
    if(repaired)b.add('bud',j%3?0xffbd39:0xfff7cd,x,y+.11,z,.103,.11,.09);
  }
  if(repaired){
    for(let j=0;j<7;j++)b.add('box',0xbd8d5e,0,1+j*.28,-.56,2.04,.09,.1);
    for(let j=0;j<14;j++)b.add('canopy',j%2?0x63904e:0x8aab46,side*(1+.15*Math.cos(j)),1+j*.096,-.1,.38,.28,.47,j);
  }
  b.add('box',frame,side*1.04,tall+.45,-.36,.07,1.4,.07);
  b.add('box',cream,side*.66,tall+.77,-.36,.72,.38,.055,0,0,-.04);
  b.add('box',paint,side*.66,tall+.77,-.33,.42,.13,.03);
  glow.add('box',repaired?0x72ffe0:0xffcf4e,0,.83,.314,1.88,.041,.034);
  const body=new T.Mesh(b.bake(),new T.MeshStandardMaterial({vertexColors:true,roughness:.83}));
  body.castShadow=body.receiveShadow=true;
  group.add(body,new T.Mesh(glow.bake(),new T.MeshBasicMaterial({vertexColors:true})));
  group.name=stations[i].name;
  return group;
}

