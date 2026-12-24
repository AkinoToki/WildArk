import * as T from 'three';
import { PaintedBatch } from './PaintedBatch';
import { requests, type Request } from '../sim/neighborhood';
import { phaseIndex } from '../sim/climate';
import type { RecoverySnapshot,Vec3Like } from '../sim/types';
import { within } from '../sim/homestead';

const lanes=['supper','repair'] as const;
// Time is world time. Loading an old save, opening the map, leaving the area or
// revisiting the street never simulates a second delivery or rolls a new route.
export function shift(s:RecoverySnapshot,k:Request) {
  const baker=k==='supper', n=s.homestead?.neighbors;
  const evening=s.climate && phaseIndex(s.climate)>0;
  const wet=(s.climate?.front.state.rain??0)>.45;
  const local=(s.header.tick+(baker?0:90))%240;
  const going=local<40, back=local>=120&&local<160;
  const t=going?local/40:back?(160-local)/40:local<120?1:0;
  const working=n?.ticket?.kind===k;
  const location={x:110+(baker?-1:1)*(3.3+t*2.5),y:0,z:baker?25.7:24.9};
  const activity=working?(baker?'分装夜班饭盒':'铺设站台踏板'):wet?'撑伞巡街':evening?
    (baker?'给末班车留饭':'巡查沿街灯串'):(baker?'给街坊送面包':'检修旧轨道');
  const line=working?'货已收到，等忙完就给你回执。':n?.[k]?
    (baker?'昨晚的热饭，大家都说好。今天再留两份？':'有了新踏板，夜里推车也稳多了。'):
    (baker?'今夜有人值守，能在你家留两份热饭吗？':'推车总卡在轨边。还缺一块路基砖和一锭铁。');
  return {...location,activity,line,wet,working,evening,walking:going||back,
    heading:(baker?-1:1)*(going?1.57:back?-1.57:-.45)};
}
export function nearbyResident(s:RecoverySnapshot,feet:Vec3Like) {
  if(!s.homestead?.stops[1].restored||Math.abs(feet.x-110)>9)return;
  return lanes.find(k=>within(shift(s,k),feet,2.35));
}

