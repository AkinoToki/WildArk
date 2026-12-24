import * as T from 'three';
import type { PhysicsWorld } from '../../physics/PhysicsWorld';
import { minePowered,type MineCircuit,basinCapacity } from '../sim/mineCircuit';
import type { RecoverySnapshot } from '../sim/types';
import { batchMesh,ink,steel,plate,rust,brass,ivory,blue,teal,type Construction } from './MineConstruction';
import { PaintedBatch } from './PaintedBatch';
import { pitWater } from './QuarryLight';

const pi=Math.PI;
// One draw per moving reference frame. A colour upload is only needed
// on state transitions, not on every tick of a fully stationary lamp.
function signals(root:T.Group) {
  const group=new T.InstancedMesh(new T.BoxGeometry(1,.17,.12),
    new T.MeshBasicMaterial({fog:false,toneMapped:false}),12);
  group.name='04 · 设备指示灯';
  group.count=0;
  group.matrixAutoUpdate=false;
  root.add(group);
  const tint=new T.Color();
  return (x:number,y:number,z:number,width:number,rot=0)=>{
    const index=group.count++;
    const m=new T.Matrix4().makeRotationY(rot).scale(new T.Vector3(width,1,1)).setPosition(x,y,z);
    group.setMatrixAt(index,m);
    let last=-1;
    return (active:boolean,busy=false)=>{
      const hex=active?0x6cffe2:busy?0x85dcff:0xffa436;
      if(last===hex)return;
      group.setColorAt(index,tint.setHex(hex));
      group.instanceColor!.needsUpdate=true;
      last=hex;
    };
  };
}
type Signal=ReturnType<typeof signals>;

function brake(indicator:Signal,a:Construction,root:T.Group,x:number,index:number) {
  const {box,pipe,placard,bar}=a;
  const y=-10.18,z=-40.25;
  box(x,-11.8,z,4.68,.41,3.93,ink);
  for(const s of [-1,1]){
    box(x+s*1.83,y-.23,z,.42,3.05,1.57,steel);
    box(x+s*1.83,y+.64,z+.61,.53,1.18,.57,ivory);
    box(x+s*1.83,y+.55,z+.94,.35,.36,.11,rust);
    bar([x+s*1.88,-11.74,z+1.66],[x+s*1.88,y+.62,z],.24,rust);
    box(x+s*1.69,-11.7,z+1.51,1.07,.12,.33,brass);
    pipe([x+s*.85,y-.25,z-.55],[x+s*.85,-4.68,z-.55],.096,ink);
    pipe([x+s*.85,-4.66,z-.55],[x+s*.85,-4.51,z+6.5],.105,ink);
    pipe([x+s*.85-.24,-4.68,z],[x+s*.85+.24,-4.68,z],1.4,rust);
  }
  box(x,y+1.95,z,4.03,.25,1.94,ink);
  placard(17+index,x,y+2.54,z+.85,0,3.82);
  const light=indicator(x,y+1.93,z+1.011,3.8);
  const reel=new PaintedBatch();
  reel.add('round',steel,0,0,0,2.08,1.44,2.08,0,pi/2);
  for(let i=0;i<7;i++)reel.add('round',i%2===0?ink:steel,0,0,-.69+i*.158,2.29,.13,2.29,0,pi/2);
  for(const dz of [-.78,.67])reel.add('round',rust,0,0,dz,3.03,.27,3.03,0,pi/2);
  reel.add('round',ink,0,0,.818,2.51,.16,2.51,0,pi/2);
  for(let i=0;i<8;i++){
    const t=i*pi/4;
    reel.add('box',i===0?ivory:brass,.91*Math.cos(t),.91*Math.sin(t),.951,.97,.18,.21,0,0,t);
    reel.add('hex',steel,1.32*Math.cos(t),1.32*Math.sin(t),.823,.145,.127,.145,0,pi/2);
  }
  reel.add('hex',ivory,0,0,1.03,1.21,.29,1.21,0,pi/2);
  reel.add('hex',ink,0,0,1.204,.88,.13,.88,0,pi/2);
  reel.add('box',brass,0,0,1.295,.16,.67,.12);
  const wheel=batchMesh(reel);
  wheel.position.set(x,y,z);root.add(wheel);
  return (c:MineCircuit)=>{
    wheel.rotation.z=c.phase[index]*(index?-1:1);light(!c.rpm[index],c.rpm[index]<(index?54:42));
  };
}

