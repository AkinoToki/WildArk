import * as T from 'three';
import type { MachineKind, MachineStatus } from '../sim/factory';
import { PaintedBatch } from './PaintedBatch';

const steel=0x394850, dark=0x1f2a34, alloy=0x89999c, enamel=0xe4e3d8;
const gold=0xeeb22d, aqua=0x3296ac, bronze=0xb86b39;
const half=Math.PI/2;

export function painted(parent:T.Object3D, parts:PaintedBatch, name:string) {
  const result=new T.Mesh(parts.bake(),new T.MeshStandardMaterial({
    vertexColors:true,roughness:.62,metalness:.29,
  }));
  result.name=name;
  // The yard's sun uses a second pass. Keep individual moving parts and
  // sub-cell trim out of that pass, as on the original one-metre plot.
  result.receiveShadow=true;
  parent.add(result);
  return result;
}

// A socket on a real surface of each chassis. The dark collar and hood are
// baked with the body. Only the coloured lens needs its own material.
const sockets:Record<MachineKind,[number,number,number]>={
  belt:[.33,.40,.28], drill:[.35,1.5,.35], furnace:[.348,1.35,.32],
  brickPress:[.28,1.42,.28], outBin:[.34,1.05,.34], tailBin:[.34,1,.34],
  waterPump:[.342,.18,.345], mill:[.365,1.46,.34], wash:[.354,1.26,.34],
};
export function indicator(root:T.Object3D,a:PaintedBatch,kind:MachineKind) {
  const [x,y,z]=sockets[kind];
  const r=kind==='belt'?.046:.076;
  const stem=kind==='waterPump'?.59:kind==='belt'?.04:.085;
  a.add('hex',dark,x,y+stem*.5,z,1.43*r,stem+.012,1.43*r);
  a.add('round',steel,x,y+stem,z,2.31*r,.038,2.31*r);
  a.add('round',steel,x,y+stem+r*1.68,z,2.14*r,.023,2.14*r);
  const m=new T.MeshStandardMaterial({color:0x97b6bc,emissive:0x97b6bc,emissiveIntensity:.88});
  const lens=new T.Mesh(new T.CylinderGeometry(r,r,1.65*r,10),m);
  lens.name='lamp';
  lens.position.set(x,y+stem+.83*r,z);
  root.add(lens);
  return m;
}

function base(a:PaintedBatch) {
  a.add('box',dark,0,.08,0,.92,.14,.89);
  a.add('box',steel,0,.15,0,.90,.06,.91);
  for(const s of [-1,1]){
    a.add('box',gold,s*.32,.091,.448,.154,.052,.021);
    for(const t of [-1,1])a.add('hex',alloy,s*.39,.185,t*.39,.058,.028,.058);
  }
}

export type Drive = (status:MachineStatus,dt:number,level:number)=>void;

