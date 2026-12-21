import * as T from 'three';
import type { PhysicsWorld,SandboxBody } from '../../physics/PhysicsWorld';
import { MineCircuit } from '../sim/mineCircuit';
import { construction,ink,steel,plate,rust,brass,ivory,blue,rock,teal,type Construction,type Sign } from './MineConstruction';
import { mechanismView } from './MineMachinery';
import { pitWater } from './QuarryLight';

const pi=Math.PI;
function runway(a:Construction){
  const {box,floor,guard,grade,pipe,bar,glow,placard,solid}=a;
  floor(98,132,-41.6,-36,-12);
  guard(98,-41.52,131.8,-41.52,-12);
  guard(98,-36.12,100.8,-36.12,-12);guard(105.2,-36.12,131.8,-36.12,-12);
  // Overhead travelling crane. The rails continue over the transfer bay.
  for(const z of [-41.35,-35.88]){
    box(115,-6.35,z,34,.79,.28,rust);
    for(const dy of [-.4,.4])box(115,-6.35+dy,z,34,.13,.62,steel);
    box(115,-11.99,z+.35*(z<-40?1:-1),34,.024,.124,brass);
    for(let i=0;i<5;i++){
      const x=106.7+i*5.92;
      solid(x,-9.22,z,.24,5.7,.26,'天车梁柱',steel);
      bar([x,-8.3,z],[x+1.72,-6.67,z],.17,rust);
      box(x,-11.43,z,.31,1.14,.32,brass);
      bar([x,-12.65,z],[x+2.96,-14.31,z],.23,steel);
      bar([x+2.96,-14.31,z],[x+5.92,-12.65,z],.23,steel);
      if(z<-40) {
        box(x,-6.91,-38.6,.25,.25,5.66,ink);
        glow(x,-7.06,-38.6,.17,.09,1.55);
        pipe([x,-14.36,z],[x,-36.7,z],.51,steel);
      }
    }
  }
  for(const x of [113.2,115.58]) {
    box(x,-5.33,-36.7,.68,1.01,10.37,brass);
    for(const z of [-41,-36]){box(x,-5.82,z,1.1,.27,1.88,ink);box(x,-5.51,z,1.29,.62,.8,rust);}
  }
  box(114.4,-4.65,-33,4,.72,2.68,steel);
  for(const x of [113.7,115.1]){
    pipe([x,-5.07,-33],[114.4,-10.7,-33],.085,ink);
  }
  box(114.4,-10.7,-33,1.1,.72,.63,brass);
  for(let i=0;i<8;i++){
    const v=(j:number):[number,number,number]=>[114.4+.46*Math.cos(j*.55),-11.5+.46*Math.sin(j*.55),-33];
    pipe(v(i+2),v(i+3),.135,steel);
  }
  placard(8,98.25,-8.38,-38.77,-pi/2,4.7);
  placard(9,129.48,-8.56,-38.74,-pi/2,4.7);
  placard(10,103,-9.01,-36.1,pi,3.68);
  for(const x of [100.84,105.16])box(x,-10.31,-36.03,.16,3.4,.16,steel);
  for(const z of [-36.31,-36.73])box(103,-11.974,z,4.35,.038,.117,brass);
  floor(99.24,106.76,-13,-5,-22,0x506469);
  for(const x of [99.35,106.65])guard(x,-13,x,-5,-22);
  for(const z of [-12.89,-5.11]){
    guard(99.35,z,100.8,z,-22);guard(105.2,z,106.65,z,-22);
    for(const x of [99.56,106.44]){
      pipe([x,-36,z],[x,-22.35,z],.59,steel);
      pipe([x,-22.88,z],[x,-22.42,z],.8,rust);
      bar([x,-26,z],[x>103?103.2:102.8,-22.48,z],.24,rust);
    }
  }
  floor(100.8,105.2,1,9,-22);
  for(const x of [100.89,105.11])guard(x,1,x,9,-22);
  for(const z of [-18.89,.93])for(const x of [101.1,104.9]){
    box(x,-22.54,z,.46,1.05,.63,ink);glow(x,-21.97,z,.34,.06,.42,0xf7b847);
  }
  placard(10,103,-19.04,8.97,0,3.8);
  for(const x of [100.97,105.03])box(x,-20.45,8.88,.13,3.18,.16,steel);
  placard(13,103,-19.11,-5.07,pi,3.83);
  for(const x of [100.97,105.03])box(x,-20.46,-5.02,.14,3.16,.14,steel);
}
function shoal(a:Construction,root:T.Group,time:T.IUniform<number>){
  const {pieces,box,bar,glow,pipe,placard,guard,grade,floor,solid}=a;
  floor(99,105.6,9,16.4,-22);
  guard(99,16.29,105.6,16.29,-22);guard(99,9.1,100.8,9.1,-22);
  grade(105.6,12.7,117.6,12.7,-22,-27,7.4,0x85796b);
  guard(109.4,11.49,117.43,11.49,-23.58,-26.93,brass);
  for(const z of [12.14,15.72])bar([105.6,-21.936,z],[117.6,-26.936,z],.065,brass);
  floor(117.6,132,8,17.58,-27,0x557576);
  guard(117.75,8.15,131.9,8.15,-27,-27,steel);
  placard(12,99.55,-19.02,12.84,-pi/2,4.64);
  for(const z of [10.2,15.6])box(99.64,-20.51,z,.15,3.28,.16,steel);
  for(const x of [119,123.6,128]){
    box(x,-26.94,8.94,1.7,.14,.61,steel);
    box(x,-26.76,8.94,.61,.27,.38,ink);
    glow(x,-26.6,8.94,.44,.063,.3,0x90fff6);
  }
  // A torn sample seal on a washed-up case matches the rail manifest.
  solid(123.54,-26.6,14.92,1.24,.8,.84,'河滩样本箱',0x67564a);
  box(123.54,-26.17,14.92,1.29,.13,.89,ivory);
  for(const x of [123.07,124.01])box(x,-26.54,14.92,.082,.87,.93,ink);
  box(123.54,-26.52,14.437,.6,.31,.06,ivory);
  box(123.54,-26.41,14.392,.13,.52,.074,brass);
  glow(123.54,-26.09,14.91,.19,.055,.36,0xf9cb6a);
  // The bed of the underground stream is shallow here. A dry route runs
  // beside the glowing calcite rather than under the machine collision hull.
  const stream=pitWater(time);stream.name='F · 浅滩水道';stream.scale.set(14.2/53,2.48/64,2.48/64);
  stream.position.set(124.76,-26.944,16.06);root.add(stream);
  for(let j=0;j<4;j++){
    const x=119.62+j*3.48;
    solid(x,-26.42,16.8,1.88,1.2,1.24,'河滩石脊',rock);
    pieces.add('rock',0x627e86,x,-26.14,16.8,3.81,2.3,3.5,j*.43);
    for(let i=0;i<7;i++){
      const u=i*2.4;
      pieces.add('spire',i%2?0x8dc5d2:0xa8d6cc,x+.94*Math.cos(u),-25.55,16.71+.63*Math.sin(u),
        .44+i*.057,1.83+.57*(i%4),.54,i,.14*Math.sin(u),.4*Math.cos(u));
    }
  }
  for(let i=0;i<12;i++){
    const x=118+i*1.13;
    pieces.add('rock',0x4c6970,x,-27.02,14.97+Math.sin(4*i)*.37,1.42,.24+i%3*.07,1.36,i);
    pieces.add('spire',0x46616b,x,-8.81,16.45,1.19,5.9+(i%4),1.29,0,pi);
  }
  for(const y of [-24.1,-23.44]){
    pipe([129.7,y,17.49],[117.9,y,17.49],.44,y< -24?blue:rust);
    for(const x of [118.1,121.2,124.3,127.4])pipe([x,y,17.49],[x+.16,y,17.49],.63,steel);
  }
  placard(11,129.52,-23.55,12.28,-pi/2,5);
  placard(14,130.53,-23.55,12.28,pi/2,5);
}

