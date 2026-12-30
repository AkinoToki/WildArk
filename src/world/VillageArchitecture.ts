import * as T from 'three';
import { villageDoor } from '../recovery/world/KitArchitecture';
import { villageFinishes, villageGable } from '../recovery/world/StudioExterior';
import { PaintedBatch } from '../recovery/world/PaintedBatch';
import { sampleWorldHeight } from './WorldTerrain';
import { quayRows, type House } from './VillagePlan';
import type { VillageWindows } from './VillageWindows';

const steel=0x4d5a62, blue=0x556e7a, charcoal=0x333c43, iron=0x737e82;
const stone=0x96958e, ash=0xb2aea2, yellow=0xe3a841, walnut=0x684830;
const sides=[-1,1], quarter=Math.PI/2;
type Shape=Parameters<PaintedBatch['add']>[0];

export interface BuildingSolid {
  at:[number,number,number];
  half:[number,number,number];
  yaw:number;
  pitch:number;
  roll:number;
}
export class VillageShell {
  readonly solids:BuildingSolid[]=[];
  readonly batch=new PaintedBatch();
  readonly contacts=new Footings();
  constructor(public readonly near:boolean,public readonly windows:VillageWindows){}
  solid(x:number,y:number,z:number,w:number,h:number,d:number,yaw=0,pitch=0,roll=0) {
    this.solids.push({at:[x,y,z],half:[w/2,h/2,d/2],yaw,pitch,roll});
  }
}

/** Wall shade is baked as a narrow ribbon on the level pad, interrupted at
 * the front door. It stays readable with cast shadows disabled. */
class Footings {
  private positions:number[]=[];
  private value:number[]=[];
  private index:number[]=[];
  /** Warm pools share the wall-shade pass, using a negative alpha as a tag. */
  pool(x:number,y:number,z:number,radius:number) {
    const start=this.value.length;
    this.positions.push(x,y+.046,z);
    this.value.push(-.44);
    for(let i=0;i<12;i++){
      const angle=i*Math.PI/6;
      this.positions.push(x+radius*Math.sin(angle),y+.046,z+radius*Math.cos(angle));
      this.value.push(0);
      this.index.push(start,start+1+i,start+1+(i+1)%12);
    }
  }
  sconce(h:House,u:number,v:number) {
    const start=this.value.length;
    const point=(x:number,y:number,light:number)=>{
      const at=h.point(x,v);
      this.positions.push(at.x,h.y+y,at.z);
      this.value.push(-light);
    };
    point(u,2.31,.47);
    for(let i=0;i<12;i++){
      const angle=i*Math.PI/6;
      point(u+1.41*Math.cos(angle),2.12+1.07*Math.sin(angle),0);
      this.index.push(start,start+1+i,start+1+(i+1)%12);
    }
    const floor=h.point(0,v+.59);
    this.pool(floor.x,h.y,floor.z,2.36);
  }
  add(h:House) {
    const {half:a,edge:b}=h;
    for(const [axis,dir] of [[0,1],[0,-1],[1,1],[1,-1]]) {
      const spans=axis===0 && dir>0 && h.p.enterable ? [[-a,-1.04],[1.04,a]] : [[axis?-b:-a,axis?b:a]];
      for(const [from,to] of spans) {
        const start=this.value.length;
        for(const pad of [0,.22,.86])for(const i of [from,to]){
          const along=i+Math.sign(i)*(Math.abs(i)>2 ? pad : 0);
          const pt=axis ? h.point((a+pad)*dir,along) : h.point(along,(b+pad)*dir);
          const ground=h.p.pos[1] || sampleWorldHeight(pt.x,pt.z);
          this.positions.push(pt.x,ground+.021,pt.z);
          this.value.push(pad===0?.56:pad<.4?.26:0);
        }
        for(const n of [start,start+2])this.index.push(n,n+1,n+2,n+2,n+1,n+3);
      }
    }
  }
  mesh(uDusk:{value:number}) {
    const g=new T.BufferGeometry()
      .setAttribute('position',new T.Float32BufferAttribute(this.positions,3))
      .setAttribute('aShade',new T.Float32BufferAttribute(this.value,1)).setIndex(this.index);
    const m=new T.ShaderMaterial({
      uniforms:{uDusk},side:T.DoubleSide,transparent:true,depthWrite:false,forceSinglePass:true,
      vertexShader:`
        attribute float aShade; varying float strength;
        void main(){
          vec4 eye=modelViewMatrix*vec4(position,1.);
          strength=aShade*(1.-smoothstep(54.,127.,-eye.z));
          gl_Position=projectionMatrix*eye;
        }`,
      fragmentShader:`
        varying float strength;
        uniform float uDusk;
        void main(){
          if(strength<0.)gl_FragColor=vec4(1.,.641,.32,-strength*uDusk);
          else gl_FragColor=vec4(.013,.026,.043,strength);
        }`,
    });
    const shade=new T.Mesh(g,m);
    shade.name='Terrace wall shade';
    return shade;
  }
}