// Local +Z faces the operator. The horizontal drive shaft joins the motor,
// coupling and volute. The yard variant exposes the two repair sockets.
export function centrifugalPump(root:T.Group,a:PaintedBatch,service=false) {
  base(a);
  const assembly=new T.Group();
  assembly.name='pump-drive';root.add(assembly);
  function shaft(x:number,d:number,len:number,c:number) {
    a.add('round',c,x,.46,0,d,len,d,0,0,half);
  }
  a.add('box',enamel,.206,.232,0,.37,.108,.391);
  a.add('box',steel,-.22,.25,0,.286,.15,.42);
  shaft(.253,.359,.39,0x3e5967);
  for(let i=0;i<10;i++){
    const t=i*Math.PI/5;
    a.add('box',alloy,.25,.46+.181*Math.cos(t),.181*Math.sin(t),.23,.036,.027,0,t);
  }
  shaft(.415,.411,.072,steel);
  shaft(.451,.303,.012,dark);
  shaft(.062,.414,.053,enamel);
  shaft(-.026,.136,.2,alloy);
  shaft(-.236,.534,.22,aqua);
  shaft(-.133,.438,.075,steel);
  shaft(-.342,.456,.08,enamel);
  shaft(-.416,.184,.137,steel);
  shaft(-.465,.314,.039,aqua);
  for(let i=0;i<6;i++){
    const t=i*Math.PI/3;
    a.add('hex',alloy,-.388,.46+.187*Math.cos(t),.187*Math.sin(t),.052,.04,.052,0,0,half);
  }
  // Discharge line turns down to the manifold. The inlet runs along X.
  a.add('round',aqua,-.21,.742,-.139,.154,.448,.154);
  a.add('round',steel,-.21,.805,-.139,.223,.06,.223);
  a.add('round',aqua,-.21,.909,-.272,.158,.356,.158,0,half);
  a.add('round',aqua,-.21,.49,-.386,.16,.896,.16);
  a.add('round',enamel,-.21,.266,-.386,.203,.092,.203);
  a.add('box',enamel,.246,.667,0,.181,.125,.213);
  // Dial with arc marks and a live needle on the main discharge line.
  a.add('round',alloy,.081,.738,.128,.04,.355,.04);
  a.add('round',dark,.081,.907,.129,.275,.1,.275,0,half);
  a.add('round',enamel,.081,.907,.183,.231,.018,.231,0,half);
  for(let i=-2;i<3;i++){
    const t=i*.81;
    a.add('box',i===2?bronze:steel,.081+.091*Math.sin(t),.907+.091*Math.cos(t),.196,.014,.024,.015,0,0,-t);
  }
  const pointer=new PaintedBatch();
  pointer.add('box',0xa5301a,0,.031,0,.021,.119,.018);
  pointer.add('hex',dark,0,0,0,.039,.032,.039,0,half);
  const needle=painted(assembly,pointer,'pressure');
  needle.position.set(.081,.907,.202);
  const fan=new PaintedBatch();
  fan.add('round',gold,-.492,0,0,.218,.093,.218,0,0,half);
  for(let i=0;i<3;i++){
    fan.add('box',gold,0,0,0,.022,.264,.029,0,i*Math.PI/3);
    fan.add('box',dark,-.492,.102*Math.cos(i*2.094),.102*Math.sin(i*2.094),.096,.016,.026,0,i*2.094);
  }
  const rotor=painted(assembly,fan,'impeller');
  rotor.position.set(.464,.46,0);
  const kits:T.Mesh[]=[];
  if(service){
    for(const x of [-.172,.172]){
      a.add('box',steel,x,.355,.323,.317,.358,.157);
      a.add('box',dark,x,.353,.403,.265,.295,.015);
      for(const s of [-1,1])a.add('box',gold,x+s*.128,.355,.42,.025,.245,.025);
      const piece=new PaintedBatch();
      piece.add('box',enamel,0,0,0,.246,.285,.071);
      piece.add('box',gold,0,0,.04,.176,.074,.024);
      piece.add('box',aqua,0,.096,.04,.11,.022,.024);
      const kit=painted(assembly,piece,'kit-'+kits.length);
      kit.position.set(x,.354,.429);
      kit.visible=false;kits.push(kit);
    }
  }
  const drive:Drive=(status,dt,level)=>{
    if(status==='RUNNING')rotor.rotation.x+=dt*10;
    const pressure=status==='RUNNING'?1:status==='IDLE'?level:0;
    needle.rotation.z=1.63-3.04*pressure;
  };
  return {kits,drive};
}