function pump(indicator:Signal,a:Construction,root:T.Group,c:MineCircuit,time:T.IUniform<number>) {
  const {box,pipe,placard}=a;
  for(const x of [141,151]){
    const fill=x===141,color=fill?blue:rust;
    pipe([x,-31.42,16.59],[x,-19.68,16.59],1.81,color);
    pipe([x,-19.68,16.59],[x+(fill?-9:12.7),-19.68,16.59],1.81,color);
    for(let i=0;i<5;i++)pipe([x,-30.33+2.36*i,16.59],[x,-30.06+2.36*i,16.59],2.18,steel);
    pipe([x,-25.34,15.24],[x,-25.34,17.41],3.21,steel);
    pipe([x,-25.34,15.01],[x,-25.34,15.34],3.03,fill?blue:brass);
    pipe([x,-25.34,14.85],[x,-25.34,15.07],2.64,ink);
    for(let i=0;i<12;i++) {
      const p=i*pi/6;
      const dx=1.429*Math.sin(p),dy=1.429*Math.cos(p);
      pipe([x+dx,-25.34+dy,14.9],[x+dx,-25.34+dy,15.11],.113,ivory);
    }
    box(x,-23.61,15.05,4.38,.29,.33,ink);
    placard(fill?19:20,x,-23.01,14.81,pi,4.2);
  }
  // Float gauge remains visible over the railing even when the player
  // cannot see the bottom of the sump from the shoulder camera.
  box(146,-25.36,16.67,1.28,4.41,.57,ink);
  for(const x of [145.45,146.55])box(x,-25.36,16.35,.12,4.28,.13,ivory);
  for(let i=0;i<=10;i++)box(146.36,-26.96+i*.33,16.28,i%5?.19:.43,.051,.065,brass);
  const gauge=new T.Mesh(new T.BoxGeometry(.44,1,.099),new T.MeshBasicMaterial({color:0x68def6,fog:false}));
  gauge.position.set(145.93,-25.3,16.24);
  root.add(gauge);
  const inletLamp=indicator(141,-23.61,14.86,3.99);
  const outletLamp=indicator(151,-23.61,14.86,3.99);
  const gate=new PaintedBatch(),disc=new PaintedBatch(),plug=new PaintedBatch();
  for(let i=0;i<8;i++){
    const t=i*pi/4;
    gate.add('box',blue,Math.cos(t)*.73,Math.sin(t)*.73,0,1.02,.31,.17,0,0,t+.37);
    disc.add('box',brass,Math.cos(t)*.64,Math.sin(t)*.64,0,.95,.16,.15,0,0,t);
    plug.add('rock',i%2?0x99e1fa:0x55a4cc,.75*Math.cos(t),.75*Math.sin(t),0,1.42,1.37,1,i,.5,t);
  }
  for(const target of [gate,disc]){
    target.add('hex',ivory,0,0,-.054,.88,.28,.88,0,pi/2);
    target.add('hex',ink,0,0,-.22,.39,.21,.39,0,pi/2);
  }
  plug.add('canopy',0xaddded,0,0,0,1.86,1.84,1.4);
  const feeder=batchMesh(gate),rotor=batchMesh(disc),ice=batchMesh(plug);
  feeder.position.set(141,-25.34,14.79);rotor.position.set(151,-25.34,14.79);ice.position.set(151,-25.34,14.46);
  const level=pitWater(time);level.name='E · 集水井液位';
  level.scale.set(31.69/53,4.41/64,4.41/64);level.position.set(147.9,-27.07,15.75);
  const jet=new T.Mesh(new T.CylinderGeometry(.37,.64,1,12),new T.MeshBasicMaterial({
    color:0x66e4fe,transparent:true,opacity:.66,depthWrite:false,fog:false}));
  pipe([141,-26.5,16.4],[141,-26.5,14.6],.73,blue);
  root.add(feeder,rotor,ice,level,jet);
  return (s:RecoverySnapshot)=>{
    const h=-31.16+c.water/basinCapacity*4.09;
    level.position.y=h;
    gauge.scale.y=.07+3.26*c.water/basinCapacity;
    gauge.position.y=-27+gauge.scale.y*.5;
    jet.visible=c.inletFlow>0;jet.scale.y=-26.5-h;
    jet.position.set(141,(-26.5+h)/2,14.57);
    feeder.rotation.z=c.inletAngle;
    ice.visible=!s.drain04 && !c.thawed;
    rotor.rotation.z=c.pumpAngle;
    inletLamp(!c.inletFlow);
    outletLamp(!!s.drain04 || !!c.outletFlow,!c.thawed);
  };
}