/** A house and its solids are emitted from the same local frame. The far
 * shell keeps the silhouette, room lighting, chimney and landing. */
export function bakeHouse(shell:VillageShell,h:House,slot:number) {
  const {batch:b,near,windows}=shell;
  const {p,width,depth,half:a,edge:f,levels,story,eave,over,peak,pitch,yaw}=h;
  const paint=villageFinishes[p.palette];
  const work=p.archetype==='workshop', barn=p.archetype==='barn', lookout=p.archetype==='watchpost';
  const service=work||barn, industrial=work || lookout || p.archetype==='dorm';
  const add=(shape:Shape,colour:number,u:number,y:number,v:number,w:number,dy:number,d:number,
             turn=0,tilt=0,roll=0)=>{
    const point=h.point(u,v);
    b.add(shape,colour,point.x,h.y+y,point.z,w,dy,d,yaw+turn,tilt,roll);
  };
  const box=(colour:number,u:number,y:number,v:number,w:number,dy:number,d:number,
             turn=0,tilt=0,roll=0)=>add('box',colour,u,y,v,w,dy,d,turn,tilt,roll);
  const solid=(u:number,y:number,v:number,w:number,dy:number,d:number,tilt=0,roll=0)=>{
    if(!near)return;
    const pt=h.point(u,v);
    shell.solid(pt.x,h.y+y,pt.z,w,dy,d,yaw,tilt,roll);
  };
  const pier=(colour:number,u:number,y:number,v:number,w:number,dy:number,d:number)=>{
    box(colour,u,y,v,w,dy,d);
    solid(u,y,v,w,dy,d);
  };
  const face=service ? paint.upper : paint.wall;
  if(near)shell.contacts.add(h);
  const front=f-.07;
  if(p.enterable){
    pier(stone,0,-.17,0,width+.22,.66,depth+.22);
    pier(paint.wall,0,story*.5+.16,-f+.1,width,story,.2);
    for(const side of sides)pier(face,side*(a-.1),.16+story*.5,0,.2,story,depth-.4);
    for(const part of villageDoor(width,story+.16,2.1,2.78)){
      pier(face,part.x,part.y,front,part.w,part.h,part.d);
    }
    pier(paint.lining,0,story+.09,0,width-.32,.14,depth-.32);
    if(levels>1)pier(paint.upper,0,.16+1.5*story,0,width,story,depth);
    if(near) {
      // Warm linings, a recessed work alcove and the two open leaves leave
      // the entire entry aisle and the middle of the room unobstructed.
      box(0xc2925f,0,.151,0,width-.31,.023,depth-.31);
      for(const side of sides) {
        box(paint.lining,side*(a-.22),.79,0,.08,1.26,depth-.51);
        box(paint.sash,side*(a-.2),1.47,0,.18,.13,depth-.26);
        box(paint.sash,side*1.29,1.45,f+.1,.45,2.58,.15);
        box(iron,side*1.29,1.63,f+.2,.35,.078,.082);
      }
      box(steel,0,2.98,f+.11,3.16,.24,.24);
      box(iron,0,3.16,f+.14,3.34,.105,.32);
      box(paint.lining,0,1.55,-f+.23,width-.29,2.83,.08);
      box(0x415562,0,1.84,-f+.29,2.82,1.26,.07);
      for(let i=0;i<4;i++)box(0xbcc4ad,-.54,2.23-.22*i,-f+.34,1.27-i*.12,.068,.06);
      box(ash,.77,1.9,-f+.34,.83,.8,.06);
      pier(paint.sash,0,.63,-f+.74,3.9,.94,.91);
      box(paint.lining,0,1.14,-f+.75,4.05,.14,1);
      // Small storage stacks line the counter. Keep their footprints out
      // of the aisle and re-use the counter collider at the back of the room.
      for(let i=0;i<3;i++)box(i===1?blue:ash,.97,1.245+.09*i,-f+.74,.63,.083,.46,i*.31);
      box(charcoal,-1.37,1.45,-f+.75,.46,.48,.45);
      box(iron,-1.37,1.69,-f+.75,.54,.086,.53);
      for(const s of sides) {
        box(steel,s*1.6,story-.17,-1.55,1.04,.12,.46);
        box(0xffe3aa,s*1.6,story-.25,-1.55,.93,.09,.39);
      }
    }
  } else {
    solid(0,(eave-.5)/2,0,width,eave+.5,depth);
    box(stone,0,-.02,0,width+.22,.76,depth+.22);
    box(face,0,.18+story*.5,0,width,story,depth);
    if(levels>1)box(paint.upper,0,.16+1.5*story,0,width,story,depth);
    const wide=work?4.5:barn?3.6:1.78;
    const tall=service?3.49:2.66;
    box(paint.sash,0,.22+tall*.5,f+.05,wide,tall,.14);
    box(service?blue:paint.lining,0,.23+tall*.5,f+.13,wide-.22,tall-.26,.1);
    if(near){
      box(iron,0,.22+tall*.5,f+.21,.086,tall-.09,.08);
      if(service)for(const s of sides){
        box(iron,s*wide*.235,.21+tall*.5,f+.23,.095,Math.hypot(tall-.48,wide*.39),.082,0,0,s*.49);
        box(yellow,s*.27,1.43,f+.25,.18,.28,.075);
      }
      box(ash,0,.105,f+.46,wide+.38,.21,.87);
    }
  }

  // A saw-cut gable, folded roof edge and continuous ridge cap.
  const height=peak-eave;
  add(villageGable,paint.lining,0,eave,0,width,height,depth);
  box(steel,0,eave-.08,0,width+.42,.23,depth+.38);
  const run=over/Math.cos(pitch), roofY=peak-.5*over*Math.tan(pitch)+.084;
  for(const s of sides) {
    const roll=-s*pitch;
    box(paint.slate,s*over*.5,roofY,0,run,.23,depth+1.27,0,0,roll);
    solid(s*over*.5,roofY,0,run,.23,depth+1.27,0,roll);
    box(steel,s*over,roofY-.5*over*Math.tan(pitch),0,.19,.27,depth+1.38);
    box(paint.rim,s*over*.5,roofY,f+.665,run+.06,.26,.15,0,0,roll);
    if(near){
      // Broad sheet joints, never a repeating tile pattern.
      for(let i=0;i<6;i++)box(paint.rim,s*over*.5,roofY+.133,(i-2.5)*(depth+.85)/5,
        run+.018,.056,.048,0,0,roll);
      box(steel,s*(a-.235),eave*.5,f+.055,.32,eave,.26);
      box(iron,s*(a-.236),1.14,f+.15,.5,2.28,.19);
      box(paint.sash,s*(a-.2),eave*.5,-f,.27,eave,.21);
      box(paint.sash,s*(a-.62)*.5,eave+height*.255,f+.07,.13,height*.51,.17);
      // Split the pale base from the siding with a broad drip ledge.
      const base=a-(service?1.86:1.5);
      box(iron,s*(a-base*.5),.305,f+.063,base,.29,.177);
      box(ash,s*(a+.034),.362,0,.125,.384,depth);
      box(steel,s*(a+.038),.585,0,.142,.086,depth);
      box(iron,s*(a-.238),2.45,f+.161,.54,.118,.203);
      box(paint.sash,s*a*.45,eave+height*.43,f+.061,
          Math.hypot(a*.9,height*.91),.16,.12,0,0,roll);
      box(steel,s*(a+.05),eave*.5,-f+.59,.153,eave,.17);
    }
  }
  box(iron,0,peak+.19,0,.37,.22,depth+1.47);
  box(paint.sash,0,eave+height*.48,f+.083,.18,height*.96,.17);
  if(height>1.5) {
    const high=eave+height*.38;
    box(charcoal,0,high,f+.12,1.26,.93,.16);
    windows.pane(h,slot,0,high,f+.21,1.02,.69);
    box(paint.sash,0,high,f+.25,.07,.84,.09);
  }
  const shaftX=(slot%2===0 ? -1 : 1)*a*.64;
  const shaftTop=peak+(lookout?1.45:.55);
  const bottom=peak-.69*height;
  pier(ash,shaftX,(shaftTop+bottom)*.5,-f*.56,.85,shaftTop-bottom,.95);
  box(charcoal,shaftX,shaftTop,-f*.56,1.06,.25,1.19);
  if(near)box(steel,shaftX,shaftTop+.3,-f*.56,.58,.42,.67);
  if(industrial) {
    // Service spine flanked by side windows, kept on the same side at
    // either LOD. Concrete shoulders and a steel cage mark the miner camps.
    const side=slot%2 ? -1 : 1, u=(a+.42)*side, height=eave+(lookout?2.2:1.37);
    pier(paint.wall,u,(height-.12)/2,0,1.28,height+.12,1.62);
    box(steel,u,height-.2,0,1.45,.4,1.82);
    box(ash,u,height+.14,0,1.53,.27,1.86);
    if(near) {
      box(blue,u,height*.56,.832,.87,height*.76,.125);
      box(yellow,u,height*.794,.921,.52,.72,.068);
      for(const sign of sides){
        box(steel,u+sign*.47,height*.5,.893,.121,height,.126);
        box(steel,u+sign*.123,height*.794,.971,.068,.51,.068,0,0,-.47);
      }
      for(let i=0;i<4;i++)box(iron,u,height*.5+i*.26,.926,.68,.135,.193);
      box(iron,u,height+.93,0,.101,1.44,.12);
      box(yellow,u,height+1.67,0,.166,.27,.166);
    }
  }

  // Matching crossbars inside the glass are blocked by a thin raised mullion.
  function casement(u:number,y:number,v:number,turn:number,wide:number,tall:number,planter=false) {
    const block=(colour:number,x:number,dy:number,offset:number,w:number,hh:number,d:number)=>{
      box(colour,u+x*Math.cos(turn)+offset*Math.sin(turn),y+dy,v+offset*Math.cos(turn)-x*Math.sin(turn),
        w,hh,d,turn);
    };
    block(paint.sash,0,0,.062,wide+.21,tall+.23,.166);
    windows.pane(h,slot,u+.152*Math.sin(turn),y,v+.152*Math.cos(turn),wide,tall,turn);
    if(!near)return;
    block(paint.sash,0,0,.194,.085,tall+.1,.126);
    block(paint.sash,0,tall*.145,.203,wide,.066,.084);
    block(ash,0,-tall*.5-.11,.157,wide+.53,.146,.41);
    block(paint.lining,0,tall*.5+.15,.174,wide+.47,.18,.34);
    if(turn===0 && !industrial && wide>1.6)for(const side of sides){
      const x=side*(wide*.5+.256);
      block(paint.lining,x,0,.129,.328,tall+.18,.126);
      for(const row of sides)block(paint.sash,x,row*tall*.35,.208,.347,.093,.081);
    }
    if(planter) {
      block(walnut,0,-tall*.5-.16,.42,wide+.15,.32,.44);
      for(let k=-2;k<=2;k++){
        const x=u+wide*k*.187;
        add('rock',k%2?0x6e803d:0x84934e,x,y-tall*.5+.022,f+.48,.57,.35,.39);
        add('bud',k%2?0xf0cf72:0xf7ecce,x-.063,y-tall*.5+.189,f+.57,.17,.19,.156);
      }
    }
  }
  for(let level=0;level<levels;level++) {
    const cy=level*story+(service?2.4:1.91);
    const w=lookout?1.02:service?1.65:2.13;
    for(const s of sides) {
      casement(s*a*(service?.67:.57),cy,f,0,w,service?1.25:1.52,!service&&level===0);
      casement(s*a*.568,cy,-f,Math.PI,w,1.39);
      for(const q of sides)casement(s*a,cy,q*f*.53,s*quarter,1.85,1.46);
    }
    if(level) {
      box(steel,0,story+.17,0,width+.27,.23,depth+.26);
      casement(0,cy,f,0,1.29,1.5);
    }
  }
  if(h.porch) {
    pier(iron,0,story+.153,f+.678,width+.06,.214,1.6);
    box(charcoal,0,story+1.19,f+1.415,width,.12,.091);
    if(near){
      box(paint.sash,0,story+.66,f+1.415,width,.085,.07);
      // A narrow timber canopy and steel braces give the balcony real depth.
      for(const s of sides) {
        box(steel,s*(a-.18),story+1.19,f+.7,.12,.12,1.42);
        box(steel,s*(a-.18),story+.66,f+.7,.08,.086,1.42);
        box(paint.sash,s*(a-.32),story-.49,f+.69,.155,.185,1.32,0,-.63);
      }
      if(industrial) {
        box(blue,0,story+.728,f+1.486,2.34,.78,.104);
        for(const sign of sides)box(yellow,sign*.153,story+.731,f+1.562,.125,.578,.094,0,0,-.59);
      }
      for(let i=-4;i<=4;i++)box(steel,i*(a-.19)*.25,story+.72,f+1.406,.088,1,.102);
      for(const s of sides){
        box(iron,s*(a-.32),story*.51,f+1.17,.234,story,.234);
        solid(s*(a-.32),story*.51,f+1.17,.234,story,.234);
        box(yellow,s*(a-.32),.83,f+1.17,.24,.164,.24);
      }
    }
  } else {
    const span=service?width-.23:3.58;
    const y=service?4.01:3.09;
    box(steel,0,y,f+.79,span,.14,1.9,0,.2);
    box(paint.rim,0,y-.174,f+1.72,span+.09,.21,.139);
    if(near)for(const s of sides) {
      box(paint.sash,s*(span*.5-.13),y-.27,f+.55,.114,.13,1.43,0,-.54);
      if(service){
        const x=s*(span*.5-.318);
        pier(paint.sash,x,(y-.243)/2,f+1.38,.2,y-.243,.23);
        box(ash,x,.483,f+1.38,.385,.97,.408);
        box(paint.lining,x-s*.458,y-.59,f+1.38,1.25,.148,.188,0,0,-s*.739);
      }
    }
  }
  const lampX=service?-2.65:-1.26;
  box(charcoal,lampX,2.34,f+.32,.366,.65,.37);
  windows.pane(h,slot,lampX,2.35,f+.511,.26,.45,0,true);
  if(near) {
    shell.contacts.sconce(h,lampX,f+.043);
    box(iron,lampX,2.71,f+.32,.45,.144,.44);
    if(p.id==='farm-01'){
      // The receipt box doubles as the grain ledger's interaction marker.
      pier(steel,2.02,.88,f+.435,1.21,1.76,.59);
      box(yellow,2.02,1.31,f+.744,1.052,.715,.059);
      for(const s of sides)box(charcoal,2.02+s*.11,1.31,f+.79,.084,.47,.058,0,0,-s*.56);
    }
    if(!lookout) {
      const u=-a+(service?1.45:.77);
      pier(paint.lining,u,.41,f+.96,.98,.82,.95);
      for(const q of sides)box(paint.sash,u+q*.33,.42,f+.96,.081,.86,.995);
      const pot=a-(service?1.36:.88);
      add('hex',charcoal,pot,.31,f+.91,.73,.62,.73);
      for(let i=0;i<4;i++)add('rock',i===1?0x999c52:0x657947,pot+(i%2-.5)*.32,.68+i*.1,
        f+.81+(i%3)*.122,.67,.55,.63);
    }
    if(work||lookout){
      const u=a-.71;
      box(steel,u,eave+1.22,-1,.11,4.55,.12);
      box(iron,u,eave+2.45,-1,1.08,.094,.13);
      box(yellow,u,eave+3.51,-1,.22,.3,.23);
    }
  }
}

