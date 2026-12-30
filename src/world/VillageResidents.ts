import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { PaintedBatch } from '../recovery/world/PaintedBatch';
import { VILLAGE_DOORS, villageIds } from './VillagePlan';
import type { GroundPoint } from './WorldTerrain';

const jobs={
  miller:['谷仓管事','收好的灰芦麦放在谷仓。去门边的黄牌就能查到库存。',0x5f8c7b,0xe9e1c9],
  worker:['采枫女工','顺着石径找挂木桶的红枫。采完的枫露，要等一会儿才会再积起来。',0xd36b31,0x603d32],
  fitter:['线路维修员','接上电，屋里会亮起更多灯。过载时，先检查最近的分线塔。',0x367586,0x39343a],
  miner:['值班矿工','从井口往下走，别忘了回头记住升降梯的位置。',0x35414d,0x302e35],
  conductor:['列车乘务员','沿石阶上去，能看见整座白汀湾的窗灯。',0xe5e2cf,0x503837],
} as const;
type Job=keyof typeof jobs;
const assignments:Record<string,Job>={
  'farm-01':'miller','farm-02':'worker','eng-02':'fitter','pit-02':'miner','bay-03':'conductor','bay-04':'worker',
};
export const RESIDENTS=VILLAGE_DOORS.map(({id,npc,yaw,regionId})=>{
  const job=assignments[id];
  const [name,text]=jobs[job];
  return {...npc,regionId,job,name,text,yaw};
});

export function greeter(point:GroundPoint & {y:number}){
  return RESIDENTS.find(r=>(r.x-point.x)**2+(r.z-point.z)**2+(r.y-point.y)**2<2.4**2);
}

