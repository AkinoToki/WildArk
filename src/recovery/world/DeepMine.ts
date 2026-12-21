import { buildMineAnnex } from './MineAnnex';
import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Sign } from './MineConstruction';
import type { PhysicsWorld,SandboxBody } from '../../physics/PhysicsWorld';
import { PaintedBatch } from './PaintedBatch';
import { disposeYardParts } from './YardFinish';
import { lightShafts,pitWater,prepareExcavator,quarryLight } from './QuarryLight';
import { LoadPlatform } from './LoadPlatform';

const V=T.Vector3, dark=0x25353f, steel=0x46565b, rust=0x914d31, ochre=0xe59f32,
  stone=0x627681, deck=0x677579, bone=0xdbdbcd, black=0x17242a, mint=0x73ecdb;
const pivot=new V(1,0,0);
const signs=[
  ['04','深井采掘场','QUARRY   /   −12 M'],['A','样本实验室','LAB   /   04'],
  ['G','旧运矿线','RAIL   /   −22 M'],['07','返回白晶洞','EXIT   /   07'],
  ['04','称重台','LOAD   ≥ 5   /   1 S'],['04','样本留存柜','SAMPLE   04'],
  ['G','检修梯廊','TRACK   /   −22 M'],['A','空车返回','G → A   /   04'],
  ['B','天车栈道','CRANE   /   C →'],['C','卷扬站','BRAKE   /   −12 M'],
  ['H','中央检修台','INTERLOCK   /   2 OF 3'],['E','沉没泵房','DRAIN   /   −27 M'],
  ['F','暗河滩','RIVER   /   E →'],['H','井心复位','RESET   /   −22 M'],
  ['F','暗河滩','RIVER   /   G →'],['D','回程货梯','LIFT   /   07'],
  ['B','天车栈道','CRANE   /   A →'],['C1','西卷筒','BRAKE   /   01'],
  ['C2','东卷筒','BRAKE   /   02'],['E1','进水阀','INLET   /   STOP'],
  ['E2','排水口','OUTLET   /   THAW'],
];
// All four occupied galleries share one atlas for this mine's lifetime.
// Batch only within the parent so portal visibility and transforms stay local.
function wayfinding() {
  const empty={place:(_root:T.Group):Sign=>()=>{},finish:()=>{}};
  if (typeof document==='undefined') return empty;
  const c=document.createElement('canvas');c.width=768;c.height=128*signs.length;
  const ctx=c.getContext('2d'); if(!ctx)return empty;
  signs.forEach(([n,title,line],i)=>{
    const y=i*128;
    ctx.fillStyle='#152831';ctx.fillRect(0,y,768,128);
    ctx.fillStyle=i===3?'#77dccc':'#efae42';ctx.fillRect(0,y,133,128);
    ctx.fillStyle='#18252b';ctx.font='bold 78px sans-serif';ctx.fillText(n,18,y+93);
    ctx.fillStyle='#f3f1e1';ctx.font='bold 54px sans-serif';ctx.fillText(title,164,y+65);
    ctx.font='bold 28px monospace';ctx.fillStyle='#a1dfd3';ctx.fillText(line,166,y+105);
  });
  const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;
  const m=new T.MeshBasicMaterial({map,fog:false,toneMapped:false});
  m.addEventListener('dispose',()=>map.dispose());
  const groups=new Map<T.Group,T.PlaneGeometry[]>();
  function place(root:T.Group):Sign {
    return (i,x,y,z,ry,w)=>{
      const g=new T.PlaneGeometry(w,w/6),uv=g.attributes.uv;
      for(let j=0;j<uv.count;j++)uv.setY(j,1-(i+1-uv.getY(j))/signs.length);
      if(!groups.has(root))groups.set(root,[]);
      groups.get(root)!.push(g.rotateY(ry).translate(x,y,z));
    };
  }
  function finish(){
    for(const [root,planes] of groups){
      const mesh=new T.Mesh(mergeGeometries(planes),m);
      mesh.name='04 · 检修标牌';
      mesh.matrixAutoUpdate=false;
      root.add(mesh);
      for(const g of planes)g.dispose();
    }
    groups.clear();
  }
  return {place,finish};
}

