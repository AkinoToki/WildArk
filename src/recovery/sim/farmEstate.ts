import type { RecoverySnapshot } from './types';
import { ECOLOGY_CONFIG } from './ecology';

export type Crop = 'wheat'|'buckwheat'|'citrus'|'marigold'|'greens';
export type Forage = 'buckwheat'|'citrus'|'pepper'|'shoot'|'bloom'|'fungus'|'sap';
export const farmNames: Record<Crop|Forage,string> = {
  wheat:'灰芦麦', buckwheat:'荞花', citrus:'柑实', marigold:'金盏菊', greens:'高原野蔬',
  pepper:'苦叶椒', shoot:'芽针', bloom:'魔甘草', fungus:'木屑菌', sap:'枫露',
};
export const GRANARY_SIGN={x:163,z:-340.75};
export const MAPLE_TAPS=[{x:174,z:-304},{x:150,z:-280}];
export const FIELD_NODES: ReadonlyArray<{x:number;z:number;kind:Forage}>= [
  {x:173,z:-292,kind:'citrus'}, {x:152,z:-283,kind:'buckwheat'},
  {x:164,z:-282,kind:'bloom'}, {x:172.9,z:-310.5,kind:'fungus'},
  {x:157,z:-327,kind:'pepper'}, {x:167,z:-327,kind:'shoot'},
  ...MAPLE_TAPS.map(p=>({...p,kind:'sap' as const})),
  {x:-462,z:-105,kind:'buckwheat'}, {x:-472,z:-149,kind:'fungus'},
  {x:-406,z:190,kind:'pepper'}, {x:-436,z:201,kind:'citrus'},
  {x:-395,z:261,kind:'fungus'}, {x:-66,z:-259,kind:'shoot'},
  {x:475,z:-109,kind:'shoot'}, {x:451,z:292,kind:'citrus'},
  {x:-25,z:372,kind:'pepper'}, {x:413,z:-85,kind:'bloom'},
];
export const GROW_BACK=900; // 90 simulation seconds, never wall time
const dose=ECOLOGY_CONFIG.field.waterDoseMl;
const cropNames:Crop[]=['wheat','buckwheat','citrus','marigold','greens'];

// Numbering follows the flume gate order. Start with staggered ripeness so
// shutting the pump off never causes crops to change state from visual time.
export const TERRACES=[0,1,2].map(i=>({z:-291-14*i,y:.15+.19*i}));
export const FARM_PLOTS = TERRACES.flatMap(({z,y},level) =>
  Array.from({length:18},(_,j)=>{
    const col=j%6, row=Math.floor(j/6);
    const kind:Crop=level===1 && col<4 ? cropNames[col+1] : 'wheat';
    const initial=level===0 ? 9 : level===1 ? [1,4,7,9,4,5][(row+col)%6] : row===0 ? 7 : 9;
    // Permanent marigold verges at the feet of the three terraces.
    const units=row===2 || (level===1 && Math.abs(col-2)<=1) ? 4 : 3;
    return {x:149+4*col,y,z:z+(row-1)*4,kind,initial,units};
  })
);

interface PlotCare {
  hand:number; // sent ripe grain to the barn before the automatic collection
  boost:number; // a living-phase pulse needs one previous watering
}
interface Picking {lastTick:number; count:number}
export interface EstateState {
  irrigatedMl:number;
  care:PlotCare[];
  store:Record<Crop,number>;
  forage:Picking[];
}

const emptyStore=()=>({wheat:0,buckwheat:0,citrus:0,marigold:0,greens:0});
export function ensureEstate(s:RecoverySnapshot) {
  return s.farmEstate ??= createEstate();
}
export function createEstate():EstateState {
  return {
    irrigatedMl:0, care:FARM_PLOTS.map(()=>({hand:0,boost:0})), store:emptyStore(),
    forage:FIELD_NODES.map(()=>({lastTick:-1,count:0})),
  };
}

function watered(f:EstateState,i:number) {
  const n=f.irrigatedMl/dose;
  return Math.floor(n/FARM_PLOTS.length) + Number(i<n%FARM_PLOTS.length);
}
function age(f:EstateState,i:number) {
  return FARM_PLOTS[i].initial+watered(f,i)+f.care[i].hand+f.care[i].boost;
}
export function cropStage(f:EstateState,i:number) {
  return Math.floor((age(f,i)%10)/3);
}

