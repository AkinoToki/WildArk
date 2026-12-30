import * as T from 'three';
import { MILL_BRIDGE as bridge, distanceToMillBridge } from './MillBridge';
import RAPIER from '@dimforge/rapier3d-compat';
import type { PhysicsWorld, SandboxBody } from '../physics/PhysicsWorld';
import { PaintedBatch } from '../recovery/world/PaintedBatch';
import { satinFinish } from '../visuals/ProceduralMaterials';
import { sampleWorldHeight as ground, type GroundPoint } from './WorldTerrain';

const chalk=0xd7d4c1, iron=0x354556, wood=0x865741, alloy=0x687984, stone=0x939e9e, yellow=0xe5a747;
const faces=[-1,1], tau=Math.PI*2;
export const MILL={x:199,z:-327};
const { deck, halfSpan, spacing }=bridge;
const rocks=[[108,-337,2.7],[111,-339,1.54],[105,-359,1.93],[131,-385,1.47]] as const;
const ruins=[[41,-485,82,.27],[74,-487,70,.21],[98,-495,38,.12],[237,-466,55,-.1]];
const piers=Array.from({length:2*halfSpan/spacing+1},(_,i)=>bridge.x-halfSpan+i*spacing);

function mill(b:PaintedBatch) {
  const {x,z}=MILL, y=ground(x,z);
  b.add('round',iron,x,y+1.4,z,10,3.44,10);
  b.add('trunk',chalk,x,y+10,z,9.8,15.7,9.8);
  b.add('trunk',wood,x,y+18.76,z,7.6,3.4,7.6);
  b.add('spire',0x754538,x,y+22.3,z,9.35,5.4,9.35);
  b.add('round',iron,x,y+20.04,z,9.54,.46,9.54);
  b.add('round',iron,x,y+12.45,z,9,.37,9);
  b.add('round',iron,x,y+6.84,z,11,.48,11);
  b.add('round',wood,x,y+7.9,z,10.75,.18,10.75);
  for(let i=0;i<24;i++){
    const a=tau*i/24,c=Math.cos(a),s=Math.sin(a);
    const post=(r:number,h:number,w:number,d:number,col:number)=>b.add('box',col,x+r*s,y+h,z+r*c,w,d,.22,a);
    post(5.29,7.37,.16,1.1,iron);
    if(i%2===0){
      post(4.63,4.94,.35,3.8,wood);
      post(4,9.74,.27,5.7,alloy);
      post(3.56,14.72,.32,4.68,iron);
      post(4.77,1.52,.41,3.16,alloy);
      if(i%4===0){
        post(4.45,5.04,1.28,1.9,iron);
        post(4.59,5.04,1.01,1.44,0x81a3ac);
        post(4.72,5.04,.114,1.46,wood);
      }
    }
  }
  b.add('round',iron,x,y+15.6,z+3.9,2.06,2.84,2.06,0,Math.PI/2);
  b.add('box',wood,x,y+1.62,z+4.96,2.85,3.24,.45);
  b.add('box',iron,x,y+3.12,z+5.3,3.76,.24,1.33,0,.12);
  for(const sign of faces)b.add('box',alloy,x+sign*.68,y+1.45,z+5.18,1.27,2.72,.14);
  for(let i=0;i<10;i++) {
    b.add('box',stone,x-12+i%2*.25,y+.028,z+i*2-6,3,.065,1.98,0);
  }
}

function sails() {
  const b=new PaintedBatch();
  for(let j=0;j<4;j++){
    const a=.38+j*Math.PI/2;
    const spar=(col:number,u:number,v:number,w:number,h:number,d:number,z=0)=>{
      b.add('box',col,u*Math.cos(a)-v*Math.sin(a),u*Math.sin(a)+v*Math.cos(a),z,w,h,d,0,0,a);
    };
    spar(iron,0,5.65,.27,10.2,.36);
    spar(wood,1.56,6.43,.16,8.43,.27);
    for(let i=0;i<8;i++){
      spar(i===7?yellow:chalk,.78,2.79+i*1.04,1.42,.972,.13);
      spar(iron,.78,2.28+i*1.04,1.9,.098,.26,.07);
    }
    spar(alloy,0,1.61,.55,1.3,.49);
  }
  b.add('round',iron,0,0,0,2.37,1.33,2.37,0,Math.PI/2);
  b.add('round',yellow,0,0,.69,1.85,.31,1.85,0,Math.PI/2);
  b.add('hex',alloy,0,0,.95,.79,.5,.79,0,Math.PI/2);
  return b.bake();
}

