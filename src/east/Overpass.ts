import { courtBanks } from './CourtBanks';
import { courtGarden } from './CourtGarden';
import { courtGantry } from "./CourtGantry";
import { courtMachinery } from "./CourtMachinery";
import { waterCourt } from './WaterCourt';
import { streetCrowns, streetFloor } from './CityVolumes';
import { urbanPass } from './CityPass';
import * as THREE from 'three';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import type { ProceduralMaterialSet } from '../visuals/ProceduralMaterials';
import { SurfacePaint as Paint } from '../visuals/Weathering';
import { CanyonBatch, rot, type P } from './CanyonBatch';
import { Tenement } from './Tenement';
import { canyonAir } from './CanyonAir';
import { fasciaMount } from './Viaduct';

const steel=0x35424b, soot=0x202d35, plate=0x616d74, ash=0x899596;
const moss=[0x536635,0x859844,0x718b40,0xa3b346,0x487054];

/** E-02. Broken ring road. Sight line from the west faces +X, with the
 * cut through the northern frontage admitting a strip of sunlight. */
export function buildOverpass(group:THREE.Group,physics:PhysicsWorld,_mats:ProceduralMaterialSet,lamps={value:0}) {
  const shell=new CanyonBatch(), detail=new CanyonBatch();
  // Keep the street dressing and its random sequence identical for each
  // shot. Only the review blockout diverts facade parts to unsubmitted buffers.
  const plain=urbanPass==='mass';
  const facadeShell=plain ? new CanyonBatch() : shell;
  const facadeDetail=plain ? new CanyonBatch() : detail;
  const housing=new Tenement(facadeDetail,lamps);
  let seed=92841;
  const random=()=> (seed=seed*16807%2147483647)/2147483647;
  const pick=(arr:number[])=>arr[Math.floor(random()*arr.length)];
  const block=(p:P, size:P, label:string, q=rot(), frontage=false)=>
    physics.addStaticBox(new THREE.Vector3(...p),new THREE.Vector3(...size).multiplyScalar(.5),
      new THREE.Group(),label,frontage ? ['ClimbableWall','Facade'] : ['ClimbableWall'],q);
  const patch=(x:number,y:number,z:number,r:number,batch:CanyonBatch|null=detail)=>{
    for (let i=0;i<5;i++) {
      const pos:P=[x+r*(random()-.5),y+r*.08*random(),z+r*(random()-.5)];
      const size:P=[r*.9,r*(.33+random()*.48),r*.8];
      const tint=pick(moss),angle=random()*4;
      batch?.stone(pos,size,tint,rot(.08,angle,.12),Paint.Growth);
    }
  };

  // A recessed black core, narrow ribs and shattered, half-silvered panes.
  // Both visible fronts have depth at ground level. The blind end retains
  // broad quiet planes, so the skyline stays legible from the garden roof.
  function building(x:number,z:number,w:number,d:number,floors:number,north:boolean) {
    const crown=streetCrowns.find(site=>site.x===x && site.z===z);
    const h=floors*streetFloor;
    const roof=crown?.top ?? h;
    const tone=north?0x959d87:0x697785;
    const front=north ? 1 : -1;
    const base:P=[x,h/2,z], dims:P=[w,h,d];
    shell.box(base,dims,plain?0xcdd1d1:0x303c47);
    // One continuous collider avoids a handhold seam at the old roofline.
    block([x,roof/2+.2,z],[w,roof+.4,d],'街谷旧楼',rot(),true);
    const facade=(alongX:boolean,side:number)=>{
      const shell=facadeShell,detail=facadeDetail;
      const width=alongX?w:d;
      const cols=Math.round(width/(north?2.85:2.26));
      const bay=width/cols;
      const at=(u:number,y:number,v:number):P=>alongX?[x+u,y,z+side*(d/2+v)]:[x+side*(w/2+v),y,z+u];
      if((!north && (x<110 || x>130)) || north && x>130){
        housing.elevation(shell,at,alongX,side,width,floors,x>130 && !north);
        return;
      }
      const slab=(u:number,y:number,v:number,a:number,b:number,c:number,col:number,paint=Paint.Concrete)=>
        shell.box(at(u,y,v),alongX?[a,b,c]:[c,b,a],col,rot(),paint);
      for(let j=0;j<=cols;++j) {
        const u=j*bay-width/2;
        slab(u,h/2,.12,.31,h+.15,.41,tone);
        if(!north && j%2===0) slab(u-.23,h/2,.29,.12,h+.5,.4,steel,Paint.Steel);
      }
      for(let i=0;i<=floors;++i) {
        const y=i*streetFloor;
        const belt=(north || i%3===0);
        slab(0,y+.19,.06,width+.12,belt?.81:.55,.38,tone);
        if (belt) slab(0,y+.18,.32,width+.55,.16,.38,north?0x7d8669:plate);
        if(i===floors) break;
        for(let j=0;j<cols;++j){
          const u=(j+.5)*bay-width/2;
          const color=pick([0x49606c,0x425360,0x354754,0x788b98,0x2d353c]);
          if(random()<.19) {
            slab(u,y+1.7,.052,bay-.22,2.75,.12,tone);
            continue;
          }
          slab(u,y+1.7,.019,bay-.18,2.65,.022,soot,Paint.Steel);
          if(random()<.73) {
            const hw=(bay-.32)*.5;
            const broken=random()>.49;
            const a=at(u-hw,y+3.09,.042), b=at(u+hw,y+3.09,.042),
              c=at(u+hw,y+.61,.042),e=at(u-hw,y+.61,.042);
            detail.flake(a,b,broken?at(u+hw,y+1.6,.042):c,color,Paint.Steel);
            detail.flake(a,broken?at(u-hw*.7,y+.61,.042):c,e,color,Paint.Steel);
            slab(u-.31,y+1.86,.09,.071,2.54,.09,steel,Paint.Steel);
            if(!broken)slab(u,y+2.57,.084,bay-.22,.061,.06,plate,Paint.Steel);
          }
        }
        if(random()<(north?.83:.39)){
          const a=width*(random()-.5)*.55;
          const span=2.4+random()*3;
          const drop=2.6+random()*3.5;
          detail.ivy.grow((u,t)=>at(a+(alongX?side:-side)*(u-.5)*span,y+3.77-drop*t,.51));
          patch(...at(a,y+3.86,.25),.9,facadeDetail);
        }
      }
      const pipe=width*.5-.57;
      slab(pipe,h*.34,.5,.19,.68*h,.23,steel,Paint.Steel);
      for(let k=0;k<h*.68;k+=2.8) slab(pipe,k+.1,.5,.3,.13,.32,plate,Paint.Steel);
    };
    facade(true,front);
    facade(false,-1);
    if (x<130) facade(false,1);
    else {
      // Reinforced blind ends face the open cloud terraces.
      for(const j of [-1,0,1]) shell.box([x+w*.5,h*.5,z+d*.35*j],[.64,h+.4,.69],tone);
      for(let j=0;j<floors;j+=2)shell.box([x+w*.5,streetFloor*j+.6,z],[.47,.65,d+.1],tone);
      detail.ivy.grow((u,t)=>[x+w*.5+.32,h+.18-t*6.6,z+(u-.5)*3.35-d*.21]);
    }
    // Broken roof edges and service plant
    shell.box([x,roof+.18,z],[w+.11,.46,d+.11],tone);
    shell.box([x+1,roof+1.1,z],[w*.43,1.9,d*.52],plate);
    block([x+1,roof+1.1,z],[w*.43,1.9,d*.52],'屋面机房');
    for(let i=0;i<5;i++) {
      const height=.38+random()**2*2.1;
      shell.box([x+(i-2)*w/5,roof+.4+height*.5,z-d*front*.43],[w*.195,height,.58],tone);
      // Keep the street random sequence stable when the rooftop garden replaces these tufts.
      if(i%2) patch(x+(i-2)*w/5,roof+.4,z+d*front*.47,1.6,crown?null:detail);
    }
  }

  building(102.5,6.6,9.2,9.4,2,true);
  building(121,6.3,10.9,8.9,4,true);
  const tower=(site:typeof streetCrowns[number],north:boolean)=>
    building(site.x,site.z,site.w,site.d,site.floors,north);
  tower(streetCrowns[0],true);
  building(105.2,39,12.1,11,5,false);
  tower(streetCrowns[1],false);
  building(136.4,37,12.9,15.4,6,false);

  if(urbanPass==='paint'){
    // Trailing gardens grow over the mechanical floor, across the change
    // from individually framed apartments to instanced upper bays.
    for(const site of streetCrowns){
      const side=site.z<23?1:-1;
      for(const [u,level,width,fall] of [[-.31,0,2.7,3.8],[.18,0,1.6,2.1],[.32,1,2.4,4.7],[-.13,2,1.9,3.2]]){
        detail.ivy.ledge(site.x+site.w*u,site.floors*streetFloor+(level?level*7.68+.64:1.88),
          site.z+side*(site.d/2+.64),width,fall,side);
      }
    }
  }
  courtBanks(shell,detail,plain);
  waterCourt(shell,block,plain);
  if(!plain){
    courtMachinery(shell,detail);
    courtGantry(detail);
    if(urbanPass==='paint') courtGarden(detail);
  }

  // The fallen deck and its skewed box girders are built in bridge space.
  // Keep the physical plane on the driving surface, including its bank.
  const bank=rot(-.48,-.105);
  const deck=(x:number,y:number,z:number):P=>{
    const p=new THREE.Vector3(x,y,z).applyQuaternion(bank);
    return [114+p.x,11.3+p.y,22+p.z];
  };
  const beam=(x:number,y:number,z:number,w:number,h:number,d:number,tint:number,paint=Paint.Concrete)=>
    shell.box(deck(x,y,z),[w,h,d],tint,bank,paint);
  beam(0,0,0,8.5,.9,29,0x798583);
  block(deck(0,-.51,0),[8.5,1.92,29],'倒悬高架',bank);
  for(const x of [-3.7,-1.45,1.45,3.7]) {
    beam(x,-1,0,.46,1.14,29,steel,Paint.Steel);
    beam(x,-1.56,0,.82,.13,29,0x43494d,Paint.Steel);
    for(let i=0;i<13;i++) beam(x,-1,i*2.28-13.7,.61,1.1,.1,plate);
  }
  for(let i=0;i<11;i++) {
    const z=i*2.7-13.5;
    beam(0,-.86,z,8.02,.63,.27,steel);
    if(i%3!==0) {
      beam(-4.05,.87,z,.43,.92,2.7,ash);
      beam(-4.1,.93,z,.47,.18,2.7,0xcaa450,Paint.Enamel);
    }
    if(i<5 || i>8) beam(4,.83,z,.43,.82,2.7,plate);
    if(i%2===0) detail.ivy.grow((u,t)=>{
      const p=deck(-4.24-.48*Math.min(1,5*t),i%3===0?.44:1.3,z+u*3.6-1.8);
      return [p[0],p[1]-t*(i===6?6.9:3.5),p[2]];
    });
  }
  // From above the fractured span still reads as a road. The worn lane
  // paint follows the same banking as the solid, with no extra colliders.
  for(let j=0;j<9;j++) {
    const z=j*3.2-14.13;
    for(const x of [-3.37,0,3.37]) {
      if((x===0 && j===4) || (x<0 && j===3)) continue;
      const h=x===0?1.58:3.12;
      const c=x===0?0xb3b8a9:0xb89a5e;
      const a=deck(x-.072,.458,z), b=deck(x+.072,.458,z+.04);
      const d=deck(x-.072,.458,z+h-.08), e=deck(x+.072,.458,z+h);
      detail.flake(a,d,b,c,Paint.Enamel);
      if((j+Math.round(x))%5!==0) detail.flake(b,d,e,c,Paint.Enamel);
    }
  }
  // One tendril reaches over the weathered left edge of the road sign.
  detail.ivy.grow((u,t)=>{
    const p=deck(-4.18-.99*Math.min(1,t*2.4),.43,-8.44+(u-.5)*1.1);
    return [p[0],p[1]-t*3.03,p[2]];
  });
  for(let i=0;i<3;i++){
    const a=deck(-4.48,.41,-4+i*.6),b=deck(-4.43,.55,9-i);
    let prev=a;
    for(let j=1;j<=14;j++){
      const t=j/14;
      const next:P=[a[0]+(b[0]-a[0])*t-.43*Math.sin(t*Math.PI),a[1]+(b[1]-a[1])*t-(2.3+i*.95)*4*t*(1-t),a[2]+(b[2]-a[2])*t];
      detail.rod(prev,next,i===0?.08:.037,soot);
      prev=next;
    }
  }
  // Sheared left pier with a pair of bent flanges.
  const pier=rot(-.28,0,.14);
  shell.box([113,2.98,12],[4.2,7,3.1],0x708078,pier,Paint.MossySlate);
  block([113,2.98,12],[4.2,7,3.1],'高架裂柱',pier);
  for(const x of [111.1,114.7]) shell.rod([x,0,14.6],[x-1.2,6,11],.43,steel);

  // Steel hoops of the collapsed concourse, built against the northern wall.
  const arch=(n:number,a:number):P=>[118.6+n*1.26+Math.sin(a)*.45,1.4+3.1*Math.sin(a),13.3+2.35*Math.cos(a)];
  for(let n=0;n<7;n++){
    for(let j=0;j<7;j++){
      const a=j*Math.PI/7;
      if(n===0 && j===2)continue;
      detail.rod(arch(n,a),arch(n,a+Math.PI/7),.11,0x92a194);
      if(n===0 && j!==2) detail.rod(arch(0,a),arch(6,a),.093,plate);
    }
    detail.rod(arch(n,0),[118.6+n*1.26,0,15.65],.14,steel);
  }
  shell.box([122.45,.65,15.38],[8.32,1.3,.48],plate);
  block([122.45,.65,15.38],[8.32,1.3,.48],'温室地梁');
  detail.ivy.ledge(120,1.35,15.66,3.1,1.3);

  // Decommissioned maintenance crawlers. The second one is lying along a
  // fallen slab. Its hull, wheel hubs and tilted cab share one local frame.
  function crawler(center:P,yaw:number,list:number,tint:number) {
    const q=rot(list,yaw,list*.5);
    const p=(x:number,y:number,z:number):P=>{
      const a=new THREE.Vector3(x,y,z).applyQuaternion(q);
      return [center[0]+a.x,center[1]+a.y,center[2]+a.z];
    };
    const part=(x:number,y:number,z:number,w:number,h:number,d:number,col:number,paint=Paint.Steel)=>
      shell.box(p(x,y,z),[w,h,d],col,q,paint);
    const hull:P=[5.25,1.32,2.44];
    part(0,-.03,0,5.25,1.26,2.44,tint);
    block(center,hull,'养护履车',q);
    part(-1.12,1,0,1.87,1,2.34,steel);
    block(p(-1.12,1,0),[1.87,1,2.34],'驾驶室',q);
    part(-1.12,1.52,0,2.04,.11,2.51,tint);
    part(-2.08,1,0,.12,.88,.1,tint);
    part(-2.63,-.21,0,.23,.24,2.76,soot);
    for(let i=0;i<6;i++)part(-2.65,.49-i*.093,0,.086,.048,1.23,soot);
    part(-2.66,-.22,.16,.081,.13,.54,0xb39b71);
    for(let i=0;i<12;i++)part(-.21+i*.22,-.12,0,.13,.12,2.55,steel);
    part(-2.71,-.46,.31,.081,.13,.14,steel);
    for(let i=0;i<4;i++) part(-2.07,1.58,.48-i*.32,.14,.16,.19,0xcaab68);
    for(let i=0;i<9;i++) detail.stone(p(-2.65,.5-.16*Math.sin(i*.51),.83-i*.19),
      [.064,.32*Math.max(.13,Math.sin(i*.55)),.35],pick(moss),q,Paint.Growth);
    for(const s of [-1,1]) {
      part(-2.14,.98,.51*s,.14,.55,.83,0x22303c,Paint.Enamel);
      // Sun visor, stalled wiper and a split across the lamination. The
      // crack is a pair of hairline triangles flush with the tilted glass.
      shell.rod(p(-2.223,.724,.21*s),p(-2.223,.888,.65*s),.022,soot);
      shell.rod(p(-2.226,.823,.45*s),p(-2.226,1.14,.574*s),.026,steel);
      if(s===1){
        shell.flake(p(-2.214,1.252,.784),p(-2.214,.988,.662),p(-2.214,1.041,.658),0x9ba6a6,Paint.Steel);
        shell.flake(p(-2.214,1.046,.675),p(-2.214,1.039,.681),p(-2.214,.957,.874),0xd6c9ad,Paint.Steel);
      }
      part(-2.14,1.36,.521*s,.27,.073,1.135,plate);
      part(-2.66,.25,.88*s,.11,.19,.36,0xa79b7b);
      part(-1.93,1.36,1.48*s,.064,.064,.56,steel);
      part(-1.96,1.16,1.7*s,.15,.43,.19,soot);
      part(-1.19,1,1.19*s,1.43,.68,.08,soot,Paint.Enamel);
      part(-1.19,1.377,1.239*s,1.68,.051,.062,plate);
      part(-1.19,.671,1.237*s,1.68,.044,.064,plate);
      part(-1.13,-.398,1.341*s,1.49,.09,.22,plate);
      part(1.36,-.137,1.246*s,1.41,.054,.057,plate);
      part(-.74,1,1.26*s,.11,.78,.11,tint);
      part(-1.21,.04,1.26*s,1.6,.81,.11,tint);
      part(-.61,.21,1.34*s,.31,.064,.08,steel);
      part(0,.07,1.29*s,5.02,.17,.15,0xc69949);
      for(const x of [-1.68,.89,1.78]) {
        const axle=p(x,-.58,1.21*s);
        shell.tire(axle,[1.07,1.07,.42],0x222932,q);
        shell.tire(p(x,-.58,1.433*s),[.62,.62,.072],plate,q);
        shell.tire(p(x,-.58,1.48*s),[.34,.34,.105],steel,q);
      }
      for(let i=0;i<9;i++)part(.17+i*.24,.36,1.24*s,.14,.29,.03,steel);
    }
    part(.42,.74,0,.46,.29,1.84,plate);
    for(let i=0;i<4;i++) part(1.1+i*.4,.65,0,.24,.17,1.59,steel);
    for(let i=0;i<3;i++)patch(...p(.7+i*.65,.83,i*.44-.56),.82);
    detail.ivy.grow((u,t)=>{
      const a=p(-2.27,1.6,-.46-(u-.5)*1.55);
      return [a[0],a[1]-.81*t,a[2]];
    });
    detail.ivy.grow((u,t)=>{
      const a=p(1.14+1.8*(u-.5),.71,1.32);
      return [a[0],a[1]-1.4*t,a[2]];
    });
  }

  crawler([112.5,.91,17.24],-.36,.09,0x78856a);
  crawler([115.9,.76,28.98],-.57,.48,0x775347);

  // A remnant of the maintenance depot's painted 07 on the west wall.
  // Leave the warning yellow to the receiver and the nearby road stripe.
  const panel=(u:number,v:number,offset=0):P=>[113.14-offset,4.69+.66*v,32.48+.66*u];
  const sign=(u:number,v:number,w:number,h:number,tint:number,offset=0)=>
    detail.box(panel(u,v,offset),[.045,h*.66,w*.66],tint,rot(),Paint.Enamel);
  sign(0,0,3.52,2.37,0x354849);
  sign(-1.56,0,.14,2.35,0xab7b43,.06);
  sign(0,-.99,3.44,.09,0x94a99b,.06);
  for (const u of [-1.05,-.36]) sign(u,.06,.15,1.36,0xa0ab97,.06);
  for (const v of [-.57,.7]) sign(-.71,v,.56,.15,0x9ca89b,.06);
  sign(.54,.7,1.07,.16,0x9ca89b,.06);
  detail.rod(panel(1.02,.7,.06),panel(.39,-.64,.06),.1,0xa0ab97);
  for(const u of [-1.39,1.44]) detail.rod(panel(u,.97),panel(u,1.63,-.68),.077,steel);

  // Large cracked sheets become climbing steps, the scatter around them
  // stays low enough that it does not require individual physics bodies.
  for(const [x,z,width,depth,yaw,lean] of [
    [104.6,14,6.8,2.9,.35,.35],[109,32.7,7.5,4,.26,-.44],[115,30.5,6,3,.44,-.33],
    [127.3,13.7,6.4,3,-.76,.39],[131,29.6,6.35,3.2,-.7,-.25],[137.6,15.5,5.88,3.5,-.25,.28],
  ]){
    const q=rot(lean,yaw,-.18);
    const spot:P=[x,.64,z],size:P=[width,.8,depth];
    shell.box(spot,size,0x79857a,q,Paint.MossySlate);
    block(spot,size,'塌落路板',q);
  }
  for (const side of [-1,1]){
    for(let i=0;i<110;i++){
      const x=98.8+random()*43.5, r=.13+random()**2*1.25;
      const z=23+side*(4.6+random()*4);
      detail.stone([x,r*.13,z],[r*1.73,r,r*1.1],pick([plate,steel,ash,0x5f6760]),rot(-.33,random()*6,random()));
      if(i%4===1)patch(x,r*.39,z,r*.98);
    }
    for(let i=0;i<21;i++){
      const x=99+2.08*i, z=23+side*4.54;
      if(random()<.76) detail.box([x,.058,z],[1.98,.13,.23],ash,rot(0,.04*random(),(random()-.5)*.05));
      if(random()<.6) detail.box([x,.017,z-side*.27],[1.31,.017,.081],0xba9d55);
    }
  }
  // A short, wind-twisted service frame and its slack catenary.
  for(let i=0;i<2;i++){
    const z=27.8+i*.14;
    let prev:P=[119.2,8.6,z+3.18];
    for(let j=1;j<=12;j++) {
      const t=j/12;
      const next:P=[119.2+13.3*t,8.6+2.3*t-(9.5+i*2.8)*t*(1-t),z+3.18-1.68*t-.91*Math.sin(t*3.14)];
      detail.rod(prev,next,.039,soot);
      prev=next;
    }
  }
  // The defunct trolley suspension crosses the street diagonally. Both
  // lines are fixed to the lintels, well above the street-level flight path.
  for (const [x,y,z,s] of [[131.1,11.98,14.51,1],[141.17,16.27,29.38,-1]]) {
    detail.box([x,y,z+s*.27],[.52,.78,.71],steel);
    detail.rod([x,y-.29,z],[x+.04,y,z+s*1.04],.1,plate);
    detail.rod([x,y+.16,z],[x-.13,y+.21,z+s*1.24],.11,steel);
  }
  for(let i=0;i<2;i++){
    const at=(t:number):P=>[131.1+10.07*t-i*.07-.51*t*(1-t),
      12.05+4.28*t+.11*i-(10.6-i*3.79)*t*(1-t),15.5+12.87*t];
    for(let j=0;j<15;j++) detail.rod(at(j/15),at((j+1)/15),i?.022:.038,soot);
  }
  // A winter silhouette against the bright aperture beyond the bridge.
  function limb(base:P,rise:number,lean:number,width:number,n:number) {
    const next:P=[base[0]+(random()-.5)*rise,base[1]+rise,base[2]+lean];
    detail.rod(base,next,width,0x423f34);
    if(n===0)return;
    limb(next,rise*.69,lean*.56+(random()-.5)*rise,width*.62,n-1);
    limb(next,rise*.49,(random()-.5)*rise*1.77,width*.51,n-1);
  }
  limb([130.4,0,14.45],3.26,1.18,.33,5);
  limb([138.45,.05,28.57],4.33,-1.02,.45,5);

  // Cracked street slabs, crossed by a pair of recessed tram rails.
  // Keep the centre line clear and break the rails where the flyover fell.
  for(let i=0;i<19;i++){
    for(const side of [-1,0,1]){
      const x=99.2+2.4*i,z=23+1.97*side;
      if((i>5 && i<9 && side!==0) || (side!==0 && random()<.19)) continue;
      const tone=pick([0x818980,0x68746b,0x718480,0x7e847e]);
      const y=.029+random()*.013;
      const a:P=[x-1.17,y,z-.97],b:P=[x+1.17,y,z-.97],c:P=[x+1.17,y,z+.97],d:P=[x-1.17,y,z+.97];
      const u:P=[x+.55-random()*.91,y,z-.97],v:P=[x-.55+random()*.97,y,z+.97];
      detail.flake(a,u,d,tone,Paint.MossySlate);
      detail.flake(u,v,d,tone,Paint.MossySlate);
      if(!side || random()<.78){
        u[0]+=.058;v[0]+=.09;
        detail.flake(u,b,v,tone,Paint.MossySlate);
        detail.flake(v,b,c,tone,Paint.MossySlate);
      }
      if(side && i%3!==1){
        detail.box([x,y+.004,z+side*.51],[1.56,.006,.073],0xd5a95b,rot(),Paint.Enamel);
      }
    }
    const x=99.2+2.4*i;
    for(const side of [-1,1]){
      if(i===7 || (side===1 && i===8))continue;
      const z=23+.76*side;
      const span=i===6 || i===9 ? 1.55 : 2.39;
      const railX=x+(i===6?-.42:i===9?.42:0);
      detail.box([railX,.044,z],[span,.009,.138],0x453f37,rot(),Paint.Steel);
      detail.box([railX,.052,z],[span-.03,.013,.078],0x927c64,rot(),Paint.Steel);
      detail.box([railX,.06,z+.023],[span-.08,.006,.021],0xb2b4a8,rot(),Paint.Steel);
      if(i%3!==1){
        for(const offset of [-.57,.57]){
          detail.box([railX+offset,.053,z],[.082,.025,.24],0x544338,rot(),Paint.Steel);
        }
      }
      if(i%4===1){
        const gutter=z+side*2.57;
        detail.box([x,.022,gutter],[1.15,.044,.42],soot,rot(),Paint.Steel);
        for(let k=-5;k<=5;k++)detail.box([x+k*.097,.05,gutter],[.048,.018,.43],plate,rot(),Paint.Steel);
      }
      // Rubble gathers along the outside of the rail bed.
      for(let k=0;k<8;k++){
        const r=.03+random()**2*.14;
        detail.stone([x+random()*2-.9,.045,z+side*(1.87+random()*1.65)],[r*1.8,r*.54,r],pick([plate,ash,0x918570]),rot(.2,random()*6,.1));
      }
    }
  }
  // Cold deep joints between deck sections and ivy hanging from the underside.
  for(const span of [-5.4,2.7,8.1]){
    detail.ivy.grow((u,t)=>{
      const a=deck((u-.5)*5.2,-1.13,span);
      return [a[0],a[1]-t*(span>8?3.75:2.64),a[2]];
    });
  }
  // Surviving service lamps give the large arch a human scale.
  for(const center of [[100.2,27.03],[129.2,17.76]]){
    const [x,z]=center;
    const s=z<23?1:-1;
    const pt:P=[x+.42,4.7,z-s*.51],lamp:P=[x+.45,5.14,z+s*1.23];
    detail.rod([x,0,z],pt,.15,steel);
    detail.rod(pt,lamp,.12,plate);
    detail.box(lamp,[.52,.19,1.07],plate);
    detail.box([lamp[0],lamp[1]-.11,lamp[2]],[.48,.067,.95],0xb4c9c8,rot(),Paint.Enamel);
    detail.box([x,.56,z],[.25,1.12,.25],steel);
    for(let i=0;i<3;i++)detail.box([x,.24+.19*i,z],[.26,.088,.26],0xc3a344);
  }

  housing.finishWall(shell.finish(group,'断环高架 · 主体',true));
  // Keep the solid skyline in the original valley. Shed only the fine
  // window splinters, grass and airborne motes beyond the haze. Offset the
  // child back so the painterly shader and colliders still share coordinates.
  const lod=new THREE.LOD(), near=new THREE.Group();
  lod.position.set(121,6,23);
  near.position.copy(lod.position).negate();
  housing.finish(detail.finish(near,'断环高架 · 温室与垂藤',false));
  const fascia=new THREE.Group();
  fascia.name=fasciaMount;
  fascia.position.set(...deck(0,0,0));
  fascia.quaternion.copy(bank);
  near.add(fascia);
  const update=canyonAir(near,random);
  lod.addLevel(near,0);
  lod.addLevel(new THREE.Group(),86,.05);
  group.add(lod);
  return update;
}