// Two original small street figures. Baked clothing and tools share a material;
// the only moving parts are the boots, the body, and the carried parcel.
function figure(k:Request) {
  const baker=k==='supper', root=new T.Group();
  root.name=requests[k].person;
  const paint=new T.MeshStandardMaterial({vertexColors:true,roughness:.84});
  const mesh=(b:PaintedBatch)=>{
    const part=new T.Mesh(b.bake(),paint);
    part.castShadow=part.receiveShadow=true;
    root.add(part);
    return part;
  };
  const b=new PaintedBatch(),coat=baker?0xc9723c:0x387777, dark=0x293540,
    cap=baker?0xffe7bf:0xf7b830, skin=baker?0xffceaa:0xd7996d;
  b.add('trunk',coat,0,.69,0,.57,.65,.45);
  b.add('box',baker?0xf3dbb4:dark,0,.68,.204,.354,.45,.043);
  b.add('box',dark,0,.634,.237,.32,.11,.04);
  b.add('box',cap,0,.888,.211,.31,.034,.035);
  b.add('round',dark,0,1,0,.46,.11,.44);
  b.add('canopy',dark,0,1.25,-.056,.695,.674,.59);
  b.add('canopy',skin,0,1.23,.061,.6,.54,.555);
  b.add('canopy',cap,0,1.475,0,.755,.36,.695);
  b.add('round',cap,0,1.42,.048,.699,.072,.735);
  b.add('box',dark,0,1.476,.34,.117,.086,.056);
  b.add('box',0xffedbb,0,1.481,.37,.068,.047,.009);
  for(const d of [-1,1]){
    b.add('box',dark,d*.109,1.231,.315,.046,.085,.028);
    b.add('box',0xfff6dc,d*.11,1.254,.334,.021,.024,.01);
    b.add('canopy',dark,d*.269,1.251,.094,.13,.32,.22);
    b.limb([d*.204,.932,.014],[d*.314,.721,.256],.168,coat,'round');
    b.add('canopy',dark,d*.304,.744,.325,.148,.15,.148);
  }
  const torso=mesh(b);
  const tray=new PaintedBatch();
  tray.add('box',baker?0x975735:dark,0,.74,.36,.579,.21,.291);
  tray.add('box',cap,0,.815,.36,.6,.043,.31);
  for(const x of [-.18,0,.18])tray.add(baker?'canopy':'box',baker?0xedaa55:0x84949b,x,.866,.36,.16,.108,.24);
  const load=mesh(tray);
  const legs=[-1,1].map(d=>{
    const q=new PaintedBatch();
    q.add('round',dark,d*.126,-.18,0,.148,.36,.151);
    q.add('box',0x202939,d*.126,-.373,.032,.178,.153,.265);
    q.add('box',coat,d*.126,-.288,.086,.162,.045,.028);
    const leg=mesh(q);leg.position.y=.46;return leg;
  });
  const rain=new PaintedBatch();
  rain.add('round',dark,.31,1.28,.12,.028,1.15,.028);
  rain.add('spire',coat,.06,1.87,.03,1.46,.41,1.46);
  rain.add('hex',cap,.06,1.67,.03,1.46,.046,1.46);
  const umbrella=mesh(rain);
  const sign=new PaintedBatch();
  sign.add('bud',0x92ffe1,0,2.31,0,.21,.32,.21);
  const marker=mesh(sign);
  marker.material=new T.MeshStandardMaterial({vertexColors:true,emissive:0x53cdb7});
  return {root,legs,umbrella,torso,load,marker};
}
// These are the street's public record of the first completed jobs. Both
// meshes lie outside the walking lane or flush with it. Replays add no copies.
function improvements() {
  const mat=new T.MeshStandardMaterial({vertexColors:true,roughness:.79});
  const counter=new PaintedBatch(),deck=new PaintedBatch();
  counter.add('box',0x75422a,0,.43,0,1.28,.84,.62);
  for(const d of [-1,1]){
    counter.add('box',0x364040,d*.55,.43,0,.078,.86,.66);
    counter.add('box',0xf2c568,d*.55,.64,.334,.078,.19,.015);
  }
  counter.add('box',0xffe5bf,0,.86,0,1.34,.058,.7);
  counter.add('box',0x9c4c34,0,.794,.32,1.34,.116,.035);
  for(const d of [-.42,0,.42]){
    counter.add('box',0x9b6332,d,.955,0,.39,.13,.535);
    for(const z of [-.13,.13]){
      counter.add('canopy',0xffbf62,d,1.045,z,.34,.22,.236);
      for(const x of [-.064,.064])counter.add('box',0xffebbb,x+d,1.142,z,.03,.018,.132,.4);
    }
  }
  const table=new T.Mesh(counter.bake(),mat);
  table.position.set(108.05,0,24.22);table.name='夜班供餐台';
  for(let i=-3;i<=3;i++){
    const x=i*.43;
    deck.add('box',0x606f75,x,.045,0,.416,.092,1.57);
    for(const d of [-1,1]){
      deck.add('box',0xe2b151,x,.095,d*.69,.364,.014,.11);
      deck.add('round',0x263439,x,.095,d*.53,.065,.018,.065);
    }
  }
  const ramp=new T.Mesh(deck.bake(),mat);
  ramp.position.set(113.5,0,23.47);ramp.name='检修踏板';
  table.castShadow=table.receiveShadow=ramp.receiveShadow=true;
  return [table,ramp];
}
export class StreetNeighbors {
  private works?:ReturnType<typeof improvements>;
  private people?:ReturnType<typeof figure>[];
  private last=-1;
  constructor(private scene:T.Scene){}
  update(s:RecoverySnapshot,feet:Vec3Like,trial:boolean){
    const visible=!trial && !!s.homestead?.stops[1].restored && Math.hypot(feet.x-110,feet.z-24)<52;
    if(!visible){
      if(this.people)for(const p of this.people)p.root.visible=false;
      this.works?.forEach(m=>m.visible=false);
      this.last=-1;return;
    }
    if(!this.people) {
      this.people=lanes.map(k=>figure(k));
      this.scene.add(...this.people.map(p=>p.root));
    }
    const n=s.homestead?.neighbors;
    if(!this.works&&(n?.supper||n?.repair)){
      this.works=improvements();
      this.scene.add(...this.works);
    }
    this.works?.forEach((m,i)=>m.visible=!!n?.[lanes[i]]);
    if(this.last===s.header.tick&&this.people[0].root.visible)return;
    this.last=s.header.tick;
    this.people.forEach((p,i)=>{
      const a=shift(s,lanes[i]);
      p.root.visible=true;p.root.position.set(a.x,.025,a.z);
      const near=within(a,feet,2.35);
      p.root.rotation.y=near?Math.atan2(feet.x-a.x,feet.z-a.z):a.heading;
      const phase=s.header.tick*.49;
      const swing=a.walking?.51*Math.sin(phase):0;
      p.legs[0].rotation.x=swing;p.legs[1].rotation.x=-swing;
      p.torso.position.y=.043*Math.abs(swing);
      p.load.position.y=p.torso.position.y+(a.working&&!a.walking?.042*Math.sin(phase):0);
      p.umbrella.visible=a.wet;
      p.marker.visible=near||a.working;
      p.marker.rotation.y=phase*.22;
    });
  }
}
