import engineers from '../../data/world/villages/outpost07.json';
import farms from '../../data/world/villages/maplevale.json';
import miners from '../../data/world/villages/quarry04.json';
import coast from '../../data/world/villages/whitecove.json';
import type { KitPart } from '../recovery/world/KitArchitecture';
import { villageFinishes } from '../recovery/world/StudioExterior';
import { sampleWorldHeight } from './WorldTerrain';
import type { RegionId } from './WorldRegistry';

export interface VillagePlot {
  id:string;
  regionId:RegionId;
  /** World X/Z, and height of the constructed terrace above grade. */
  pos:[number,number,number];
  yawDeg:number;
  archetype:keyof typeof sections;
  palette:keyof typeof villageFinishes;
  kitCells?:{x:number;y:number;z:number;part:KitPart;turn:number}[];
  enterable:boolean;
}

// Width, depth, storeys, pitch and whether a covered work deck projects.
const sections={
  cottage: [8.8,7.6,1,.53,false],
  duplex: [10.4,8.4,2,.46,true],
  barn: [11.4,9.4,1,.55,false],
  workshop: [10.8,8.4,1,.29,false],
  dorm: [10.5,8,2,.24,true],
  watchpost: [6.2,6,2,.18,true],
} as const;
export const villageIds=['maplevale','outpost07','quarry04','whitecove'] as const;

const blueprints=[...engineers,...farms,...miners,...coast];
function validPlot(p:typeof blueprints[number]):p is VillagePlot {
  return Object.hasOwn(sections,p.archetype) && Object.hasOwn(villageFinishes,p.palette) &&
    villageIds.some(id=>id===p.regionId) && p.pos.length===3 && p.pos.every(Number.isFinite) && Number.isFinite(p.yawDeg);
}
if(!blueprints.every(validPlot))throw new TypeError('Invalid village blueprint');
export const VILLAGE_PLOTS:readonly VillagePlot[]=blueprints;
export const quayRows=[
  {x:324,z:317,back:333,y:2.32,rise:2.32,run:5.6},
  {x:324,z:333,back:344,y:5.24,rise:2.92,run:6.2},
];

/** One local frame for woodwork, glass, NPCs and collision. All houses use
 * +Z out of the front door, matching the existing building kit. */
export function survey(p:VillagePlot) {
  const [x,rise,z]=p.pos;
  const [width,depth,levels,pitch,porch]=sections[p.archetype];
  const yaw=p.yawDeg*Math.PI/180, c=Math.cos(yaw), s=Math.sin(yaw);
  const point=(u:number,v:number)=>({x:x+u*c+v*s, z:z-u*s+v*c});
  const half=width/2, edge=depth/2;
  const grade=sampleWorldHeight(x,z);
  const y=rise || grade;
  const story=p.archetype==='barn' || p.archetype==='workshop' ? 4.85 : 3.41;
  const eave=.16+story*levels, over=half+.55, peak=eave+half*Math.tan(pitch);
  const door=point(0,edge);
  return {p,x,y,z,yaw,c,s,point,width,depth,levels,pitch,porch,story,half,edge,eave,over,peak,door};
}
export type House=ReturnType<typeof survey>;
export const VILLAGE_HOUSES=VILLAGE_PLOTS.map(survey);
export const VILLAGE_DOORS=VILLAGE_HOUSES.filter(h=>h.p.enterable).map(h=>{
  const npc=h.point(-2.1,h.edge+3);
  return {id:h.p.id,regionId:h.p.regionId,yaw:h.yaw,door:{...h.door,y:h.y+.16},
    npc:{...npc,y:sampleWorldHeight(npc.x,npc.z)}};
});

export function inVillage(x:number,z:number,margin=0) {
  if(onVillagePath(x,z,margin))return true;
  if(x>=270-margin && x<=371+margin && z>=311-margin && z<=344+margin)return true;
  return VILLAGE_HOUSES.some(h=>{
    const dx=x-h.x, dz=z-h.z;
    if(Math.abs(dx)>12+margin || Math.abs(dz)>12+margin)return false;
    const v=dx*h.s+dz*h.c;
    return Math.abs(dx*h.c-dz*h.s)<h.half+1+margin && v>=-h.edge-1-margin && v<h.edge+3.6+margin;
  });
}

/** Surveyed footways share the same clear strips as the foliage scatter.
 * Branches abut the main street, so even distant tiles have no z fighting. */
export type DistrictId=typeof villageIds[number];
export type Paving=[x1:number,x2:number,z1:number,z2:number];
export const villagePaths:Record<DistrictId,Paving[]>={
  outpost07:[
    [-152,-89,-287.5,-284.1],[-142,-138,-284.1,-270],
    [-143.4,-140.6,-293,-287.5],[-126.4,-123.6,-296,-287.5],
    [-110.4,-107.6,-293.8,-287.5],[-94,-91.2,-290,-287.5],
  ],
  maplevale:[
    [156,220,-340.5,-337.5],[173.1,176.1,-337.5,-330.34],
    [159.6,162.4,-341.3,-340.5],[178.6,181.4,-346.8,-340.5],
    [197.6,200.4,-347.2,-340.5],[214.6,217.4,-347.2,-340.5],
  ],
  quarry04:[
    [430,482,-110.6,-107.2],[441,445,-126,-110.6],
    [437.6,440.4,-107.2,-102],[454.6,457.4,-107.2,-102],[471.6,474.4,-107.2,-102],
  ],
  whitecove:[
    [321.6,326.4,282.3,311.4],[278,321.6,294,297],[326.4,371,294,297],
    [279.6,282.4,297,300.45],[293.6,296.4,297,301.2],[307.6,310.4,297,301.55],
    [337.6,340.4,297,300.45],[351.6,354.4,297,300.8],[365.6,368.4,297,301.55],
  ],
};
const paths=Object.values(villagePaths).flat();
export function onVillagePath(x:number,z:number,margin=0) {
  return paths.some(([x1,x2,z1,z2])=>x>=x1-margin && x<=x2+margin && z>=z1-margin && z<=z2+margin);
}