export function jawMill(root:T.Group,a:PaintedBatch):Drive {
  base(a);
  const crank=new T.Group();crank.name='crank';root.add(crank);
  for(const s of [-1,1]){
    a.add('box',steel,s*.293,.551,0,.108,.764,.748);
    a.add('box',enamel,s*.336,.48,0,.048,.53,.59);
    a.add('box',steel,s*.342,1.125,0,.077,.64,.723,0,0,-s*.123);
    a.add('box',gold,s*.399,1.421,0,.071,.078,.839);
    a.add('box',enamel,0,1.225,s*.294,.731,.491,.074,0,s*.435);
    a.add('box',gold,0,1.42,s*.388,.839,.08,.078);
    a.add('box',steel,0,.839,s*.302,.73,.192,.122);
    a.add('box',dark,0,.696,s*.365,.62,.318,.06);
    for(let i=-1;i<=1;i++)a.add('box',alloy,.184*i,.696,s*.397,.052,.315,.044);
  }
  // Hopper stays open. A fixed ribbed jaw faces a swinging jaw below it.
  a.add('box',dark,0,.422,0,.598,.078,.59);
  a.add('box',alloy,0,.796,-.127,.547,.575,.081,0,-.29);
  const teeth=new PaintedBatch();
  teeth.add('box',steel,0,-.182,0,.531,.57,.082);
  for(let i=-3;i<=3;i++){
    a.add('box',steel,i*.072,.796,-.084,.033,.52,.042,0,-.29);
    teeth.add('box',gold,i*.072,-.182,-.044,.036,.515,.035);
  }
  const jaw=painted(crank,teeth,'swing-jaw');
  jaw.position.set(0,.987,.172);
  const flywheel=new PaintedBatch();
  for (const s of [-1,1]){
    const x=s*.411;
    flywheel.add('round',dark,x,0,0,.568,.093,.568,0,0,half);
    flywheel.add('round',gold,s*.46,0,0,.506,.027,.506,0,0,half);
    flywheel.add('round',steel,s*.474,0,0,.383,.012,.383,0,0,half);
    for(let j=0;j<3;j++)flywheel.add('box',gold,s*.48,0,0,.012,.42,.041,0,j*Math.PI/3);
    flywheel.add('hex',alloy,s*.484,0,0,.112,.02,.112,0,0,half);
    flywheel.add('box',enamel,s*.477,.219,0,.012,.052,.063);
  }
  const wheel=painted(crank,flywheel,'flywheel');wheel.position.y=.874;
  return (status,dt)=>{
    if(status==='RUNNING')wheel.rotation.x+=dt*9.25;
    jaw.rotation.x=.208+.115*Math.sin(wheel.rotation.x);
  };
}

export function classifier(root:T.Group,a:PaintedBatch):Drive {
  base(a);
  const screen=new PaintedBatch(),spray=new PaintedBatch();
  // Material flows down the screen from +Z to -Z. The blue header
  // and ochre overflow independently meet the ground-level network.
  for (const s of [-1,1]){
    a.add('box',steel,s*.281,.335,0,.13,.334,.77);
    a.add('box',enamel,s*.295,.588,0,.104,.433,.747,0,-.36);
    a.add('box',steel,s*.33,.702,.33,.09,1.11,.116);
    a.add('box',steel,s*.33,.521,-.33,.09,.774,.116);
    a.add('box',gold,s*.33,1.21,.33,.126,.10,.16);
    a.add('box',gold,s*.33,.89,-.33,.126,.105,.16);
    screen.add('box',enamel,s*.265,.064,0,.034,.148,.931);
  }
  a.add('box',dark,0,.365,-.14,.488,.124,.613,0,-.22);
  a.add('box',bronze,.36,.223,0,.211,.196,.24);
  a.add('box',gold,.467,.224,0,.038,.204,.263);
  a.add('box',dark,.486,.235,0,.013,.128,.207);
  a.add('round',aqua,-.403,.634,.15,.103,1.151,.103);
  a.add('round',alloy,-.403,.34,.15,.163,.083,.163);
  a.add('round',aqua,-.401,1.064,-.013,.095,.79,.095,0,half-.434);
  a.add('box',steel,-.297,.368,-.349,.204,.433,.066);
  for(let j=0;j<3;j++) {
    const z=.326*(j-1),y=1.05+z*.469;
    a.add('round',aqua,-.026,y,z,.082,.824,.082,0,0,half);
    for(let k=-1;k<2;k++){
      const x=k*.172;
      a.add('hex',alloy,x,y-.054,z,.058,.085,.058);
      spray.add('spire',0x75eaed,x,y-.154,z,.037,.198,.041);
    }
  }
  screen.add('box',dark,0,0,0,.53,.048,.916);
  for(let i=-6;i<=6;i++)screen.add('box',alloy,0,.027,i*.066,.5,.036,.033);
  const sieve=painted(root,screen,'sieve');
  sieve.position.y=.785;sieve.rotation.x=-.448;
  const streams=painted(root,spray,'spray');streams.visible=false;
  const bar=new PaintedBatch();bar.add('box',0x4ddcdf,0,.184,0,.133,.368,.039);
  const gauge=painted(root,bar,'buffer');gauge.position.set(-.297,.176,-.387);
  let phase=0;
  return (status,dt,level)=>{
    streams.visible=status==='RUNNING';
    if(streams.visible)phase+=dt*38;
    sieve.position.z=.012*Math.sin(phase);
    gauge.scale.y=Math.max(.001,level);
    gauge.visible=level>0;
  };
}