function extension(w:PhysicsWorld,a:Construction,root:T.Group,z:number,dir:number){
  const span=new PaintedBatch();
  span.add('box',steel,0,-.23,0,4.36,.46,6);
  for(let i=0;i<12;i++)span.add('box',i===11?brass:plate,0,-.021,-2.75+.5*i,3.88,.072,.469);
  const bodies=[a.collider(103,-22.23,z,4.36,.46,6,'伸缩检修桥')];
  for(const x of [-2.07,2.07]){
    span.add('box',brass,x,.96,0,.075,.081,6);
    span.add('box',ink,x,.48,0,.069,.067,6);
    span.add('box',rust,x,-.14,0,.2,.46,6);
    for(let i=0;i<4;i++)span.add('box',steel,x,.45,-2.94+i*1.96,.086,1.02,.1);
    bodies.push(a.collider(103+x,-21.5,z,.095,1.02,6,'伸缩桥护栏'));
  }
  const mesh=batchMesh(span);root.add(mesh);
  let enabled:boolean|undefined;
  return (ratio:number)=>{
    const end=ratio===1;
    if(end!==enabled){
      for(const b of bodies)b.collider.setEnabled(end);
      w.world.updateSceneQueries();
      enabled=end;
    }
    mesh.visible=ratio>0;
    mesh.scale.z=Math.max(.001,ratio);
    mesh.position.set(103,-22,z+3*dir*(ratio-1));
  };
}

function crossingGate(indicator:Signal,a:Construction,root:T.Group,y:number,z:number) {
  const latch=a.collider(103,y+.51,z,4.13,1.02,.16,'检修桥止步栏');
  const beam=new PaintedBatch();
  beam.add('box',brass,0,0,0,4.08,.23,.15);
  beam.add('box',steel,0,-.45,0,4.08,.085,.085);
  for(let j=-4;j<=4;j++)beam.add('box',ink,j*.45,0,0,.17,.243,.158,0,0,.42);
  for(const dx of [-1.7,1.7])beam.add('box',ink,dx,-.44,0,.082,.81,.1);
  const barrier=batchMesh(beam);
  root.add(barrier);
  const lenses=[-1,1].map(s=>{
    a.box(103+s*2.02,y+.59,z,.26,1.18,.28,ink);
    a.box(103+s*2.02,y+1.12,z,.31,.18,.36,brass);
    return indicator(103+s*2.02,y+1.29,z,.25);
  });
  return (c:MineCircuit)=>{
    if(latch.collider.isEnabled()===c.open)latch.collider.setEnabled(!c.open);
    barrier.position.set(103,y+.92-Math.max(0,c.bridge-.75)*4.56,z);
    barrier.visible=!c.open;
    for(const set of lenses)set(c.open,c.bridge>0);
  };
}

// Match the three physical breakers to the mine map. The raised enamel
// letters are baked into the existing bay mesh so they remain legible
// without texture filtering, a separate font load or a new draw call.
export const interlockDials = [
  {symbol:'A', z:-10, flag:'sample04'},
  {symbol:'C', z:-9, flag:'brake04'},
  {symbol:'E', z:-8, flag:'drain04'},
] as const;

function substation(indicator:Signal,a:Construction,root:T.Group,c:MineCircuit) {
  const {solid,box,pipe,placard}=a;
  solid(105.34,-21.21,-9,1.35,1.58,3.27,'井心联锁台',ink);
  box(105.27,-20.44,-9,1.5,.21,3.55,ivory);
  box(105.09,-20.08,-9,.34,.61,3.11,steel);
  for(const z of [-10.44,-7.56]){
    pipe([105.89,-21.83,z],[105.89,-18.32,z],.3,rust);
    box(105.89,-20.91,z,.47,.16,.47,brass);
  }
  placard(13,105.73,-18.59,-9,-pi/2,3.48);
  for(const {symbol,z} of interlockDials){
    const enamel=(y:number,offset:number,height:number,width:number)=>
      box(104.574,-20.99+y,z+offset,.018,height,width,ivory);
    enamel(0,-.143,.43,.065);
    enamel(.218,0,.065,.352);
    if(symbol==='A')enamel(0,.143,.43,.065);
    if(symbol!=='C')enamel(.012,0,.061,.287);
    if(symbol!=='A')enamel(-.218,0,.065,.352);
    box(104.65,-21.11,z,.13,1.26,.926,steel);
    box(104.566,-21.37,z,.057,.14,.36,ink);
    box(104.54,-21.34,z,.071,.071,.26,brass);
    for(const dd of [-.38,.38])pipe([104.56,-20.68,z+dd],[104.56,-20.99,z+dd],.055,ivory);
    pipe([105.78,-21,z],[106.42,-21,z],.19,blue);
    pipe([106.41,-21,z],[106.41,-22,z],.19,blue);
  }
  for(const z of [-10.67,-7.33]){
    box(105.22,-21.13,z,1.57,1.71,.133,plate);
    box(105.22,-20.78,z,1.61,.28,.153,brass);
  }
  const lamps=interlockDials.map(({z,flag})=>({flag,set:indicator(104.89,-20.05,z,.64,-pi/2)}));
  const lever=new PaintedBatch();
  for(const z of [-.23,.23])lever.add('round',ink,0,.35,z,.084,.77,.084);
  lever.add('round',brass,0,.71,0,.18,.86,.18,0,pi/2);
  const arm=batchMesh(lever);arm.position.set(104.7,-20.5,-9);root.add(arm);
  const strip=indicator(104.55,-21.63,-9,.73,-pi/2);
  return (s:RecoverySnapshot)=>{
    for(const {flag,set} of lamps)set(!!s[flag]);
    arm.rotation.z=minePowered(s)?1.35:.26;strip(minePowered(s),c.open);
  };
}

