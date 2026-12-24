import * as T from 'three';
import {PaintedBatch} from './PaintedBatch';
import {atVent,hotPlate,coldPlate,vent,emberGoal} from '../sim/ember';
import type {RecoverySnapshot,Vec3Like} from '../sim/types';
import {meadowHeight} from '../../physics/MeadowReactions';

const dark=0x293943,ivory=0xd3d6c2,gold=0xe49236;
// Curved open vanes keep the launch column clear. The sensor rims follow
// each triangle of the slope, leaving exposed grass for the two casts.
export class EmberTower {
  readonly group=new T.Group();
  private prompt=document.createElement('div');
  private receivers:T.Mesh<T.BufferGeometry,T.MeshBasicMaterial>[]=[];
  private turbine=new T.Group();
  private beam:T.Mesh;
  constructor(scene:T.Scene,app:HTMLElement){
    const b=new PaintedBatch();
    const {x,y,z}=vent;
    const paint=new T.MeshStandardMaterial({vertexColors:true,roughness:.74});
    b.add('round',dark,0,.01,0,3.55,.12,3.55);
    b.add('round',ivory,0,.08,0,2.92,.05,2.92);
    for(let i=0;i<12;i++){
      const a=Math.PI*i/6;
      b.add('box',dark,.82*Math.sin(a),.115,.82*Math.cos(a),.16,.03,.74,a);
    }
    for(const d of [-1,1]){
      const x=d*1.68;
      b.add('box',dark,x,1.2,0,.46,4.6,.72);
      b.add('box',gold,x,1.24,0,.52,.23,.8);
      b.add('box',ivory,x,2.63,0,.5,1.73,.78);
      b.add('box',dark,x,2.53,0,.18,1.24,.81);
      b.add('box',gold,x,3.57,0,.52,.15,.78);
      b.limb([x,1.47,0],[x*1.58,4.39,0],.21,ivory,'box');
      b.add('box',dark,x*1.58,4.38,0,.45,.48,.51);
      b.add('box',gold,x*1.58,4.56,0,.49,.12,.55);
    }
    for(const [i,p] of [hotPlate,coldPlate].entries()){
      const color=i===0?0xff802f:0x3ab7ee;
      for(let j=0;j<24;j++){
        const a=Math.PI*j/12,px=p.x+1.59*Math.sin(a),pz=p.z+1.59*Math.cos(a);
        b.add('box',j%3===0?ivory:color,px-x,meadowHeight(px,pz)-y+.08,pz-z,.38,.3,.15,a);
      }
      const lens=new T.Mesh(new T.OctahedronGeometry(.38),new T.MeshBasicMaterial({color}));
      lens.position.set(p.x-x,p.y-y+1.24,0);
      lens.scale.y=1.65;
      this.receivers.push(lens);
      this.group.add(lens);
    }
    this.group.add(new T.Mesh(b.bake(),paint));
    const blades=new PaintedBatch();
    for(let j=0;j<9;j++){
      const a=Math.PI*2*j/9;
      blades.add('box',j%3===0?gold:ivory,2.3*Math.sin(a),.28,2.3*Math.cos(a),1.42,.1,.28,a,0,.13);
      blades.add('bud',0x98fff0,1.22*Math.sin(a),.8+j*1.27,1.22*Math.cos(a),.11,.67,.11);
    }
    this.turbine.add(new T.Mesh(blades.bake(),new T.MeshBasicMaterial({vertexColors:true})));
    this.beam=new T.Mesh(new T.CylinderGeometry(.28,.96,26,16,1,true),
      new T.MeshBasicMaterial({color:0xffc27b,transparent:true,opacity:.19,depthWrite:false,blending:T.AdditiveBlending}));
    this.beam.position.y=13;
    this.turbine.add(this.beam);
    this.group.add(this.turbine);
    this.group.position.set(x,y,z);
    this.group.name='NODE-04 · 南风塔';
    scene.add(this.group);
    this.prompt.className='wa-outing';
    this.prompt.hidden=true;
    app.querySelector('#wa-hud')!.append(this.prompt);
  }
  update(s:RecoverySnapshot,p:Vec3Like,trial:boolean,available:boolean,admin:boolean,t:number){
    const e=s.expedition;
    this.group.visible=!trial&&Math.hypot(p.x-vent.x,p.z-vent.z)<95;
    this.prompt.hidden=true;
    if(!this.group.visible)return false;
    this.turbine.visible=!!e?.beacon;
    this.turbine.rotation.y=t*.83;
    this.receivers.forEach((m,i)=>{
      const ready=i?e?.cold||e?.beacon:e?.hot;
      m.material.color.set(ready?0x91ffcb:i?0x47ceff:0xff802f);
      m.rotation.y=t;
    });
    if(!available||!atVent(p))return false;
    this.prompt.hidden=false;
    const label=emberGoal(s,admin).tip;
    if(this.prompt.textContent!==label)this.prompt.textContent=label;
    return !e?.beacon;
  }
}
