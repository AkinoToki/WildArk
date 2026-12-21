import * as T from 'three';
import { SurfacePaint as Paint } from '../visuals/Weathering';
import { CanyonBatch, rot, type P } from './CanyonBatch';
import { spillway as plan } from './SpillwayPlan';

const {x,half,toe,back,islandZ:cz,cut,rx,rz}=plan;
const moss=[0x647438,0xa7ba55,0x90ac65,0x6a9c69];
const stone=[0x8a877a,0xb7b7a4,0x506068,0x495961,0x64747b];

// The pale remnants of a service landing and storm rubble lie flush with the
// existing ground. Leave the centre clear and keep the entire plot buildable.
export function floodShore(parent:T.Group) {
  const b=new CanyonBatch();
  let seed=6127;
  const rand=()=> (seed=seed*16807%2147483647)/2147483647;
  const pick=(tones:number[])=>tones[Math.floor(tones.length*rand())];
  const grass=(a:number,z:number,r:number)=>{
    for(let i=0;i<8;i++) {
      const u=a+r*(rand()-.5), v=z+r*(rand()-.5), h=.064+rand()*.173;
      b.flake([u,.004,v],[u+.049,.004,v+.014],[u+.083,h,v+.07*rand()],pick(moss));
    }
  };
  // Broken paving, grass and low stones interrupt the lip at the waterline.
  const line=(a:number,z:number,c:number,d:number)=>{
    const length=Math.hypot(c-a,d-z);
    const dx=(c-a)/length,dz=(d-z)/length;
    const yaw=Math.atan2(-dz,dx);
    const at=(u:number,y:number,v:number):P=>[a+dx*u+dz*v,y,z+dz*u-dx*v];
    for(let u=0;u<length;){
      const width=1.06+1.92*rand();
      const fall=.013+rand()*.04;
      b.box(at(u+width/2,-.052,.49+rand()*.18),[width-.027,.118+fall,.95],
        pick(stone),rot(.009,yaw+.061*rand(),.008),Paint.MossySlate);
      if(rand()>.67) b.box(at(u+.41,.069,.64),[.73,.008,.095],0xb69353,rot(0,yaw),Paint.Enamel);
      u+=width;
    }
    for(let i=0;i<length*1.3;i++){
      const u=length*rand(), side=rand()>.48 ? 1.12 : -.09;
      if(Math.abs(a+u*dx-x)<2.7 && z<36) continue;
      const r=.2+rand()**2*1.09;
      if(rand()<.71){
        const centre=at(u,.03,side+rand()-.44);
        for(let k=0;k<3;k++){
          b.stone([centre[0]+(rand()-.5)*r,centre[1],centre[2]+(rand()-.5)*r],[r*(.71+rand()),
            .056+.103*rand(),r*.83],k===2?pick(moss):pick(stone),rot(.024,rand()*6,-.049),
            k===2 ? Paint.Growth : Paint.Slate);
        }
        grass(centre[0],centre[2],r);
      }
    }
  };
  const lo=x-half,hi=x+half;
  line(lo,back,lo,toe+cut);
  line(lo,toe+cut,lo+cut,toe);
  line(lo+cut,toe,hi-cut,toe);
  line(hi-cut,toe,hi,toe+cut);
  line(hi,toe+cut,hi,back);

  const ellipse=(a:number,r:number,height:number):P=>[x+rx*r*Math.cos(a),height,cz+rz*r*Math.sin(a)];
  for(let i=0;i<22;i++) {
    const a=i*Math.PI/11+.018,end=a+Math.PI/11-.026;
    const r=1.+.1*rand();
    const p=ellipse(a,r,.048),q=ellipse(end,r,.046);
    const k=ellipse(a,.82,.015),j=ellipse(end,.82,.015);
    const tone=pick([0xcbc6ab,0xbbbda8,0xd3d1ba,0xdedecf]);
    b.flake(k,j,p,tone,Paint.Concrete);
    b.flake(p,j,q,tone,Paint.Concrete);
    b.flake(p,q,ellipse(a,r+.088,-.018),0x737e7a,Paint.Slate);
    if(i%4===0 || i%7===1) {
      for(let f=0;f<4;f++){
        const u=a+(rand()-.5)*.28;
        const w=.16+rand()*.6;
        b.stone(ellipse(u,.95+rand()*.32,.032),[w,.063+rand()*.1,w*.69],pick(stone),
          rot(.06,rand()*5,.071),Paint.MossySlate);
      }
    }
  }
  // Broken pale capstones catch the light around two surviving cleats.
  // Keep them low and outside the walking line across the service landing.
  for(const [angle,n] of [[.18,5],[2.63,7],[-2.04,4]]) {
    for(let i=0;i<n;i++) {
      const a=angle+.51*(rand()-.5);
      const size=.21+.51*rand()**2;
      const at=ellipse(a,.73+rand()*.42,.051);
      const q=rot(rand()*.14,a+rand()*.4-.2,.23*rand()-.08);
      const tint=pick([0xc7b998,0x81918b,0xe4dcc4,0xbfb5a4]);
      if(i%4===1) b.box(at,[size,.06+.14*rand(),.51*size],tint,q,Paint.Concrete);
      else b.stone(at,[size*1.43,.056+.19*rand(),.77*size],tint,q,Paint.Concrete);
      if(i===0) grass(at[0],at[2],size);
    }
  }
  // Strips of oxidised channel and worn mooring keys, just below boot height.
  for(const [a,z,angle] of [[171.3,36.9,-.63],[167.24,35.32,.36],[169.56,38.11,-1.53]]) {
    b.box([a,.056,z],[.91,.074,.25],0x827a68,rot(.017,angle,.029),Paint.Steel);
    for(const dx of [-.33,.33]) b.box([a+Math.cos(angle)*dx,.086,z-Math.sin(angle)*dx],
      [.086,.043,.084],0x493936,rot(0,angle),Paint.Steel);
  }
  b.finish(parent,'白汀湾 · 水磨石与沉积带',false);
}
