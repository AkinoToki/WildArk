import type { VillageShell } from './VillageArchitecture';
import { villagePaths, type DistrictId, type House } from './VillagePlan';
import { sampleWorldHeight } from './WorldTerrain';

const slate=0x4f5a61, rail=0x76868a, mortar=0x938d82;
const stone=[0xbcb6a3,0xb5b1a4,0xbdb8a8,0xb0aea1,0xb8b4a4];

function pave(shell:VillageShell,x1:number,x2:number,z1:number,z2:number) {
  const b=shell.batch;
  const w=x2-x1,d=z2-z1,alongX=w>d;
  const columns=Math.max(1,Math.round(w/(alongX?1.78:1.39)));
  const rows=Math.max(1,Math.round(d/(alongX?1.39:1.78)));
  const dw=w/columns,dd=d/rows;
  const base=sampleWorldHeight(x1+w/2,z1+d/2);
  b.add('box',mortar,x1+w/2,base-.16,z1+d/2,w,.348,d);
  for(let i=0;i<columns;i++)for(let j=0;j<rows;j++){
    const x=x1+(i+.5)*dw,z=z1+(j+.5)*dd;
    b.add('box',stone[(i*3+j*7+i*j)%stone.length],x,base-.132,z,dw-.027,.32,dd-.027);
  }
}

/** Ceramic lanterns on gusseted steel posts. A single amber patch on the
 * ground conveys the light without introducing any per-lamp light passes. */
function lantern(shell:VillageShell,houses:House[],x:number,z:number,y=sampleWorldHeight(x,z)) {
  const b=shell.batch;
  let slot=0,distance=Infinity;
  for(const [idx,h] of houses.entries()){
    const d=(h.x-x)**2+(h.z-z)**2;
    if(d<distance){slot=idx;distance=d;}
  }
  b.add('box',rail,x,y+.39,z,.48,.78,.48);
  b.add('box',slate,x,y+1.86,z,.16,2.36,.16);
  b.add('box',slate,x,y+3.06,z,.43,.64,.43);
  b.add('box',slate,x,y+3.45,z,.73,.145,.73);
  for(let i=0;i<4;i++){
    const a=i*Math.PI/2;
    shell.windows.paneAt(x+.224*Math.sin(a),y+3.06,z+.224*Math.cos(a),a,slot,.352,.54);
  }
  if(!shell.near)return;
  shell.solid(x,y+1.64,z,.46,3.28,.46);
  b.add('box',rail,x,y+2.72,z,.59,.1,.59);
  b.add('box',0xdda750,x,y+.64,z,.49,.11,.49);
  b.add('box',rail,x,y+3.56,z,.39,.13,.39);
  shell.contacts.pool(x,y,z,2.74);
}

function bench(shell:VillageShell,x:number,z:number,front:number) {
  const b=shell.batch;
  b.add('box',0x815e47,x,.55,z,3.26,.16,.73);
  b.add('box',0x957154,x,.99,z-front*.28,3.23,.41,.1);
  for(const side of [-1,1]){
    b.add('box',rail,x+side*1.27,.27,z,.23,.54,.59);
    b.add('box',slate,x+side*1.27,.83,z-front*.36,.14,.81,.13);
  }
  shell.solid(x,.54,z,3.26,1.08,.73);
}

export function bakeStreets(shell:VillageShell,id:DistrictId,houses:House[]) {
  if(shell.near)for(const strip of villagePaths[id])pave(shell,...strip);
  if(id==='whitecove'){
    for(const side of [-1,1]){
      lantern(shell,houses,324+side*4.44,293);
      lantern(shell,houses,324+side*3.56,317.65,2.32);
      lantern(shell,houses,324+side*3.56,333.57,5.24);
      if(shell.near)bench(shell,324+side*7.2,298,-1);
    }
  } else if(id==='outpost07'){
    lantern(shell,houses,-143.15,-281);
    lantern(shell,houses,-116,-288.36);
    if(shell.near)bench(shell,-133,-288.53,1);
  } else if(id==='quarry04'){
    lantern(shell,houses,448,-106.15);
    lantern(shell,houses,465,-106.15);
    if(shell.near)bench(shell,433,-106.23,-1);
  } else {
    lantern(shell,houses,170,-341.32);
    lantern(shell,houses,190,-341.32);
  }
}
