import type { RecoverySnapshot, Vec3Like } from '../sim/types';
import { canResetMine, minePowered } from '../sim/mineCircuit';

type Flags = Pick<RecoverySnapshot,'sample04'|'brake04'|'drain04'|'power04'>;
const at=(x:number,y:number,z:number):Vec3Like=>({x,y,z});

// The survey follows the same clearance-tested lanes as the walking controller.
// A projected crossing in X/Z does not imply an intersection (balcony over stairs).
const nodes={
  W:at(60.4,-7.2,-35), elbow:at(72,-7.2,-35), west:at(72,-12,-14),
  Y:at(81.5,-12,-14), lookout:at(94.42,-12,-13),
  A:at(81.5,-12,-31), lab:at(94.25,-12,-31), door:at(94.25,-12,-38),
  steps:at(94.25,-17,-11), G:at(81.5,-22,8.2), foot:at(94.25,-22,8.2),
  rail:at(94.25,-22,12.7), F:at(103,-22,12.7), bank:at(105.25,-22,12.7),
  shore:at(118,-27,12.7), bottom:at(137,-27,10.8), E:at(146,-27,10.8),
  B:at(103,-12,-38), top:at(137,-12,-38), bay:at(146,-12,-38), C:at(146,-12,-35),
  north:at(155,-12,-38), landing:at(155,-20,-12), south:at(155,-27,10.8),
  D:at(160.7,-20,-12), ramp:at(103,-22,-18.6), H:at(103,-22,-9),
};
type Node = keyof typeof nodes;
const roads:Node[][]=[
  ['W','elbow','west','Y','lookout'], ['Y','A','lab','door','B','top','bay','north'],
  ['Y','G','foot','rail','F','bank','shore','bottom','E','south'],
  ['lab','steps','foot'], ['top','bottom'], ['bay','C'],
  ['north','landing','south'], ['landing','D'],
];
const spans:Node[]=['B','ramp','H','F'];
const xy=(p:Vec3Like)=>p.x+' '+p.z;
const polyline=(line:Node[])=>'M'+line.map(k=>xy(nodes[k])).join('L');
export const mapRoads=roads.map(polyline).join('');
export const mapBridge=polyline(spans);

export const destinations={
  A:'A 样本实验室', C:'C 卷扬站', E:'E 沉没泵房',
  H:'H 井心复位', D:'D 回程货梯', W:'白晶洞出口',
};
export type MineTarget=keyof typeof destinations;
export type Tracking=MineTarget|'auto';
export const remaining=(s:Flags):MineTarget[]=>{
  const list:MineTarget[]=[];
  if(!s.sample04)list.push('A');
  if(!s.brake04)list.push('C');
  if(!s.drain04)list.push('E');
  return list;
};

export function choices(s:Flags,open:boolean):Tracking[]{
  const list:Tracking[]=['auto',...remaining(s)];
  if(minePowered(s))list.push('D');
  else if(canResetMine(s)&&open)list.push('H');
  list.push('W');
  return list;
}

const length=(p:Vec3Like,q:Vec3Like)=>Math.hypot(p.x-q.x,p.y-q.y,p.z-q.z);
const keys=Object.keys(nodes) as Node[];
type Edge={a:Node;b:Node;dx:number;dy:number;dz:number;len:number};
// Two static networks. Only completion of the physical extension changes connectivity.
function network(open:boolean){
  const edges:Edge[]=[];
  const distance=keys.map((_,i)=>keys.map((_,j)=>i===j?0:Infinity));
  const via=keys.map(()=>keys.slice());
  for(const line of open?[...roads,spans]:roads){
    for(let k=1;k<line.length;k++){
      const a=line[k-1],b=line[k],p=nodes[a],q=nodes[b];
      const i=keys.indexOf(a),j=keys.indexOf(b),len=length(p,q);
      edges.push({a,b,dx:q.x-p.x,dy:q.y-p.y,dz:q.z-p.z,len});
      distance[i][j]=distance[j][i]=len;
    }
  }
  for(let k=0;k<keys.length;k++)for(let i=0;i<keys.length;i++)for(let j=0;j<keys.length;j++){
    const cost=distance[i][k]+distance[k][j];
    if(cost<distance[i][j]){
      distance[i][j]=cost;
      via[i][j]=via[i][k];
    }
  }
  return {edges,distance,via};
}
const networks=[network(false),network(true)];