const orb=new T.SphereGeometry(.5,12,9);
const ink=0x262734, cream=0xffedce, skin=0xffc8a0, amber=0xf1ae39, leather=0x674435;
function dress(b:PaintedBatch,job:Job){
  const [,,coat,hair]=jobs[job], farmer=job==='miller',staff=job==='conductor',apron=job==='worker';
  const helmet=job==='fitter'||job==='miner';
  const hat=farmer?0xe9b75f:staff?0xf5f2e1:apron?0xde662a:job==='miner'?ink:amber;
  const gold=0xf1c263, trim=apron?cream:staff?gold:ink;
  // 1.48 m figure, 53 cm head. The baked cap and props share the body draw.
  b.add('trunk',coat,0,.658,0,.468,.48,.357);
  b.add('round',ink,0,.589,0,.458,.069,.348);
  b.add('box',amber,0,.589,.18,.094,.055,.024);
  b.add('round',trim,0,.897,0,.381,.12,.312);
  b.add('box',staff?0xad4436:trim,0,.82,.172,.083,.194,.033);
  if(apron || staff) {
    b.add('trunk',staff?0x3a4757:coat,0,.508,0,.566,.315,.432);
    if(apron)b.add('box',cream,0,.601,.206,.312,.312,.028);
  }
  b.add(orb,hair,0,1.203,-.045,.635,.602,.556);
  b.add(orb,skin,0,1.176,.06,.553,.493,.485);
  for(const s of [-1,1]){
    b.add('round',ink,s*.101,.304,0,.154,.38,.157);
    b.add('round',leather,s*.103,.132,.009,.178,.185,.187);
    b.add(orb,leather,s*.106,.074,.046,.207,.145,.285);
    if(helmet)b.add('box',amber,s*.103,.295,.08,.138,.089,.021);
    b.limb([s*.19,.833,0],[s*.286,.601,.081],.185,staff?amber:coat,'round');
    b.add('round',trim,s*.282,.609,.082,.194,.076,.19,0,-.24,s*.38);
    b.add(orb,helmet?leather:skin,s*.302,.532,.125,.151,.177,.165);
    b.add(orb,hair,s*.239,1.209,.114,.117,.367,.185,0,-.13,s*.08);
    b.add(orb,0xfff6e4,s*.109,1.15,.273,.116,.129,.039,s*.31);
    b.add(orb,ink,s*.103,1.153,.289,.082,.112,.029,s*.28);
    b.add(orb,job==='fitter'?0x69b7b2:0xb97842,s*.102,1.131,.301,.06,.049,.018);
    b.add(orb,0xffffff,s*.103-.013,1.178,.305,.026,.03,.015);
    b.add(orb,hair,s*.108,1.249,.267,.115,.026,.024,s*.32,0,s*.14);
    b.add(orb,0xec9277,s*.162,1.072,.231,.068,.026,.021,s*.6);
    if(farmer)b.add(orb,hair,s*.06,1.043,.261,.165,.069,.079,0,0,-s*.23);
  }
  b.add(orb,0xa85e4a,0,1.062,.276,.064,.024,.014);
  b.add(orb,hair,-.073,1.34,.213,.349,.172,.154,0,.07,.29);
  b.add(orb,hair,.133,1.347,.185,.23,.201,.183,0,.47,-.49);
  b.add(orb,hat,0,1.385,-.005,.685,.367,.626);
  if(apron){
    b.add(orb,hair,.03,1.115,-.314,.323,.482,.288);
    b.add('bud',cream,-.315,1.365,.088,.125,.138,.057);
    b.add('bud',cream,-.325,1.344,.109,.066,.182,.046,0,.12,-1.1);
  }else{
    const rim=farmer?.976:staff?.773:.695;
    b.add('round',hat,0,1.364,.039,rim,.052,rim*.94);
    b.add('round',farmer?leather:staff?0x304159:0x55565d,0,1.427,0,.675,.072,.628);
    b.add('round',helmet?ink:gold,0,1.432,.319,.136,.08,.136,0,Math.PI/2);
    b.add('round',0xffeda6,0,1.434,.363,.095,.027,.095,0,Math.PI/2);
  }
  if(farmer){
    b.add(orb,cream,0,.98,.177,.322,.267,.161);
    b.add('trunk',0xb87a3d,.385,.428,.172,.361,.191,.314,0,0,Math.PI);
    for(let i=0;i<5;i++)b.add(orb,i%2?0xb93728:amber,.375+.099*Math.cos(i*1.4),.537,.193+.079*Math.sin(i*1.4),.126,.125,.122);
  }else if(helmet){
    b.add('box',0x9faeb7,.316,.577,.205,.062,.617,.059,0,0,-.18);
    if(job==='miner')b.add('spire',0x99a5b2,.37,.86,.204,.132,.421,.11,0,0,1.74);
    else for(const s of [-1,1])b.add('box',0xb9c2be,.38+s*.059,.884,.204,.055,.156,.067,0,0,-.24*s);
  }else if(staff){
    b.add('round',ink,.339,.389,.144,.041,.296,.041);
    b.add('round',0xffcd64,.339,.315,.144,.177,.19,.177);
    for(const y of [.202,.425])b.add('round',ink,.339,y,.144,.204,.049,.204);
  }
}

export class VillageResidents {
  private readonly paint=new T.MeshStandardMaterial({vertexColors:true,roughness:.78});
  private readonly groups=new Map<string,T.Mesh>();
  constructor(private scene:T.Scene){}
  update(feet:GroundPoint,origin:GroundPoint) {
    for(const id of villageIds) {
      const near=RESIDENTS.some(r=>r.regionId===id && (r.x-feet.x)**2+(r.z-feet.z)**2<90**2);
      let group=this.groups.get(id);
      if(near && !group){
        const batch:T.BufferGeometry[]=[];
        for(const r of RESIDENTS)if(r.regionId===id){
          const figure=new PaintedBatch();
          dress(figure,r.job);
          const geo=figure.bake().rotateY(r.yaw).translate(r.x,r.y,r.z);
          batch.push(geo);
        }
        group=new T.Mesh(mergeGeometries(batch),this.paint);
        batch.forEach(g=>g.dispose());
        group.name=id+' · residents';
        group.castShadow=group.receiveShadow=true;
        this.groups.set(id,group);
        this.scene.add(group);
      }
      if(group){
        group.visible=near;
        group.position.set(-origin.x,0,-origin.z);
      }
    }
  }
}
