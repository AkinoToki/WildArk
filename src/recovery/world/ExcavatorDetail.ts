import { Group, Mesh, TorusGeometry } from 'three';
import { PaintedBatch } from './PaintedBatch';
import { quarryLight, prepareExcavator } from './QuarryLight';

// Match the R2 model's local pivot, machine deck, mast and bucket axle.
// One unanimated batch, no extra lights, collision or gameplay state.
function lightRig() {
  const b = new PaintedBatch();
  const frame=0x425459, trim=0xb47639, cable=0x263337, panel=0xd1b985;
  for(const s of [-1,1]){
    b.add('box',cable,0,1.6,3*s,9.4,3.2,2.5);
    for(const x of [-4,4]){
      b.limb([x,3,3*s],[x*.7,12,2.6*s],1,frame,'box');
      b.limb([-x,3,3*s],[x*.7,12,2.6*s],.32,trim,'box');
    }
    b.limb([-7,14,s*2],[-1,30,s*1.5],.55,frame,'box');
    b.limb([4,14,s*2],[-1,30,s*1.5],.54,trim,'box');
    b.limb([-1,30,s*1.5],[-22,10,s*1.6],.19,cable);
    b.limb([-1,30,s*1.5],[14,13,s*2.2],.19,cable);
    for(const y of [0,2.5]){
      b.limb([-24.4,7.3+y,s*1.35],[0,12.5+y,s*1.35],.55,frame,'box');
    }
    for(let i=0;i<9;i++){
      const x=-24+i*2.65,y=7.4+i*.57;
      b.limb([x,y+(i%2)*2.5,s*1.35],[x+2.65,y+.57+(1-i%2)*2.5,s*1.35],.27,trim,'box');
    }
  }
  b.add('round',cable,0,11.6,0,8,1.5,8);
  b.add('box',trim,4.5,13.6,0,20,2.2,6.6);
  b.add('box',frame,13.4,12.5,0,5.6,6,7);
  b.add('box',panel,-1,29.9,0,3,1.5,3.8);
  b.add('box',panel,-5.6,12.7,3,3.1,3.3,2.4);
  b.add('box',0x18343f,-5.8,12.9,4.25,2.5,1.4,.12);
  b.limb([0,11,0],[14,2,0],1.8,frame,'box');
  const wheel = new TorusGeometry(5,.56,5,24);
  const x=-24.4,y=8.1,z=3.1;
  for(const side of [-1,1]) b.add(wheel,trim,x,y,z+side,1,1,1);
  b.add('round',frame,x,y,z,3,3.2,3,0,Math.PI/2);
  for(let i=0;i<12;i++){
    const a=i*Math.PI/6,dx=Math.cos(a),dy=Math.sin(a);
    b.limb([x,y,z],[x+5*dx,y+5*dy,z],.48,frame,'box');
    b.add('box',i%3?frame:trim,x+5.5*dx,y+5.5*dy,z,1.4,1.65,2.9,0,0,a+.18);
  }
  const mesh = new Mesh(b.bake(),quarryLight(undefined,true));
  wheel.dispose();
  mesh.name='04 · 斗轮采掘机 · 轻量机体';
  mesh.position.set(114.5,-34.8,-5.35);
  mesh.rotation.y=-Math.PI/2;
  mesh.updateMatrix();
  mesh.matrixAutoUpdate=false;
  return mesh;
}

export class ExcavatorDetail {
  private proxy?: ReturnType<typeof lightRig>;
  private pending?: Promise<boolean>;
  private disposed=false;
  state: 'idle'|'loading'|'failed'|'ready'='idle';
  constructor(private root:Group, private request:()=>Promise<Group>=prepareExcavator) {}

  load(retry=false): Promise<boolean> {
    if(this.disposed)return Promise.resolve(false);
    if(this.pending && !(retry && this.state==='failed'))return this.pending;
    if(!this.proxy)this.root.add(this.proxy=lightRig());
    this.state='loading';
    return this.pending=this.request().then(model=>{
      if(this.disposed)return false;
      const instance=model.clone();
      instance.traverse(node=>{node.updateMatrix();node.matrixAutoUpdate=false;});
      this.root.add(instance);
      this.dropProxy();
      this.state='ready';
      return true;
    }).catch(error=>{
      this.state='failed';
      console.warn('04 号采掘机使用轻量机体',error);
      return false;
    });
  }

  private dropProxy(){
    if(!this.proxy)return;
    this.proxy.removeFromParent();
    this.proxy.geometry.dispose();
    this.proxy.material.dispose();
    this.proxy=undefined;
  }
  dispose(){
    this.disposed=true;
    this.dropProxy();
    this.root.clear(); // High-detail geometry and materials are shared across resets.
  }
}