function locate(p:Vec3Like,edges:Edge[]){
  let closest=Infinity,edge=edges[0],fraction=0;
  for(const e of edges){
    const u=nodes[e.a],x=p.x-u.x,y=p.y-u.y,z=p.z-u.z;
    const t=Math.max(0,Math.min(1,(x*e.dx+y*e.dy+z*e.dz)/(e.len*e.len)));
    const square=(x-e.dx*t)**2+(y-e.dy*t)**2+(z-e.dz*t)**2;
    if(square<closest){closest=square;edge=e;fraction=t;}
  }
  return {edge,fraction};
}

export interface MineRoute {
  target:MineTarget;
  path:Vec3Like[];
  next:Vec3Like;
  distance:number;
  arrived:boolean;
}

export function mineRoute(s:Flags,open:boolean,p:Vec3Like,tracking:Tracking='auto'):MineRoute|undefined {
  const ready=canResetMine(s);
  const connected=ready&&open;
  const {edges,distance,via}=networks[connected?1:0];
  // Do not draw a path over a void while the decks are still moving, or if
  // the player reached the island early by gliding or building an ice path.
  if(!connected && p.x>98 && p.x<108 && p.z> -34.9 && p.z<1 && p.y< -13)return;
  const {edge:e,fraction:t}=locate(p,edges);
  const a=keys.indexOf(e.a),b=keys.indexOf(e.b);
  const options:MineTarget[]=tracking!=='auto' && choices(s,open).includes(tracking)?[tracking]
    :minePowered(s)?['D']:ready?(connected?['H']:[]):remaining(s);
  let cost=Infinity,from=0,to=0,target:MineTarget|undefined;
  for(const option of options){
    const j=keys.indexOf(option);
    const left=distance[a][j]+t*e.len,right=distance[b][j]+(1-t)*e.len;
    if(Math.min(left,right)<cost){
      // At a clamped projection, both directions can represent the same
      // path. Avoid a U-turn to the end of a dead-end spur (notably Y).
      target=option;to=j;
      from=Math.abs(left-right)<1e-7 ? (t>.5?a:b) : left<right?a:b;
      cost=Math.min(left,right);
    }
  }
  if(!target)return;
  const path:Vec3Like[]=[];
  let k=from;
  // Skip corners within a body length so the direction advances before a
  // player passes the exact junction. Never coalesce a turn spanning floors.
  while(k!==to){
    const node=nodes[keys[k]];
    if(length(p,node)>1.05)path.push(node);
    k=keys.indexOf(via[k][to]);
  }
  path.push(nodes[target]);
  const metres=path.reduce((sum,point,j)=>sum+length(point,j?path[j-1]:p),0);
  const arrived=target==='A'?p.x<97.8 && p.x>77 && p.z< -28 && Math.abs(p.y+12)<1.5
    :target==='C'||target==='E'?length(p,nodes[target])<8.2
    :target==='D'?Math.hypot(p.x-160.76,p.z+12)<=2.16 && Math.abs(p.y+20)<1.7
    :target==='H'?Math.hypot(p.x-104.8,p.z+9)<=3.47 && Math.abs(p.y+22)<1.7
    :metres<1.5;
  return {target,path,next:path[0],distance:metres,arrived};
}

// Screen bearing. Camera yaw 0 is north, decreasing yaw turns east.
export function turnDegrees(p:Vec3Like,yaw:number,next:Vec3Like) {
  const turn=Math.atan2(next.x-p.x,p.z-next.z)+yaw;
  return Math.round(Math.atan2(Math.sin(turn),Math.cos(turn))*180/Math.PI);
}

// Ephemeral. No save fields or interaction authority. The HUD, map and J menu
// read the same selection. Looking around in place never recomputes the route.
export class MineNavigator {
  tracking:Tracking='auto';
  private cached?:MineRoute;
  private x=NaN;
  private y=NaN;
  private z=NaN;
  private flags=-1;
  reset(){
    this.tracking='auto';
    this.cached=undefined;
    this.flags=-1;
  }
  cycle(s:Flags,open:boolean,direction:number) {
    const menu=choices(s,open);
    this.tracking=menu[(menu.indexOf(this.tracking)+direction+menu.length)%menu.length];
    this.flags=-1;
  }
  route(s:Flags,open:boolean,p:Vec3Like) {
    const flags=Number(!!s.sample04)+Number(!!s.brake04)*2+Number(!!s.drain04)*4+Number(!!s.power04)*8+Number(open)*16;
    if(this.flags===flags && (this.x-p.x)**2+(this.z-p.z)**2+(this.y-p.y)**2<.012)return this.cached;
    if(this.flags!==flags && !choices(s,open).includes(this.tracking))this.tracking='auto';
    this.x=p.x;this.y=p.y;this.z=p.z;this.flags=flags;
    return this.cached=mineRoute(s,open,p,this.tracking);
  }
}
