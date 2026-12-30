import * as T from 'three';
import { PaintedBatch } from '../recovery/world/PaintedBatch';
import { leafLobe } from '../visuals/LeafBrush';
import { satinWrap } from '../visuals/CanopyLight';
import { rootedShade } from '../visuals/ContactShade';
import { GROVE } from './GrovePlan';
import { sampleWorldBiome, type GroundPoint } from './WorldTerrain';
import type { PowerGrid } from '../power/PowerGridSim';

type V=[number,number,number];
const ink=[0x903729,0xb2452e,0xd45831,0xda7137,0xed8d43];
const bark=0x63423a,iron=0x3c4546,wood=0x9b5f35,copper=0xd99942;
const tau=2*Math.PI;

function tap(b:PaintedBatch,r:number) {
  const z=r+.42;
  b.add('round',iron,0,1.53,r-.03,.205,.17,.205,0,Math.PI/2);
  b.limb([0,1.53,r],[0,1.53,z],.112,copper,'round');
  b.add('round',copper,0,1.49,z,.122,.18,.122);
  for(const sign of [-1,1])b.limb([0,1.5,z],[.27*sign,1.09,z],.024,iron);
  b.add('trunk',wood,0,.83,z,.59,.54,.59,0,0,Math.PI);
  for(const y of [.67,1.04])b.add('round',iron,0,y,z,y*.37+.26,.049,y*.37+.26);
  b.add('round',iron,0,1.11,z,.51,.022,.51);
  b.add('round',copper,0,1.126,z,.45,.017,.45);
}

export function orchardTree(shape:number,tapped=false) {
  const b=new PaintedBatch();
  const lobes=[leafLobe(.17),leafLobe(2.44),leafLobe(4.68,true)];
  const fir=shape===3, h=[4.55,7.1,9.45,9.5][shape], r=[.145,.31,.48,.28][shape];
  const k=fir?0:r;
  const bends:V[]=[[0,-.48,0],[0,h*.21,0],[-k*.46,h*.33,k*.41],[k*.48,h*.48,0],[-k*.26,h*.63,-k*.4],[0,h*.92,0]];
  for(let i=1;i<bends.length;i++)b.limb(bends[i-1],bends[i],r*[0,2.54,2.03,1.7,1.35,.9][i],bark);
  for(let i=0;i<6;i++){
    const a=i*tau/6;
    b.limb([0,r*1.9,0],[Math.sin(a)*r*3,-.045,Math.cos(a)*r*3],r*.78,bark);
    b.add('rock',i%2?0x7e863f:0x909461,Math.sin(a)*r*2.4,.105,Math.cos(a)*r*2.4,.49,.45,.76,a);
  }
  if(tapped)tap(b,r);
  if (fir) {
    for(let j=0;j<6;j++){
      const radius=2.5-j*.32,y=1.95+j*1.21;
      b.add('spire',j<3?0x466549:0x658452,0,y+1.2,0,radius*1.8,2.89,radius*1.8,.7*j);
      for(let i=0;i<6;i++){
        const a=i*tau/6+j*1.4;
        b.add(lobes[2],j<3?0x466047:0x658553,radius*.54*Math.sin(a),y+.32,radius*.54*Math.cos(a),
          radius*.88,.96,radius*1.15,a,.42);
      }
    }
  } else {
    const count=[7,11,15][shape];
    for(let i=0;i<count;i++){
      const a=i*2.4+shape*.33,t=i/(count-1),level=t<.36?2:t<.72?3:4;
      const radius=h*(.28+.046*Math.sin(7*a))*(1-t*t*.91);
      const y=h*(.43+t*.50),width=h*(.28+.052*Math.sin(i*16.7+1))*(shape===0?.85:1);
      const end:V=[radius*Math.sin(a),y,radius*Math.cos(a)];
      const elbow:V=[end[0]*.56,bends[level][1]*.64+y*.36,end[2]*.48];
      b.limb(bends[level],elbow,r*.66,bark);
      b.limb(elbow,end,r*.37,bark);
      const shade=i%6===2?2:i%4===0?0:1;
      b.add(lobes[i%2],ink[shade],end[0],y,end[2],width*1.17,width*.56,width,a,.12);
      for(let j=0;j<4;j++){
        const angle=a+1.65*j;
        const cap=j===3;
        const reach=cap?.14:.39;
        b.add(lobes[2],ink[shade+(cap?2:j%2)],end[0]+width*reach*Math.cos(angle),y+width*(cap?.21:.032*Math.sin(a+j)),
          end[2]+width*reach*Math.sin(angle),width*.71,width*(cap?.38:.29),width*.61,angle,.22);
      }
    }
  }
  lobes.forEach(g=>g.dispose());
  const g=b.bake();
  g.computeBoundingSphere();
  return g;
}

function windfall() {
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute([
    0,0,0,-.6,.06,-.44,-.42,.11,.16,-.88,.07,.46,-.32,.14,.43,0,.18,1,
    .33,.14,.43,.86,.07,.46,.43,.11,.16,.63,.05,-.43,0,-.05,-.67,
  ],3)).setIndex([0,1,2,0,2,3,0,3,4,0,4,5,0,5,6,0,6,7,0,7,8,0,8,9,0,9,10,0,10,1]);
  return g;
}

