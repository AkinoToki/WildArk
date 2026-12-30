import * as T from 'three';
import { PaintedParts,cargoPaint } from '../visuals/CargoCase';
import { figure } from '../recovery/world/Neighbors';
import { posts,seam,reliefPost,type Duty,type Handover } from './Handover';

const steel=0x25343a, cream=0xfff1cf, brass=0xf1aa3d;
const lens=(color:number)=>new T.MeshBasicMaterial({color,toneMapped:false});
function volunteer(role:Duty){
  const shield=role==='shield';
  const p=figure('repair',shield?0x2a6775:0x4c5171,shield?0x6ad7bd:0xf4ece2);
  p.root.name=shield?'夜班 · 执盾岗':'夜班 · 瞭望岗';
  p.marker.visible=p.load.visible=p.umbrella.visible=false;
  const kit=new PaintedParts();
  if(shield){
    kit.bevel([1.06,1.33,.19],[0,.78,.48],steel,.08);
    kit.bevel([.95,.89,.1],[0,.61,.58],0x2e7381,.04);
    kit.box([.6,.12,.04],[0,1.28,.585],0x88ffea);
    for(const k of [-1,1])kit.box([.34,.09,.03],[.14*k,.66,.643],cream,k*.61);
    kit.box([.86,.08,.05],[0,.16,.605],brass);
  }else{
    kit.bevel([.41,.28,.82],[0,.93,.42],steel,.055);
    kit.box([.28,.15,.15],[0,1.14,.65],brass);
    kit.box([.22,.1,.1],[0,.93,.84],0x93fff5);
    kit.cylinder(.64,1,[0,-.5,0],steel);
    kit.cylinder(.72,.09,[0,-.12,0],brass);
    kit.cylinder(.73,.08,[0,-.92,0],cream);
  }
  p.root.add(kit.mesh(cargoPaint()));
  const ready=new T.Mesh(new T.OctahedronGeometry(.13),lens(shield?0x71ffdf:0xffce62));
  ready.position.y=2;
  p.root.add(ready);
  return {root:p.root,ready};
}