function eastBay(a:Construction){
  const {box,pipe,bar,glow,placard,guard,grade,floor,solid,pieces}=a;
  // An independent cut in the rock. Leave the two old piers on either
  // side of the east wall so the first view still frames the excavator.
  solid(148,-1.73,-12.6,32,1.23,65.2,'辅井覆岩',ink);
  solid(164.5,-19,-12.6,1.3,37,65,'辅井东壁',rock);
  for(const z of [-44,19])solid(148,-19,z,32.5,37,1.8,'辅井隔岩',rock);
  floor(132,164,-43,18,-38,ink);
  floor(132,163.9,-43.1,-32,-12);
  floor(132,163.9,8,13.5,-27);
  floor(151,158,-16,-8,-20);
  for(const z of [-31.93,7.93]){
    const y=z<0?-12:-27;
    guard(132,z,134.65,z,y);guard(139.35,z,152.68,z,y);guard(157.32,z,163.7,z,y);
  }
  grade(137,-32,137,8,-12,-27,4.7);
  grade(155,-32,155,-16,-12,-20,4.64);
  grade(155,-8,155,8,-20,-27,4.64);
  guard(151.12,-16,151.12,-8,-20);
  for(const z of [-15.91,-8.09]){
    guard(151,z,152.68,z,-20);guard(157.32,z,158,z,-20);
  }
  // Large equipment supports and pipe trunks span the dark spillway.
  for(const x of [134,140,152,158]){
    for(const z of [-31.3,-17,-7,7.42]){
      const h=(x<145? -12-(z+32)*.375:z< -30?-12:z>6?-27:-20);
      pipe([x,-37.7,z],[x,h-.65,z],.54,steel);
      for(let i=0;i<3;i++)pipe([x,h-1.6-i*2.9,z],[x,h-1.29-i*2.9,z],.69,rust);
    }
    box(x,-4.47,-12,.42,1.2,61,rust);
  }
  for(const z of [-31.55,-22,-12.21,-2,7.55]){
    const y=-12-(z+32)*.375;
    box(147,-5.18,z,32,.67,.38,steel);
    for(const x of [134.28,139.66,152.24,157.72]){
      if(x>157 && z===-12.21)continue;
      box(x,(-5+y)/2,z,.17,-y-5,.19,steel);
      bar([x,y+.24,z],[x+(x<140?137-x:155-x)*.38,y-.65,z],.17,rust);
      box(x,y+1,z,.24,.76,.24,brass);
    }
    for(const x of [137,155]){
      box(x,y+4.64,z,5.69,.26,.22,ink);
      glow(x,y+4.47,z,2.7,.095,.15,z===-12.21?0xaffff1:0xffda92);
    }
  }
  for(const x of [143,147.4,150]){
    pipe([x,-30.1,-39],[x,-30.1,12.56],1.45,blue);
    for(let j=0;j<12;j++){
      const z=-36+j*4.2;
      pipe([x,-30.1,z],[x,-30.1,z+.21],1.81,steel);
    }
    for(const z of [-27.9,.9]){
      pipe([x,-36,z],[x,-3.3,z],1.24,x===147.4?rust:steel);
      for(let j=0;j<7;j++){
        const y=-33+j*4.5;
        pipe([x,y,z],[x,y+.29,z],1.62,j%3===2?brass:ink);
      }
    }
  }
  // Ledges stay clear of the walking surfaces and main transit corridors.
  for(let i=0;i<8;i++){
    for(let j=0;j<5;j++){
      const x=134+4*i,z=j%2?-42.96:18.1,y=-33+j*6;
      if(j%2===0 && y>=-25)continue;
      pieces.add('rock',j%3===0?0x41535a:0x695c54,x,y,z,9,8,3.1,i*.34);
    }
    const z=-31+i*5.2;
    pieces.add('rock',rock,132,-13-i*.28,z,3.6,13,9,i*.6);
  }
  // Signs identify both ends of each alternative, including the short C–E ramp.
  for(const x of [137,155]){
    placard(x===137?11:15,x,-8.49,-32.27,pi,4.15);
    placard(x===137?9:15,x,-23.59,8.18,0,4.15);
    placard(x===137?9:15,x,-8.49,-32.08,0,4.15);
    placard(x===137?11:15,x,-23.59,7.99,pi,4.15);
  }
  for(const x of [132.55,138.24,145.88,153.7,161.48]){
    box(x,-8.23,-42.68,.42,7.54,.52,steel);
    box(x,-5.14,-37.86,.49,.33,10.25,steel);
    box(x,-5.14,12.55,.45,.52,10.34,steel);
    glow(x,-5.34,-36.78,.25,.094,2.76,0xffd090);
  }
  placard(16,132.22,-8.5,-38.8,pi/2,4.7);
  for(const x of [141,151]){
    for(const dx of [-2.45,2.45]){
      pipe([x+dx,-11.83,-41.78],[x+dx,-6.29,-41.78],.42,steel);
      pipe([x+dx,-6.29,-41.78],[x+dx,-6.29,-42.98],.42,steel);
      for(let i=0;i<4;i++)pipe([x+dx,-11.51+1.34*i,-41.78],[x+dx,-11.39+1.34*i,-41.78],.57,rust);
    }
    box(x,-11.975,-35.21,2.33,.042,.16,brass);
    box(x,-26.974,10.03,2.33,.042,.16,brass);
    for(const dx of [-1.09,1.09])for(const z of [-35.21,10.03])
      box(x+dx,z<0?-11.982:-26.982,z,.139,.036,.97,brass);
  }
  for(let i=0;i<2;i++){
    const y=i?-27:-12,z=i?11.96:-33.85;
    box(148,y+.014,z,31.5,.03,.35,ink);
    for(let j=0;j<128;j++)box(132.37+j*.246,y+.034,z,.118,.028,.32,plate);
    for(let j=0;j<12;j++)box(133.3+j*2.59,y+.01,z+(i?-1:1)*2.42,.034,.02,4.42,steel);
  }
  // The narrow maintenance pool has its own level and no connection to
  // lake physics. A guard line keeps the entire return lane walkable.
  guard(132,13.43,163.82,13.43,-27);
  for(const x of [132.24,137,145.95,155,163.44]){
    box(x,-20.5,17.7,.51,34,.47,steel);
    box(x,-22.15,15.43,.31,.35,5.32,steel);
    glow(x,-22.41,14.43,.21,.16,2.73,0x88e6fa);
  }
  for(const z of [17.5,13.67])box(147.92,-31.38,z,31.94,.64,.22,rust);
  box(147.92,-31.73,15.76,31.94,.45,4.52,ink);
  box(148,-22.27,17.65,32,.48,.34,steel);
  box(146,-22.39,14,31,.21,.21,steel);
  for(const x of [139.1,142.9,149.1,152.9]) {
    box(x,-27.13,16.31,.21,8.17,.23,steel);
    for(let i=0;i<9;i++)box(x,-27.06-.41*i,16.14,.28,.088,.12,i%2===0?brass:ivory);
  }
}