function sledMesh() {
  const a=new PaintedBatch();
  a.add('box',dark,0,0,0,1.58,1.47,1.58);
  for (let i=-2;i<=2;i++)a.add('box',i===2?ochre:0x9c7961,0,i*.275,0,1.63,.235,1.63);
  for (const s of [-1,1]){
    a.add('box',dark,s*.49,0,0,.14,1.6,1.69);
    a.add('box',ochre,s*.79,0,0,.12,1.54,1.29);
    a.add('box',black,s*.85,.22,0,.05,.24,.73);
    for(const i of [-1,1])a.add('round',dark,i*.5,-.58,s*.8,.4,.14,.4,0,Math.PI/2);
  }
  const g=new T.Group();g.add(new T.Mesh(a.bake(),quarryLight()));
  return g;
}

/** Solid and drawn ramps share endpoints. All short stairs are a single
 * smooth incline to the foot probe. Z increases towards the abandoned rail. */
export function buildDeepMine(w:PhysicsWorld,time:T.IUniform<number>) {
  const root=new T.Group(),approach=new T.Group(),hall=new T.Group(),rig=new T.Group();
  root.name='04 · 沉星采掘场';root.visible=false;root.add(approach,hall);w.scene.add(root);
  const atlas=wayfinding(),labels=atlas.place(approach),label=atlas.place(hall);
  const solids:SandboxBody[]=[];
  let geom=new PaintedBatch(),lamps=new PaintedBatch();
  function box(x:number,y:number,z:number,a:number,b:number,c:number,tint:number,angle=0) {
    geom.add('box',tint,x,y,z,a,b,c,0,angle);
  }
  function solid(x:number,y:number,z:number,a:number,b:number,c:number,label:string,tint?:number,angle=0) {
    if(tint!==undefined)box(x,y,z,a,b,c,tint,angle);
    const sb=w.addStaticBox(new V(x,y,z),new V(a/2,b/2,c/2),null,label,[],
      angle ? new T.Quaternion().setFromAxisAngle(pivot,angle):undefined);
    solids.push(sb);return sb;
  }
  function floor(x1:number,x2:number,z1:number,z2:number,y:number,tint=deck,name='检修地板') {
    return solid((x1+x2)/2,y-.27,(z1+z2)/2,x2-x1,.54,z2-z1,name,tint);
  }
  function lamp(x:number,y:number,z:number,len=.66,turn=false) {
    box(x,y+.065,z,turn?len+.16:.21,.21,turn?.21:len+.16,dark);
    lamps.add('box',0xffda94,x,y-.045,z,turn?len:.14,.11,turn?.14:len);
  }
  function finish(group:T.Group){
    group.add(new T.Mesh(geom.bake(),quarryLight()),new T.Mesh(lamps.bake(),
      new T.MeshBasicMaterial({vertexColors:true,color:new T.Color(2.4,2.1,1.9),fog:false})));
    geom=new PaintedBatch();lamps=new PaintedBatch();
  }
  function rail(x:number,z1:number,z2:number,y1:number,y2=y1,tint=ochre) {
    const n=Math.ceil((z2-z1)/2.15);
    for(let i=0;i<=n;i++)box(x,y1+(y2-y1)*i/n+.525,z1+(z2-z1)*i/n,.075,1.08,.075,tint);
    for(const dh of [.14,.61,1.05])geom.limb([x,y1+dh,z1],[x,y2+dh,z2],dh===.14?.11:.067,dh===.14?steel:tint,'box');
    const angle=Math.atan2(y1-y2,z2-z1);
    solid(x,(y1+y2)/2+.55,(z1+z2)/2,.11,1.1,Math.hypot(y1-y2,z2-z1),'护栏',undefined,angle);
  }
  function slope(x:number,width:number,z1:number,z2:number,y1:number,y2:number,kind:'tram'|'steps'|'tunnel') {
    const angle=Math.atan2(y1-y2,z2-z1),length=Math.hypot(y1-y2,z2-z1);
    const y=(y1+y2)/2,z=(z1+z2)/2;
    solid(x,y-.16*Math.cos(angle),z-.16*Math.sin(angle),width,.32,length,'检修坡道',steel,angle);
    const n=Math.ceil(length/(kind==='tram'?.71:kind==='steps'?.39:1.42));
    for(let i=0;i<n;i++){
      const f=(i+.5)/n;
      box(x,y1+(y2-y1)*f,z1+(z2-z1)*f,width-.19,.064,length/n-.036,
        kind==='tram'?0x835647:kind==='steps'?0x7b8988:deck,angle);
    }
    for(const s of [-1,1]){
      const sx=x+s*(width*.5-.1);
      rail(sx,z1,z2,y1,y2);
      box(sx,y-.36,z,.35,.59,length,dark,angle);
      if(kind==='tram')box(x+s*.86,y+.068,z,.135,.14,length,rust,angle);
    }
  }
  // East-wall portal, slightly offset so every seed still has both ore berths.
  floor(60.2,74,-37,-33,-7.2);
  solid(67,-5.1,-37.18,14,4.6,.36,'东廊北面',stone);
  solid(64.95,-5.1,-32.82,9.9,4.6,.36,'东廊南面',stone);
  solid(67,-2.83,-35,14,.34,4.5,'东廊拱顶',dark);
  for(const x of [59.96,63.2,66.5,69.8,73.56]){
    box(x,-3.34,-35,.27,.38,4.26,dark);
    for(const z of [-36.89,-33.11]) {
      if(x>69.8 && z>-35)continue;
      box(x,-5.24,z,.27,4,.23,dark);box(x,-6.25,z,.29,.65,.27,ochre);
    }
    lamp(x,-3.64,-35,1.35);
    box(x,-7.195,-35,.044,.04,4,black);
  }
  labels(0,59.76,-3.49,-35,-Math.PI/2,3.58);
  for(const z of [-36.63,-33.37])box(65,-7.18,z,11,.04,.092,ochre);
  slope(72,4,-33,-17,-7.2,-12,'tunnel');
  solid(69.81,-7.6,-22.65,.38,10.1,20.7,'东廊西壁',stone);
  solid(74.19,-7.6,-27.1,.38,10.1,20.3,'东廊东壁',stone);
  solid(72,-5.13,-25,4.2,.46,16.92,'东廊覆岩',dark,Math.atan(.3));
  for(let i=0;i<=4;i++){
    const y=-7.2-1.2*i,z=-33+4*i;
    box(72,y+4.04,z,4.1,.26,.28,steel);
    lamp(72,y+3.85,z,1.43,true);
    for(const x of [70.18,73.82])box(x,y+2.05,z,.18,4.1,.25,dark);
  }
  floor(70,77,-17,-11,-12);
  solid(73.5,-9.5,-10.84,7,5.5,.32,'初见台后墙',steel);
  solid(75.5,-9.7,-17.16,3,5.4,.32,'初见台北壁',steel);
  solid(73.5,-7.33,-14,7,.6,6.2,'初见台顶梁',dark);
  labels(0,72,-9.55,-11.03,Math.PI,3.48);
  labels(3,76.53,-8.43,-14,Math.PI/2,3.9);
  box(76.44,-8.27,-14,.15,1.13,6,dark);
  lamp(76.4,-8.93,-14,2.42);
  finish(approach);

  // West balcony and sample laboratory. Four strips surround a real, flush
  // load cell; no invisible slab beneath it can steal contact manifolds.
  floor(77,86,-28,-9,-12);
  floor(77,98,-43,-37.5,-12);
  floor(77,98,-32.5,-28,-12);
  floor(77,85.2,-37.5,-32.5,-12);
  floor(90.8,98,-37.5,-32.5,-12);
  const plate=floor(85.2,90.8,-37.5,-32.5,-12,0x475963,'04 号称重台');
  for(const s of [-1,1]){
    box(88,-11.986,-35+2.42*s,5.55,.025,.14,ochre);
    box(88+s*2.72,-11.985,-35,.14,.025,4.98,ochre);
    box(85.3,-11.986,-35+s*.63,12.33,.035,.12,black);
    for(let i=0;i<14;i++)box(85.55+.38*i,-11.975,-35+s*2.16,.17,.04,.13,black);
  }
  solid(79.3,-11.75,-35,.3,.5,1.75,'轨道止挡',ochre);
  solid(91.09,-11.75,-35,.3,.5,1.75,'轨道止挡',ochre);
  const weight=sledMesh(),scale=new LoadPlatform(w,plate,weight);
  // Laboratory shell with a glazed east facade and two open exits.
  solid(87.5,-8.74,-43.18,21.2,7,.36,'实验室北壁',0x75878a);
  for(const [z,d] of [[-30,26],[-0.5,21]])solid(76.81,-16,z,.38,28,d,'西侧围岩',0x41515b);
  solid(87.5,-5.37,-35.5,21.2,.58,15.4,'实验室顶板',dark);
  for(const [x,a] of [[78,2],[87,10],[97.1,1.8]])solid(x,-9,-28.1,a,6,.37,'实验室隔墙',0xaebab3);
  solid(87.5,-6.8,-28,21,2.8,.51,'门楣',steel);
  for(const door of [80.5,94.05]) {
    for(const side of [-1,1]){
      box(door+side*(door<85?1.56:2.07),-10.02,-27.89,.25,4.16,.65,dark);
      box(door+side*(door<85?1.56:2.07),-10.38,-27.49,.14,1.81,.16,ochre);
    }
    lamp(door,-8.37,-27.8,1.84,true);
  }
  label(1,80.5,-7.57,-27.63,0,4.05);label(6,94,-7.57,-28.43,Math.PI,4.3);
  label(4,88,-9.63,-28.41,Math.PI,4.1);
  for(let i=0;i<5;i++){
    const x=78+i*4.6;
    box(x,-6,-35.5,.28,.72,15.12,steel);
    for (const z of [-32.4,-39.2])lamp(x,-6.44,z,2.8);
  }
  for(let i=0;i<7;i++){
    const z=-42.8+i*2.44;
    box(97.9,-8.76,z,.41,6.5,.24,dark);
    if (i===6)break;
    if(i===1 || i===2)continue;
    box(97.85,-10.99,z+1.22,.31,2.02,2.22,bone);
    box(97.86,-6.47,z+1.22,.29,1.47,2.22,steel);
  }
  solid(97.9,-10.1,-41.7,.34,3.8,2.6,'临井观察窗');
  solid(97.9,-10.1,-31.82,.34,3.8,7.6,'临井观察窗');
  box(97.9,-8.49,-37.92,.34,.22,4.81,ochre);
  for(const z of [-40.31,-35.52])box(97.75,-10.56,z,.3,2.8,.17,ochre);
  for(const x of [79.5,82.5,88,94.25]){
    const wide=x===88?4.35:2.46;
    solid(x,-10.04,-42.17,wide,3.92,1.61,'样本留存柜',dark);
    for(let j=0;j<4;j++){
      const y=-11.53+j*.91;
      box(x,y,-41.34,wide-.17,.84,.2,x===88?0x276872:0x899391);
      box(x,y+.13,-41.20,.46,.096,.11,black);
    }
  }
  const shutter=new T.Mesh(new T.BoxGeometry(4.28,3.7,.22),quarryLight(new T.MeshStandardMaterial({color:bone})));
  shutter.position.set(88,-10.03,-41.02);hall.add(shutter);
  label(5,88,-7.4,-40.73,0,4.18);
  box(88,-7.4,-40.83,4.32,.75,.17,dark);
  for(const s of [-1,1]) {
    box(88+s*2.18,-10.03,-40.81,.13,4.01,.32,steel);
    box(88+s*2.18,-10.03,-40.61,.085,1.41,.065,ochre);
    box(88+s*.86,-11.46,-41.12,.68,.09,.36,ochre);
  }
  const power=new T.MeshBasicMaterial({color:0xe88a39,fog:false});
  for(const [x,y,z,width] of [[88,-8.06,-40.84,4.34],[88,-11.94,-37.75,5.55],[112,-22.8,-6.9,.32]]) {
    const strip=new T.Mesh(new T.BoxGeometry(width,.12,width<1?10:.11),power);
    strip.position.set(x,y,z);hall.add(strip);
  }
  solid(80,-11.37,-38.62,1.0,1.26,1,'配重归位台',dark);
  box(80,-10.6,-38.62,1.13,.27,1.14,ochre);
  lamps.add('box',mint,80,-10.43,-38.62,.7,.08,.44);

  // Two different grades reconnect without a gate or a jump.
  rail(85.84,-27.9,-15.5,-12);
  rail(85.84,-10,-9,-12);
  // A glazed nose brings the visitor right up to the drop. Keep the
  // central sightline below eye level, free of lamp posts and trusses.
  floor(86,95.2,-15.5,-10,-12,0x42545d);
  for(const z of [-15.47,-10.03]){
    solid(90.5,-11.47,z,9.2,1.06,.08,'观景台侧栏');
    for(const x of [86,88.21,90.53,92.84,95.08])box(x,-11.47,z,.08,1.07,.08,steel);
    for(const h of [.12,.65,1.05])box(90.53,-12+h,z,9.2,.07,.08,h<1?steel:ochre);
    box(90.5,-12.43,z,9.26,.56,.34,dark);
    geom.limb([85.7,-17,z],[90.9,-12.45,z],.34,steel,'box');
    box(85.7,-17,z,.38,10,.56,dark);
  }
  solid(95.11,-11.54,-12.75,.092,.92,5.5,'观景台夹胶玻璃');
  for(const z of [-15.47,-13.66,-11.84,-10.03])box(95.11,-11.81,z,.12,.4,.11,dark);
  box(95.11,-11.89,-12.75,.176,.18,5.5,dark);
  box(95.11,-11.02,-12.75,.045,.044,5.5,steel);
  for(const z of [-15.26,-10.24])lamps.add('box',mint,95.07,-11.02,z,.06,.055,.48);
  for(let i=0;i<17;i++)box(86.35+i*.54,-11.992,-12.75,.029,.02,5.41,steel);
  for(const z of [-15.2,-10.3])box(90.52,-11.99,z,9.2,.028,.07,ochre);
  slope(94.25,4.08,-28,-13,-12,-17,'steps');
  floor(92.21,96.29,-13,-9,-17);
  for(const x of [92.31,96.19])rail(x,-13,-9,-17);
  slope(94.25,4.08,-9,6,-17,-22,'steps');
  slope(81.5,8.96,-9,6,-12,-22,'tram');
  floor(77,99,6,17,-22);
  solid(76.81,-19.5,13.6,.38,9,7.2,'旧轨边墙',steel);
  for(const [z1,z2] of [[-44,-17],[-11,18]])
    solid(76.39,-19.9,(z1+z2)/2,.4,36.2,z2-z1,'西井封岩',0x394e58);
  solid(76.39,-25.45,-14,.4,25.8,6,'廊下围岩',0x394e58);
  solid(76.39,-4.54,-14,.4,5.3,6,'廊顶围岩',0x394e58);
  solid(88,-18.3,17.24,22,.48*16,.48,'废矿隧道尽头',stone);
  label(2,81.5,-18.77,16.94,Math.PI,4.55);
  for(const x of [78.6,84.4,91.3,96.4]){
    box(x,-18.28,16.88,.29,7.5,.36,steel);
    box(x,-20.45,16.71,.27,1.45,.12,ochre);
    lamp(x,-18.01,16.47,.78,true);
  }
  box(88,-18.06,16.75,21.7,.21,.18,dark);
  for(let i=0;i<3;i++){
    const x=92.8+.47*i;
    geom.add('round',i===1?rust:steel,x,-19.8,16.45,.33,5.3,.33);
    for(const y of [-21.6,-19.54,-17.6])geom.add('round',dark,x,y,16.45,.44,.16,.44);
  }
  for(const x of [81.5,88.6]) {
    for(const s of [-1,1])box(x+s*.86,-21.93,11.42,.14,.14,10.82,rust);
    for(let i=0;i<15;i++)box(x,-21.98,6.35+i*.73,2.85,.06,.22,0x694b38);
  }
  solid(88.6,-20.9,12.9,2.95,2.18,4.42,'停运矿车');
  box(88.6,-21.24,12.9,3,.4,4.51,dark);
  for(const s of [-1,1]){
    box(88.6+s*1.36,-20.22,12.9,.19,1.84,4.48,rust);
    box(88.6,-20.22,12.9+s*2.12,2.72,1.84,.21,steel);
    for(const q of [-1,1])geom.add('round',black,88.6+s*.93,-21.5,12.9+q*1.31,.85,.21,.85,0,0,Math.PI/2);
    for(let j=0;j<4;j++)box(88.6+s*1.48,-20.26,11.1+1.22*j,.09,1.94,.11,dark);
    box(88.6+s*1.426,-19.32,12.9,.205,.13,4.6,dark);
    box(88.6+s*1.247,-20.23,10.65,.13,1.87,.13,black);
    for(const y of [-20.77,-19.65])box(88.6+s*1.46,y,12.9,.11,.11,4.48,0x673c2a);
    for(let i=0;i<3;i++)box(88.6+s*1.19,-19.76-i*.21,10.55,.19,.09,.07,ochre);
    geom.limb([88.6,-20.95,10.65],[88.6+s*1.2,-19.45,10.65],.13,dark,'box');
  }
  box(88.6,-21.52,10.48,1.05,.07,.6,bone);
  label(7,88.6,-21.23,10.58,Math.PI,1.86);
  lamp(88.6,-21.02,10.54,.85,true);
  rail(98.8,6.1,8.98,-22);rail(98.8,16.41,16.84,-22);
  for(const [x,z,level] of [[81,-25,-12],[81,-19,-12],[81,-13,-12],[81,9,-22],[94,9,-22],[94,15,-22]]){
    box(x,level+.013,z,.085,.03,5.96,ochre);
  }
  for(const x of [79,83.8,92.44,96.1]){
    for(const z of [6.3,16.5]){
      box(x,-28.46,z,.55,12.95,.55,dark);
      box(x,-22.56,11.4,.62,.82,11,dark);
    }
  }
  for(const z of [-27,-20,16.5]){
    const x=z>0?98.65:85.7,y=z>0?-22:-12;
    box(x,y-10,z,.42,20,.5,steel);box(x,y+1.33,z,.12,2.7,.12,dark);
    lamp(x,y+2.63,z,.68,true);
  }
  label(2,78.14,-10.51,-8.96,Math.PI,2.12);
  box(78.14,-10.51,-8.91,2.16,.39,.08,black);
  box(77.25,-11.34,-8.91,.11,1.68,.11,dark);
  label(3,77.04,-10.13,-18.8,Math.PI/2,3.41);
  label(1,77.05,-10.1,-23.69,Math.PI/2,3.56);
  // A continuous closed shell prevents sky leakage. Offset strata mask
  // the joints and catch the light on the far side of the quarry.
  solid(104,-1.73,-12.6,56,1.23,65.2,'采掘场覆岩',0x223341);
  // Two through-cuts. Keep enough camera clearance above each portal.
  for(const [z1,z2] of [[-44,-41.77],[-35.83,7.8],[17.7,20]])
    solid(131,-19,(z1+z2)/2,2,37,z2-z1,'采掘面',stone);
  for(const [z1,z2,y] of [[-41.77,-35.83,-12],[7.8,17.7,-27]]) {
    const h=y+5.34;
    solid(131,(h-1.5)/2,(z1+z2)/2,2,-1.5-h,z2-z1,'过梁',steel);
    solid(131,(y-38.4)/2,(z1+z2)/2,2,y+37.6,z2-z1,'洞基',stone);
    for(const z of [z1,z2])box(129.91,y+2.47,z,.67,5.28,.27,rust);
    box(129.83,h-.14,(z1+z2)/2,.62,.51,z2-z1,steel);
    lamp(130.94,h-.25,(z1+z2)/2,2.4);
  }
  for(const z of [-44,19])solid(104,-19,z,56,37,1.8,'采掘场围岩',0x5a6f7d);
  floor(76,132,-45,20,-38,0x153244);
  solid(114.5,-28,-5.35,6.1,13.6,6.5,'采掘机支墩');
  solid(111.36,-26.68,-29.75,1.88,11.6,11.45,'停机斗轮');
  solid(114.5,-22.32,-17.75,2.05,1.92,24.8,'输送长臂',undefined,.247);
  solid(114.5,-24.8,8.41,5,6.2,5.63,'下挂配重');
  let seed=773;
  const rand=()=> (seed=seed*16807%2147483647)/2147483647;
  const faces=[0x455b67,0x596b74,0x3b5361,0x6e8082,0x526169,0x83918c];
  for(let band=0;band<8;band++){
    for(let j=0;j<14;j++){
      const z=-44+j*4.84+rand()*1.1,y=-33+band*4.7+rand()*1.5;
      const x=129-rand()*2.15;
      if((z< -30 && y> -18 && y< -1) || (z>2 && y> -33 && y< -14)) continue;
      geom.add('box',faces[Math.floor(rand()*6)],x,y,z,4.3+rand()*5,5.4+rand()*2,6+rand()*3,
        rand()*.48-.24,rand()*.18-.09,rand()*.26-.13);
      geom.add('rock',0x364859,x-1.8,y-2.2,z,5,3,7,rand());
      if(j<8 && !(y> -16 && y< -3) && !(y> -32 && y< -20))for(const side of [-1,1]){
        geom.add('rock',faces[Math.floor(rand()*6)],100+j*4,y,-12.5+side*31,8+rand()*7,7,5+rand()*3,rand()*.4);
      }
    }
  }
  for(let j=0;j<76;j++){
    const x=81+rand()*48,z=rand()*62-43;
    geom.add('rock',0x354957,x,-1.86,z,6+rand()*9,1.1+rand()*3.2,7+rand()*8,rand());
  }
  // Broken skylight with parallel roof members, beyond line of travel.
  lamps.add('box',0xc1efff,105,-3.77,-24,13,.24,12);
  for(let i=0;i<8;i++)box(99+i*1.74,-4.06,-24,.27,.46,13,steel);
  for(const y of [-28.7,-15.8]){
    box(121,y,-12,2.76,.61,62,dark);
    for(let i=0;i<22;i++){
      const z=-41+i*2.82;
      box(119.76,y+.6,z,.088,1.05,.088,ochre);
      box(123.21,y-1.02,z,6.8,.37,.33,steel);
      if(i%3===0) lamp(119.74,y+1.1,z,.64);
    }
    for(const h of [.55,1.12])box(119.76,y+h,-12,.08,.082,62,ochre);
  }
  for(const [x,z] of [[108,-30],[103,-4],[121,7],[115,-38],[101,14],[119,-14]]){
    for(let j=0;j<17;j++){
      const a=rand()*6.28,r=rand()*2.2;
      geom.add('spire',j%2?0x94cace:0xbfdbd9,x+Math.cos(a)*r,-33.31,z+r*Math.sin(a),
        .27+rand()*.74,1.36+rand()*4-r,.54,rand(),rand()-.5,rand()-.5);
    }
  }
  finish(hall);
  hall.add(rig,pitWater(time),lightShafts(time));
  // Geometry is static apart from the sample shutter. Bake local matrices
  // once, including for frames when the underground gallery is culled.
  function freeze(node:T.Object3D){
    if(node===shutter)return;
    node.updateMatrix();
    node.matrixAutoUpdate=false;
  }
  root.traverse(freeze);
  const annex=buildMineAnnex(w,hall,solids,time,atlas.place);
  atlas.finish();
  let disposed=false,loading:Promise<boolean>|undefined;
  function load() {
    if (typeof window==='undefined') return;
    return loading??=prepareExcavator().then(model=>{
      if(!disposed){
        const instance=model.clone();
        instance.traverse(freeze);
        rig.add(instance);
      }
      return !disposed;
    }).catch(error=>{
      console.warn('04 号采掘机载入失败',error);
      return false;
    });
  }
  let open=0;
  return {root,scale,load,annex,
    focus(view:T.Vector3) {
      root.visible=view.y<-.45 && view.x>44 && view.z<21;
      hall.visible=root.visible && view.x>66;

      if(root.visible && view.x>47)void load();
    },
    update(dt:number){
      open=T.MathUtils.damp(open,scale.unlocked?1:0,6,dt);
      shutter.position.y=-10.03+3.59*open;
      power.color.setHex(scale.unlocked?mint:scale.load>0?0xffdc69:0xe88a39);
      power.color.multiplyScalar(scale.unlocked?3.5:1.2+scale.held*2.5);
    },
    dispose(){
      disposed=true;scale.dispose();rig.clear();root.removeFromParent();
      for(const b of solids)w.retireBody(b);
      disposeYardParts(root,weight);
    }
  };
}