// The old service crossing has no active track or timetable. Its piers are
// surveyed independently so the span can cross both the pond and terraces.
function crossing(b:PaintedBatch) {
  const {z}=bridge;
  for(const [u,v,r] of rocks){
    b.add('hex',0x556471,u,.31*r-.42,v,r*2,r*.74,r*1.58,.43);
    b.add('rock',0x879089,u+.16*r,.43*r,v,r*1.86,.58*r,1.6*r,.4,.16);
    b.add('canopy',0x7c914f,u-.15*r,.58*r,v,1.25*r,.35*r,r,.45);
    for(let j=0;j<6;j++){
      const a=2.4*j;
      b.add('rock',j%2===0?0x798888:0x556471,u+Math.sin(a)*r,.13,v+Math.cos(a)*r,.65*r,.33*r,.56*r,a);
    }
  }
  for(const x of piers) {
    const bottom=ground(x,z)-1.5;
    b.add('box',stone,x,(bottom+deck-2)/2,z,bridge.stemWidth,deck-2-bottom,bridge.stemDepth);
    b.add('box',alloy,x,bottom+1.76,z,bridge.shoeWidth,3.52,bridge.shoeDepth);
    b.add('box',stone,x,deck-3,z,7.69,2.91,7.2);
    b.add('box',iron,x,deck-1.66,z,7.88,.53,7.52);
    for (const s of faces) {
      b.add('box',0xb7c0bb,x+1.74*s,(bottom+deck-3)/2,z,.77,deck-3-bottom,6.31);
      b.add('box',alloy,x,deck-2.96,z+3.62*s,3.9,1.52,.15);
      b.add('box',yellow,x,deck-2.62,z+3.74*s,.625,.23,.15);
    }
    if(x===piers[piers.length-1])continue;
    b.add('box',alloy,x+18,deck-.51,z,spacing,1,bridge.width);
    b.add('box',iron,x+18,deck-1.19,z,36,.51,6.17);
    for(const s of faces){
      b.add('box',0xced1c3,x+18,deck+.39,z+3.2*s,36,.78,.38);
      b.add('box',iron,x+18,deck-3.69,z+2.61*s,36,.46,.41);
      b.add('box',yellow,x+18,deck+.54,z+3.41*s,31,.17,.086);
      for(let j=0;j<12;j++){
        const a=j%2===0?1.25:3.65;
        b.limb([x+3*j,deck-a,z+s*2.61],[x+3*j+3,deck-(4.9-a),z+s*2.61],.33,iron,'box');
      }
    }
  }
  // Weathered concrete silhouettes above the northern escarpment. Broad
  // slabs, open floors and green roof ledges break up the skyline.
  for(const [x,z,h,r] of ruins) {
    const y=ground(x,z);
    for(const s of faces) {
      b.add('box',0x828e97,x+10*s,y+h*.44,z,5.6,h*1.12,26,0,0,-r);
      b.add('box',0xafb9b9,x+10*s,y+h*.44,z+13,4.5,h*1.08,.64,0,0,-r);
    }
    for(const s of faces){
      const u=x+10*s+h*.5*r;
      b.add('box',alloy,u,y+h*.951,z-4,4,.92,17,0,0,-r);
      b.add('box',stone,u+s*1.5,y+h*.942,z+10,1.25,h*.18,3.17,0,0,-r);
      b.add('box',iron,u,y+h*.966,z,1,6,1);
      b.add('box',yellow,u,y+h*.966+3,z,1.09,1.2,1.09);
    }
    for(let i=0;i<9;i++) {
      const u=x+h*(i/9-.44)*r,v=y+h*i/9;
      b.add('box',0x677a87,u,v,z,23,2.35,23);
      b.add('box',stone,u,v+1,z+11.7,24,.93,1.29);
      if(i%3===1 || i===8)for(let j=0;j<5;j++){
        const a=i+j*.81,edge=u-6+j*3.6;
        b.add('canopy',j%2?0x748255:0x607449,edge,v+2.07,z+11,5.3,1.9+Math.sin(a),5.8);
        if(j!==2)b.add('trunk',0x687d51,edge,v-.5,z+13.1,1.45,5+3*Math.sin(a),1.8,0,0,Math.PI);
      }
      if(i%3===2)b.add('box',0xb5beb9,u+5,v+1.2,z+14,11,1.55,5.7);
      if(i%2===0)b.add('box',alloy,u+6,v+3,z+8,1.47,h/9,1.84,.02,0,-r);
      if(i<6)b.add('box',0x607684,u-4,v+3,z+8,9,h/9,3,.02,0,-r);
    }
  }
}