// Reuse the street crew's proportions and the same mechanic during the shift.
// Short-lived beams are pooled here; no new lights, colliders or timers in saves.
export class SquadView{
  readonly root=new T.Group();
  private workers={shield:volunteer('shield'),watch:volunteer('watch')};
  private rivet=figure('repair');
  private walkers?:ReturnType<typeof figure>[];
  private trainee=figure('repair',0x52618a,0xa2eff8);
  private relief=volunteer('shield');
  private barrier=new T.Group();
  private seam=new T.Group();
  private beacon=new T.Mesh(new T.OctahedronGeometry(.18),lens(0xffdd6b));
  private radio=new T.Mesh(new T.OctahedronGeometry(.125),lens(0x66ffdf));
  private lines=Array.from({length:4},()=>({
    mesh:new T.Mesh(new T.CylinderGeometry(.028,.038,1,5),lens(0xffffff)),until:0
  }));
  private axis=new T.Vector3(0,1,0);
  private delta=new T.Vector3();
  private active?:Handover;
  constructor(){
    for(const p of [this.rivet,this.trainee])p.umbrella.visible=p.marker.visible=false;
    const board=new PaintedParts();
    for(const d of [-1,1]){
      board.bevel([.51,.26,.34],[0,.15,d*.91],steel,.03);
      board.box([.14,1.16,.14],[0,.68,d*.91],brass);
    }
    board.bevel([.13,.58,2.18],[0,.76,0],steel,.02);
    for(let i=-3;i<=3;i++)board.add(new T.BoxGeometry(.17,.42,.16).rotateX(-.45),[0,.76,i*.28],i%2?brass:cream);
    this.barrier.add(board.mesh(cargoPaint()));
    this.barrier.position.set(posts.alley,0,21.5);
    this.barrier.name='东巷 · 防撞挡板';
    this.relief.root.name='收工班 · 东巷接防';
    this.root.add(this.trainee.root,this.barrier,this.relief.root);
    const cover=new PaintedParts();
    cover.bevel([1.64,.07,.94],[0,.05,0],steel,.02);
    for(const sign of [-1,1]){
      cover.box([.128,.024,.84],[sign*.698,.09,0],brass);
      for(let i=-2;i<=2;i++)cover.box([.65,.032,.075],[0,.09,.14*i],0x748188);
    }
    this.seam.add(cover.mesh(cargoPaint()));
    this.seam.position.copy(seam);
    this.root.add(this.seam,this.rivet.root,this.workers.shield.root,this.workers.watch.root,
      this.beacon,this.radio,...this.lines.map(l=>l.mesh));
  }
  draw(h:Handover,cart:T.Vector3,time:number){
    this.root.visible=true;
    if(this.active!==h){
      this.active=h;
      this.lines.forEach(line=>line.until=0);
    }
    for(const role of ['shield','watch'] as const){
      const {root,ready}=this.workers[role],d=h.duties[role];
      root.visible=!!d.lane;
      if(d.lane){
        root.position.set(posts[d.lane],role==='shield'?.02:1,role==='shield'?22.6:19.9);
        root.rotation.y=d.lane==='bridge'?-1.84:1.84;
        ready.scale.setScalar(d.cooldown?.45:1);
        ready.rotation.y=time*2;
      }
    }
    this.relief.root.visible=!!h.plan?.last&&time>=33;
    if(this.relief.root.visible){
      const approach=Math.min(1,(time-33)/4);
      this.relief.root.position.set(reliefPost.x,.02+.045*Math.abs(Math.sin(time*8))*(1-approach),reliefPost.z+3.5*(1-approach));
      this.relief.root.rotation.y=Math.PI-1.32*approach;
      this.relief.ready.visible=h.relieved;
      this.relief.ready.scale.setScalar(h.reliefCooldown?.45:1);
      this.relief.ready.rotation.y=time*2;
    }
    this.barrier.visible=h.barrier;
    if(h.plan?.route==='bypass'&&!this.walkers){
      this.walkers=[figure('supper',0xb26739,0xd3d8c8),figure('supper',0x407989,0x87b4cf)];
      this.walkers.forEach((p,i)=>{
        p.root.name='分流行人 '+(i+1);
        p.marker.visible=false;
        this.root.add(p.root);
      });
    }
    this.walkers?.forEach((p,i)=>{
      p.root.visible=h.plan?.route==='bypass'&&time>=14;
      if(!p.root.visible)return;
      const t=h.checked?1-h.pedestrians/4:0;
      const stride=h.pedestrians?.5*Math.sin(time*9+i):0;
      p.root.position.set(102.25+1.7*i,.02,18.1+t*6.9);
      p.root.rotation.y=t===1?1.5:0;
      p.legs[0].rotation.x=stride;p.legs[1].rotation.x=-stride;
      p.umbrella.position.y=.065*Math.abs(stride);
    });
    const trainee=!!h.plan&&h.plan.crew.inspect!=='rivet';
    this.rivet.root.visible=!trainee;this.trainee.root.visible=trainee;
    const r=trainee?this.trainee:this.rivet;
    r.root.position.copy(h.rivet);
    r.root.rotation.y=h.checked?Math.PI/2:-.63;
    r.root.scale.y=h.checked?1:.83;
    const swing=h.walking?.5*Math.sin(time*10):0;
    r.legs[0].rotation.x=swing;r.legs[1].rotation.x=-swing;
    r.torso.rotation.x=h.checked?0:.22+.055*Math.sin(time*3);
    r.load.position.y=h.checked?0:-.37;
    this.beacon.position.copy(h.meeting).addScaledVector(this.axis,2.22+.1*Math.sin(time*4));
    this.beacon.rotation.y=time*2;
    this.beacon.material.color.setHex(h.checked?0x80ffe8:0xffdd6b);
    this.radio.visible=h.backup!=='solo'||h.reserve;
    this.radio.position.copy(cart).setY(2.15+.08*Math.sin(time*5));
    this.radio.material.color.setHex(h.reserve?0xffca54:h.backup==='guide'?0x74ffde:h.backup==='astra'?0x829aff:0xf9aaff);
    this.radio.rotation.y=time;
    for(const pulse of h.pulses){
      const l=this.lines.reduce((a,b)=>a.until<b.until?a:b);
      l.until=time+.24;
      this.delta.subVectors(pulse.to,pulse.from);
      l.mesh.scale.y=this.delta.length();
      l.mesh.position.copy(pulse.from).lerp(pulse.to,.5);
      l.mesh.quaternion.setFromUnitVectors(this.axis,this.delta.normalize());
      l.mesh.material.color.setHex(pulse.color);
    }
    for(const l of this.lines)l.mesh.visible=time<l.until;
  }
}