function deposit(f:EstateState,i:number) {
  const plot=FARM_PLOTS[i];
  f.store[plot.kind]+=plot.units;
}

/** Only called by the paid pump step, after any legacy kitchen-garden draw.
 * Each whole dose opens one gate. The gate's cursor is the water ledger. */
export function irrigateEstate(f:EstateState) {
  const i=(f.irrigatedMl/dose)%FARM_PLOTS.length;
  f.irrigatedMl+=dose;
  if (age(f,i)%10===0) deposit(f,i);
}

export function tendPlot(s:RecoverySnapshot,i:number,bio:boolean,apply:boolean) {
  const f=ensureEstate(s);
  const p=FARM_PLOTS[i], c=f.care[i];
  const name=farmNames[p.kind];
  if(cropStage(f,i)===3) {
    if(!apply)return 'F 收割'+name+' · 自动送入谷仓';
    c.hand++;
    deposit(f,i);
    s.header.revision++;
    return name+' × '+p.units+' 已入仓 · 库存 '+f.store[p.kind];
  }
  if(c.boost<watered(f,i)) {
    if(!bio)return name+' · 按 4 切换生息催长';
    if(!apply)return 'F 生息催长 · '+name;
    c.boost++;
    s.header.revision++;
    return name+' · '+(cropStage(f,i)===3 ? '已成熟' : '已催长，等待下一轮灌溉');
  }
  return name+' · '+(s.grid?.pumpRunning ? '明渠灌溉中' : '接通西岸水泵可灌溉');
}

export function canGather(f:EstateState,i:number,tick:number) {
  return f.forage[i].lastTick<0 || tick-f.forage[i].lastTick>=GROW_BACK;
}
export function gatherPlant(s:RecoverySnapshot,i:number,apply:boolean) {
  const kind=FIELD_NODES[i].kind, name=farmNames[kind];
  const f=s.farmEstate;
  if(f && !canGather(f,i,s.header.tick))
    return name+' · '+Math.ceil((f.forage[i].lastTick+GROW_BACK-s.header.tick)/10)+' 秒后可采';
  if(!apply)return 'F '+(kind==='sap' ? '接取枫露' : '采集'+name);
  const {forage}=ensureEstate(s);
  const p=forage[i];
  p.lastTick=s.header.tick;
  p.count++;
  s.header.revision++;
  const total=forage.reduce((n,r,j)=>n+(FIELD_NODES[j].kind===kind?r.count:0),0);
  return name+(kind==='sap'?' 200 mL':' × 1')+' · 随身累计 '+(kind==='sap'?total*200+' mL':total);
}

export function validEstate(s:RecoverySnapshot) {
  const f=s.farmEstate;
  if(f===undefined)return true;
  const whole=(x:number)=>Number.isSafeInteger(x) && x>=0;
  if(!f || !whole(f.irrigatedMl) || f.irrigatedMl%dose!==0 || f.irrigatedMl>(s.grid?.irrigatedMl??0)
    || !Array.isArray(f.care) || f.care.length!==FARM_PLOTS.length
    || !Array.isArray(f.forage) || f.forage.length!==FIELD_NODES.length
    || !f.store || Object.keys(f.store).length!==cropNames.length)return false;
  const expected=emptyStore();
  for(const [i,p] of FARM_PLOTS.entries()){
    const c=f.care[i];
    if (!c || !whole(c.hand) || !whole(c.boost) || c.boost>watered(f,i))return false;
    const harvests=Math.floor(age(f,i)/10);
    if(c.hand>harvests)return false;
    expected[p.kind]+=harvests*p.units;
  }
  if(cropNames.some(k=>!whole(f.store[k]) || f.store[k]!==expected[k]))return false;
  for(const node of f.forage) {
    if(!node || !whole(node.count) || (node.count===0 ? node.lastTick!==-1 :
      !whole(node.lastTick) || node.lastTick>s.header.tick || (node.count-1)*GROW_BACK>node.lastTick))return false;
  }
  return true;
}