export class ValleyWorks {
  readonly root=new T.Group();
  private readonly wetness={value:0};
  private readonly paint=satinFinish(new T.MeshStandardMaterial({vertexColors:true,roughness:.81}),this.wetness);
  private readonly rotor=new T.Mesh(sails(),this.paint);
  private world?:RAPIER.World;
  private body?:SandboxBody;
  constructor(private physics:PhysicsWorld) {
    const b=new PaintedBatch();
    mill(b);crossing(b);
    const works=new T.Mesh(b.bake(),this.paint);
    works.name='枫蜜河 · 磨坊与旧桥';
    this.rotor.name='枫蜜磨坊 · 风轮';
    this.rotor.position.set(MILL.x,ground(MILL.x,MILL.z)+15.6,MILL.z+5.67);
    works.receiveShadow=works.castShadow=this.rotor.castShadow=this.rotor.receiveShadow=true;
    this.root.visible=false;
    this.root.add(works,this.rotor);
    physics.scene.add(this.root);
  }
  update(feet:GroundPoint,origin:GroundPoint,dt:number,rain:number) {
    const {physics,root,rotor}=this;
    const d=distanceToMillBridge(feet);
    root.visible=d<650;
    root.position.set(-origin.x,0,-origin.z);
    rotor.rotation.z-=dt*.195;
    this.wetness.value=rain;
    if(this.world!==physics.world){this.world=physics.world;this.body=undefined;}
    if(d>=320){
      if(this.body) {physics.retireBody(this.body);this.body=undefined;physics.world.updateSceneQueries();}
      return;
    }
    if(this.body) {
      if(!this.body.mesh.position.equals(root.position)) {
        this.body.mesh.position.copy(root.position);
        this.body.body.setTranslation(root.position,false);
        physics.world.updateSceneQueries();
      }
      return;
    }
    const body=this.body=physics.addWorldSurface(root.position,
      RAPIER.ColliderDesc.cylinder(10.52,4.76).setTranslation(MILL.x,ground(MILL.x,MILL.z)+9.77,MILL.z),'枫蜜磨坊与旧桥');
    const block=(x:number,y:number,z:number,w:number,h:number,d:number)=>{
      const c=physics.world.createCollider(RAPIER.ColliderDesc.cuboid(w*.5,h*.5,d*.5).setTranslation(x,y,z),body.body);
      physics.bodyByHandle.set(c.handle,body);
    };
    block(bridge.x,deck-.69,bridge.z,2*halfSpan,1.38,bridge.width);
    for(const x of piers) {
      const low=ground(x,bridge.z)-1.5;
      block(x,(low+deck-1.38)*.5,bridge.z,bridge.stemWidth,deck-1.38-low,bridge.stemDepth);
    }
    for(const s of faces)block(bridge.x,deck+.4,bridge.z+s*3.2,2*halfSpan,.8,.38);
    for(const [x,z,r] of rocks)block(x,.31*r-.42,z,1.68*r,.85*r,1.41*r);
    for(const [x,z,h,r] of ruins) {
      const c=physics.world.createCollider(RAPIER.ColliderDesc.cuboid(12.1,h*.55,12.8)
        .setRotation(new T.Quaternion().setFromAxisAngle(new T.Vector3(0,0,1),-r))
        .setTranslation(x,ground(x,z)+h*.44,z),body.body);
      physics.bodyByHandle.set(c.handle,body);
    }
    physics.world.updateSceneQueries();
  }
}