function cage(indicator:Signal,w:PhysicsWorld,a:Construction,root:T.Group) {
  const {box,pipe,solid,placard,glow}=a;
  const carrier=new T.Group();carrier.name='D · 回程货梯';root.add(carrier);
  const frame=new PaintedBatch();
  const floor=a.collider(160.89,-20.21,-12,5.78,.42,5.98,'升降台');
  frame.add('box',steel,0,-.21,0,5.78,.42,5.98);
  frame.add('box',plate,0,-.02,0,5.67,.062,5.76);
  for(const side of [-1,1]){
    const z=-12+3.04*side;
    solid(161,-12.86,z,5.93,15.16,.18,'提升井导轨',ink);
    for(const x of [158.42,163.35]){
      box(x,-12.5,z-.18*side,.29,17.5,.22,steel);
      frame.add('box',brass,x-160.89,2.34,2.62*side,.18,4.78,.23);
    }
    for(let j=0;j<7;j++){
      box(160.94,-19.59+j*2.49,z-.15*side,5.87,.16,.15,j%2?rust:plate);
      glow(161.83,-18.97+j*2.49,z-.19*side,1.43,.092,.16,0xffc684);
    }
    for(const h of [.18,.66,1.13])frame.add('box',h===1.13?brass:steel,0,h,side*2.59,4.93,.094,.094);
    pipe([161,-19.7,z-.46*side],[161,-2.7,z-.46*side],.077,ink);
    frame.add('box',brass,0,.022,side*1.97,4.63,.024,.09);
  }
  for(const x of [-1.3,1.3]){
    frame.add('box',ink,x,.017,0,.14,.028,4.75);
    for(let j=0;j<9;j++)frame.add('box',plate,x,.043,-2+j*.5,.16,.034,.15);
  }
  for(const z of [-1.88,1.88]){
    frame.add('box',rust,2.47,2.25,z,.21,4.66,.24);
    for(let i=0;i<3;i++)frame.add('round',brass,2.26,1.17+i*.43,z,.085,1.13,.085,0,Math.PI/2);
  }
  box(158.07,-16.06,-12,.39,.59,6.38,ink);
  placard(15,157.84,-16.09,-12,-pi/2,5.07);
  for(let j=0;j<12;j++)frame.add('box',j%2?ink:brass,-2.71,.018,-2.48+.45*j,.27,.027,.46);
  frame.add('box',steel,2.67,2.32,0,.24,4.7,5.25);
  frame.add('box',ivory,2.47,1.2,0,.35,2.44,1.9);
  frame.add('box',ink,2.26,1.43,0,.14,.94,1.46);
  frame.add('box',brass,2.17,1.21,0,.13,.17,.55);
  carrier.add(batchMesh(frame));
  const panel=signals(carrier)(2.165,1.63,0,1.24,-pi/2),light=indicator(157.82,-16.65,-12,3.98,-pi/2);
  let last=-1;
  return (s:RecoverySnapshot,rise:number)=>{
    panel(minePowered(s));light(minePowered(s));
    if(last!==rise){
      carrier.position.set(160.89,-20+rise,-12);
      floor.body.setTranslation({x:160.89,y:-20.21+rise,z:-12},true);
      w.world.propagateModifiedBodyPositionsToColliders();
      w.world.updateSceneQueries();last=rise;
    }
  };
}

export function mechanismView(w:PhysicsWorld,a:Construction,b:Construction,rim:T.Group,east:T.Group,
  c:MineCircuit,time:T.IUniform<number>){
  const westLights=signals(rim),eastLights=signals(east);
  const left=brake(eastLights,b,east,141,0),right=brake(eastLights,b,east,151,1);
  const pool=pump(eastLights,b,east,c,time);
  const north=extension(w,a,rim,-16,-1),south=extension(w,a,rim,-2,1);
  const reset=substation(westLights,a,rim,c),lift=cage(eastLights,w,b,east);
  const gateN=crossingGate(westLights,a,rim,-12,-36.26),gateS=crossingGate(westLights,a,rim,-22,1.23);
  return {
    show(s:RecoverySnapshot,rise=0) {
      left(c);right(c);pool(s);reset(s);lift(s,rise);
      gateN(c);gateS(c);north(c.bridge);south(c.bridge);
    }
  };
}
