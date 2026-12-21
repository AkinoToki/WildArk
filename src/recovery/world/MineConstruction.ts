import * as T from 'three';
import type { PhysicsWorld,SandboxBody } from '../../physics/PhysicsWorld';
import type { WorldTrait } from '../../arts/types';
import { PaintedBatch } from './PaintedBatch';
import { quarryLight } from './QuarryLight';

export const ink=0x1b282f,steel=0x42545a,plate=0x667777,rust=0x9d5937,
  brass=0xe9a236,ivory=0xd2d4c9,blue=0x328bb4,rock=0x536877,teal=0x45d7c1;
export type Sign=(i:number,x:number,y:number,z:number,ry:number,w:number)=>void;
type P=[number,number,number];

export function batchMesh(batch:PaintedBatch,glow=false) {
  return new T.Mesh(batch.bake(),glow ? new T.MeshBasicMaterial({vertexColors:true,
    color:new T.Color(2.2,2.05,1.95),fog:false}) : quarryLight());
}

/** The swept capsule and the rendered plate share endpoints and thickness.
 * Keep inert bodies in query space, with one opaque draw per construction bay. */
export function construction(w:PhysicsWorld,solids:SandboxBody[],root:T.Group,sign:Sign) {
  const pieces=new PaintedBatch(),lights=new PaintedBatch();
  function box(x:number,y:number,z:number,a:number,b:number,c:number,color=steel,pitch=0,roll=0){
    pieces.add('box',color,x,y,z,a,b,c,0,pitch,roll);
  }
  function pipe(from:P,to:P,d:number,color=steel) { pieces.limb(from,to,d,color,'round'); }
  function bar(from:P,to:P,d:number,color=steel) { pieces.limb(from,to,d,color,'box'); }
  function collider(x:number,y:number,z:number,a:number,b:number,c:number,label:string,traits:WorldTrait[]=[],pitch=0,roll=0){
    const bdy=w.addStaticBox(new T.Vector3(x,y,z),new T.Vector3(a/2,b/2,c/2),null,label,traits,
      pitch||roll?new T.Quaternion().setFromEuler(new T.Euler(pitch,0,roll)):undefined);
    solids.push(bdy);return bdy;
  }
  function solid(x:number,y:number,z:number,a:number,b:number,c:number,label:string,color=steel){
    box(x,y,z,a,b,c,color);return collider(x,y,z,a,b,c,label);
  }
  function floor(x1:number,x2:number,z1:number,z2:number,y:number,color=plate){
    solid((x1+x2)/2,y-.24,(z1+z2)/2,x2-x1,.48,z2-z1,'检修层板',color);
    for(const z of [z1+.24,z2-.24])box((x1+x2)/2,y-.51,z,x2-x1,.56,.29,ink);
  }
  function glow(x:number,y:number,z:number,a:number,b:number,c:number,tint=0xffdd96){
    lights.add('box',tint,x,y,z,a,b,c);
  }
  function placard(i:number,x:number,y:number,z:number,ry=0,width=3.9){
    const dx=Math.sin(ry),dz=Math.cos(ry);
    pieces.add('box',ink,x-.092*dx,y,z-.092*dz,width+.1,width/6+.11,.16,ry);
    sign(i,x,y,z,ry,width);
  }
  function guard(x1:number,z1:number,x2:number,z2:number,y:number,y2=y,color=brass){
    const dx=x2-x1,dz=z2-z1,dy=y2-y,n=Math.ceil(Math.hypot(dx,dz)/2.45);
    const pitch=dz?Math.atan(-dy/dz):0,roll=dx?Math.atan(dy/dx):0;
    collider((x1+x2)/2,(y+y2)/2+.52,(z1+z2)/2,dx?Math.hypot(dx,dy):.1,1.04,dz?Math.hypot(dz,dy):.1,'检修栏杆',[],pitch,roll);
    for(let i=0;i<=n;i++)box(x1+dx*i/n,y+.535+dy*i/n,z1+dz*i/n,.079,1.07,.08,steel);
    for(const h of [.08,.54,1.04])bar([x1,y+h,z1],[x2,y2+h,z2],h<.1?.118:.076,h===1.04?color:steel);
  }
  function grade(x1:number,z1:number,x2:number,z2:number,y:number,y2:number,width:number,color=plate) {
    const dx=x2-x1,dz=z2-z1,dy=y2-y,len=Math.hypot(dx,dz,dy);
    const pitch=dz?Math.atan(-dy/dz):0,roll=dx?Math.atan(dy/dx):0;
    const x=(x1+x2)/2+.18*Math.sin(roll),z=(z1+z2)/2-.18*Math.sin(pitch),v=(y+y2)/2-.18*Math.cos(pitch||roll);
    collider(x,v,z,dx?len:width,.36,dz?len:width,'井架坡道',[],pitch,roll);
    box(x,v,z,dx?len:width,.36,dz?len:width,steel,pitch,roll);
    const n=Math.ceil(len/.47);
    for(let i=0;i<n;i++){
      const f=(i+.5)/n;
      box(x1+f*dx,y+dy*f,z1+f*dz,dx?len/n-.03:width-.17,.068,dz?len/n-.03:width-.17,
        i===0||i===n-1?brass:color,pitch,roll);
    }
    for(const s of [-1,1]){
      const sx=dz?s*(width/2-.08):0,sz=dx?s*(width/2-.08):0;
      guard(x1+sx,z1+sz,x2+sx,z2+sz,y,y2);
      bar([x1+sx,y-.41,z1+sz],[x2+sx,y2-.41,z2+sz],.38,ink);
    }
  }
  function finish(){
    const a=batchMesh(pieces),b=batchMesh(lights,true);
    for(const m of [a,b]){m.matrixAutoUpdate=false;root.add(m);}
  }
  return {pieces,box,pipe,bar,collider,solid,floor,glow,placard,guard,grade,finish};
}
export type Construction=ReturnType<typeof construction>;