/** The moving capsule follows one sloped plane per stair. Its top face
 * passes exactly through the noses of the shallow stone treads. */
export function bakeQuay(shell:VillageShell) {
  for(const row of quayRows) {
    const {x,y,run,rise,z,back}=row;
    const mid=(z+back)/2;
    const depth=back-z, centre=320.5, width=101;
    const b=shell.batch;
    b.add('box',stone,centre,(y-.33)/2,mid,width,y+.33,depth);
    b.add('box',ash,centre,y-.121,mid,width+.057,.24,depth+.047);
    shell.solid(centre,(y-.33)/2,mid,width,y+.33,depth);
    for(const side of sides) {
      const end=centre+side*width*.5;
      const start=x+side*2.94;
      b.add('box',steel,(end+start)/2,y-.29,z-.037,Math.abs(end-start),.21,.15);
      b.add('box',ash,(end+start)/2,y-.121,z-.13,Math.abs(end-start),.235,.27);
      for(let u=start;side*(u-end)<-.53;u+=side*8.2) {
        b.add('box',iron,u,y-rise/2,z-.14,.56,rise,.48);
        b.add('box',steel,u,y+.117,z-.16,.64,.25,.53);
      }
    }
    const count=Math.ceil(rise/.157);
    for(let i=0;i<count;i++){
      const h=(i+1)*rise/count;
      b.add('box',i%2?0xa7a49b:0xaaa79e,x,y-rise+h/2,z-run+(i+.5)*run/count,5.28,h,run/count);
    }
    const angle=-Math.atan2(rise,run), length=Math.hypot(run,rise), thickness=.22;
    shell.solid(x,y-rise/2-thickness*.5*Math.cos(angle),z-run/2-thickness*.5*Math.sin(angle),
      5.28,thickness,length,0,angle);
    for(const side of sides) {
      b.add('box',steel,x+side*2.58,y-rise/2+.86,z-run/2,.119,.119,length,0,angle);
      for(let i=0;i<=3;i++)b.add('box',steel,x+side*2.58,y-rise+i*rise/3+.45,z-run+i*run/3,.125,.91,.125);
    }
  }
}