export function buildMineAnnex(w:PhysicsWorld,root:T.Group,solids:SandboxBody[],time:T.IUniform<number>,
  sign:(g:T.Group)=>Sign) {
  const rim=new T.Group(),east=new T.Group();
  rim.name='B · 天车栈道 / F · 暗河滩';east.name='CDE · 辅井';
  root.add(rim,east);
  const a=construction(w,solids,rim,sign(rim)),b=construction(w,solids,east,sign(east));
  runway(a);shoal(a,rim,time);eastBay(b);
  const sensor=(x:number,y:number,z:number,name:string)=>b.collider(x,y,z,3.08,3.06,1.67,name,['Mechanical','Freezable']).state;
  const circuit=new MineCircuit([sensor(141,-10.18,-40.25,'西卷筒'),sensor(151,-10.18,-40.25,'东卷筒')],
    sensor(141,-25.34,15.69,'进水阀'),sensor(151,-25.34,15.69,'排水口'));
  // The upper gangway folds against the crane landing when inactive. This
  // leaves the first view over the wheel unobstructed. Enable its actual
  // Rapier slope and side rails together with the two centre spans.
  const upper=new T.Group(),ramp=new T.Group();upper.add(ramp);rim.add(upper);
  upper.position.set(0,-12,-36);ramp.position.set(0,12,36);
  const first=solids.length;
  const parts=construction(w,solids,ramp,sign(ramp));
  parts.grade(103,-36,103,-19,-12,-22,4.4);
  parts.glow(103,-22.04,-19.04,3.68,.097,.08,0x98fff5);
  parts.finish();
  const deck=solids.slice(first);
  let wasOpen:boolean|undefined;
  const view=mechanismView(w,a,b,rim,east,circuit,time);
  a.finish();b.finish();
  return {circuit,
    show(state:Parameters<typeof view.show>[0],rise=0) {
      upper.visible=circuit.bridge>0;
      upper.scale.y=upper.scale.z=Math.max(.001,circuit.bridge);
      if(wasOpen!==circuit.open){
        for(const body of deck)body.collider.setEnabled(circuit.open);
        wasOpen=circuit.open;
      }
      view.show(state,rise);
    }
  };
}