export class PlateauGrove {
  readonly root=new T.Group();
  readonly day={value:1};
  private readonly shadows=rootedShade(320);
  private readonly clumps=new Map<number,T.InstancedMesh>();
  private readonly far:T.InstancedMesh;
  private readonly leaves=new T.InstancedMesh(windfall(),new T.MeshBasicMaterial({side:T.DoubleSide}),90);
  private readonly pose=new T.Object3D();
  private readonly n=new T.Vector3();
  private readonly tint=new T.Color();
  private readonly paint:T.MeshStandardMaterial;
  private drift=0;
  private lastX=Infinity;
  private lastZ=Infinity;
  private grid?:PowerGrid;
  private version=-1;
  constructor(scene:T.Scene,sun:T.Vector3) {
    this.paint=satinWrap(new T.MeshStandardMaterial({vertexColors:true,roughness:.83}),sun,this.day);
    const b=new PaintedBatch();
    b.add('trunk',bark,0,1.6,0,.58,3.9,.58);
    const distant=leafLobe(1,true);
    b.add(distant,0xe17543,0,5.2,0,6.24,4.8,5.65);
    b.add(distant,0xbc452e,1.6,4.1,.21,4.6,2.6,4.95);
    distant.dispose();
    this.far=new T.InstancedMesh(b.bake(),this.paint,GROVE.length);
    this.far.frustumCulled=this.leaves.frustumCulled=false;
    this.root.name='高原红枫 · 林缘';
    this.leaves.count=this.shadows.mesh.count=this.far.count=0;
    this.root.add(this.far,this.shadows.mesh,this.leaves);
    scene.add(this.root);
  }
  private refresh(feet:GroundPoint,grid?:PowerGrid) {
    const {pose,n,clumps,shadows,far}=this;
    this.lastX=feet.x;this.lastZ=feet.z;this.grid=grid;this.version=grid?.revision??-1;
    for(const item of clumps.values())item.count=0;
    far.count=shadows.mesh.count=0;
    const shade=(x:number,y:number,z:number,w:number,d=w)=>{
      const s=sampleWorldBiome(x,z);
      shadows.add(x,y,z,w,d,n.set(s.normalX,s.normalY,s.normalZ));
    };
    for(const t of GROVE){
      const range=Math.hypot(feet.x-t.x,feet.z-t.z);
      if(range>650)continue;
      pose.position.set(t.x,t.y,t.z);
      pose.rotation.set(0,t.angle,0);
      if(range>195) {
        pose.scale.setScalar(t.size*[.59,1,1.27,1.23][t.shape]);
        pose.updateMatrix();
        far.setColorAt(far.count,this.tint.setHex(t.shape===3?0x4aaa5f:0xffffff));
        far.setMatrixAt(far.count++,pose.matrix);
        continue;
      }
      const key=t.shape+(t.tap?4:0);
      let batch=clumps.get(key);
      if(!batch) {
        batch=new T.InstancedMesh(orchardTree(t.shape,t.tap),this.paint,GROVE.length);
        batch.count=0;
        batch.name='Grove '+key;
        batch.receiveShadow=batch.castShadow=true;
        this.root.add(batch);
        clumps.set(key,batch);
      }
      pose.scale.setScalar(t.size);
      pose.updateMatrix();
      batch.setMatrixAt(batch.count++,pose.matrix);
      shade(t.x,t.y,t.z,1.6+7*t.radius);
    }
    for(const node of grid?.nodes??[]){
      const [x,y,z]=node.pos;
      if(Math.hypot(feet.x-x,feet.z-z)>180)continue;
      const size=node.kind==='protocolCore'?10:node.kind==='stationBox'?6.6:node.kind==='subPylon'?2.6:3.5;
      shade(x,y,z,size);
    }
    for(const m of [...clumps.values(),far,shadows.mesh]){
      m.visible=m.count>0;
      if(!m.visible)continue;
      m.instanceMatrix.needsUpdate=true;
      if(m.instanceColor)m.instanceColor.needsUpdate=true;
      m.computeBoundingSphere();
    }
  }
  update(feet:GroundPoint,origin:GroundPoint,dt:number,daylight:number,grid?:PowerGrid) {
    this.root.position.set(-origin.x,0,-origin.z);
    this.day.value=daylight;
    if(this.grid!==grid || this.version!==(grid?.revision??-1) ||
       (this.lastX-feet.x)**2+(this.lastZ-feet.z)**2>=36)this.refresh(feet,grid);
    this.drift+=dt;
    const {leaves,pose,tint,drift}=this;
    leaves.count=0;
    for(const t of GROVE){
      if(t.shape===3 || (t.x-feet.x)**2+(t.z-feet.z)**2>48**2)continue;
      for(let j=0;j<4 && leaves.count<90;j++) {
        const a=j*2.4+t.x*.24, u=(drift*.18+Math.abs(a)*.349)%1, w=drift*2.17+a;
        pose.position.set(t.x+1.83*Math.sin(a)+u*1.7+Math.cos(w)*.68,
          t.y+.04+(1-u)*[2.8,4.15,5.8][t.shape]*t.size,t.z+1.62*Math.cos(a)+.46*Math.sin(w));
        pose.scale.setScalar(.116*Math.min(1,u*10,(1-u)*8));
        pose.rotation.set(w,.54*w,.3+w*.37);
        pose.updateMatrix();
        leaves.setColorAt(leaves.count,tint.setHex(j%2?0xd45827:0xec8e35).multiplyScalar(.17+daylight*.82));
        leaves.setMatrixAt(leaves.count++,pose.matrix);
      }
    }
    leaves.visible=!!leaves.count;
    if(leaves.visible){leaves.instanceMatrix.needsUpdate=true;leaves.instanceColor!.needsUpdate=true;}
  }
}
