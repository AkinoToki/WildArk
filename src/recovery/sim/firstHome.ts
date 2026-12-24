import { preset, studioCost, type Furnishing, type FurnitureKind, type StudioDesign } from './studio';
import { flat, goods, stations, type HomesteadState } from './homestead';
import type { Vec3Like } from './types';

// A starter uses the same reusable furniture allowance and construction bill as a custom house.
export function firstHome(small:boolean) {
  const design:StudioDesign={...preset('cabin',2419),width:small?5:6,depth:small?4:5,
    palette:small?0:2,roomStyles:[{level:0,room:0,purpose:'sleep'}]};
  const items:Furnishing[]=[];
  const put=(kind:FurnitureKind,x:number,z:number,turn=0)=>items.push({kind,x,z,turn,level:0});
  const a=design.width/2, b=design.depth/2;
  put('bed',1-a,1.25-b);
  put('lamp',.5-a,b-.5);
  put('table',a-1.0,-.25);
  put('chair',a-1,1,2);
  put('rug',0,0);
  if(!small){
    put('cabinet',a-1,.5-b);
    put('stove',0,.75-b);
    put('plant',a-.5,b-.5);
  }
  return {design,items};
}
export function buildingBill(h:HomesteadState,d:StudioDesign,feet:Vec3Like) {
  const cost=studioCost(d);
  return (['wood','metal','brick'] as const).flatMap(key=>{
    const need=cost[key]??0;
    if(!need)return [];
    const station=key==='wood'?stations[0]:stations[1];
    const source=key==='brick'?'07 洗矿场压砖后领取并调拨':
      station.name+' · '+Math.round(flat(station,feet))+' m'+(key==='metal'?' 或调拨铁锭':' 或修剪糖枫');
    return [{key,name:goods[key],need,have:h.cargo[key],gap:Math.max(0,need-h.cargo[key]),source}];
  });
}
