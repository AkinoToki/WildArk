import type { RecoverySnapshot,Vec3Like } from '../sim/types';
import { type MineCircuit,basinCapacity,brakeSeconds,canResetMine,mineCount,minePowered } from '../sim/mineCircuit';

import { mineRoute } from './MineRoute';

export const areaNames={
  Y:'初见台', A:'样本实验室', B:'天车栈道', C:'卷扬站', D:'回程货梯',
  E:'沉没泵房', F:'暗河滩', G:'旧运矿线', H:'中央检修台', X:'检修梯廊', W:'井口联络廊',
};
export function mineArea(p:Vec3Like):keyof typeof areaNames{
  const {x,z,y}=p;
  if(x<77)return 'W';
  if(x>=132) {
    if(z< -31)return 'C';
    if(z>7)return 'E';
    return x>148?'D':'X';
  }
  if(x>=98.2){
    if(z< -33)return 'B';
    if(z>7)return 'F';
    if(z< -18)return 'B';
    if(z>1)return 'F';
    return 'H';
  }
  if(z< -28)return 'A';
  if(z>5.9)return 'G';
  if(x>89 && (y< -13 || z< -15.55 || z> -9.95))return 'X';
  return 'Y';
}
export const stationNames=['A 称重','C 制动','E 排水'] as const;
export const excerpts=[
  '02:13　留存柜 04 收到一粒发芽的种子。封签完好，样本来自暗河。',
  '02:16　卷扬工逆转空车，把样本送上去了。两只制动器同时过热。',
  '02:19　涌水灌入辅井，值班员切断总闸，最后一班货梯带全员撤离。',
];
export const ending='交班附记　种子已在井口试种。采掘机继续封存，只恢复救援通道。';

export function bridgeStatus(c:MineCircuit) {
  return '检修桥展开中　'+Math.floor(c.bridge*100)+'%　请等止步栏降下';
}

export function mineHint(s:RecoverySnapshot,c:MineCircuit,p:Vec3Like,route=mineRoute(s,c.open,p)){
  const a=mineArea(p),goal=route?.target;
  if(canResetMine(s) && !c.open)return bridgeStatus(c);
  if(a==='H' && !canResetMine(s))return '联锁尚未满足，从南侧返回暗河滩';
  if(goal==='W'){
    if(a!=='W')return '经初见台西侧联络廊，步行回白晶洞';
    return p.z< -32?'沿琥珀灯向西进入白晶洞':'沿琥珀灯向北上坡，尽头左转';
  }
  if(a==='W')return p.z< -32?'向东到转角，沿琥珀灯下坡':'下坡后向东进入主井';
  if(a==='Y' && p.x>86)return '背向采掘机，先回到观景台岔路';
  if(a==='H' && goal==='H')return '靠近联锁台，按 F 复位';
  if(a==='H')return route && route.next.z>p.z?'往南经 F 暗河滩离开井心':'往北上坡到 B 天车栈道';
  if(a==='D' && goal==='D')return p.x<158?'沿黄黑门框向东进入货梯':'在轿厢内按 F 返回 07 检修院';
  if(a==='E' && goal==='E'){
    if(c.outlet.isJammed)return 'E2 被藤蔓卡住，用熔燃清理';
    if(!c.thawed)return '南侧的 E2 排水口结冰了';
    if(!c.inletFlow)return '排水中，保持进水阀关闭';
    return c.water<basinCapacity?'正在回灌，重新截断 E1 进水':'进水量大于排水量，先关 E1';
  }
  if(a==='C' && goal==='C'){
    if(c.hold>0)return '两只卷筒已停，保持到制动锁定';
    if(!c.rpm[0] || !c.rpm[1])return !c.rpm[0]?'东卷筒仍在转，瞄准右侧':'西卷筒仍在转，瞄准左侧';
    return '面朝北，让两只卷筒同时停稳';
  }
  if(a==='A' && goal==='A')return '将配重推入黄框，稳定承重 1 秒';
  if(goal==='H'){
    if(a==='B')return p.z> -36?'沿斜桥下坡到井心':'找到 H 标牌，向南下桥';
    if(a==='F')return p.z<9?'沿桥向北直达井心':'找到 H 标牌，向北过桥';
    if(a==='A'||a==='C')return '从 B 天车栈道的 H 标牌处下桥';
    if(a==='E'||a==='G')return '经 F 暗河滩西端的 H 标牌上桥';
  }
  if(goal==='D'){
    if(a==='C')return '走东侧坡道下到货梯，西坡直达泵房';
    if(a==='E')return '走东侧坡道上到货梯，西坡直达卷扬站';
  }
  if(a==='X')return route && route.next.z<p.z?p.x>130?'向北上坡至 C':'向北上坡至 A':p.x>130?'向南下坡至 E':'向南下坡至 G';
  if(a==='D')return route && route.next.z<p.z?'沿北坡去 C 卷扬站':'沿南坡去 E 泵房';
  if(a==='Y')return route && route.path.some(v=>v.z< -28 && v.x<90)?'向北进实验室，南侧通往旧矿轨':'沿旧轨向南下坡，北侧通往实验室';
  if(a==='C' && goal==='E')return '走西侧长坡直接下到泵房';
  if(a==='E' && goal==='C')return '走西侧长坡直接上到卷扬站';
  if(route){
    const dx=route.next.x-p.x,dz=route.next.z-p.z;
    const dir=Math.abs(dx)>Math.abs(dz)?dx>0?'东':'西':dz>0?'南':'北';
    return '沿通道向'+dir+'行进，按 5 查看路线';
  }
  return '按 5 查看井图';
}

type Meter={label:string;value:string;ratio:number;warning:boolean};
export function mineMeter(s:RecoverySnapshot,c:MineCircuit,scale:{load:number;held:number},a:keyof typeof areaNames):Meter|undefined {
  if(a==='A' && !s.sample04){
    const loaded=scale.load>=5;
    return {label:'稳定载荷　'+Number(scale.load.toFixed(1))+' / 5',value:loaded?'保持 '+tenths(scale.held)+' / 1 秒':'待加载',
      ratio:loaded?scale.held:scale.load/5,warning:!loaded};
  }
  if(a==='C' && !s.brake04){
    const speed=(v:number)=>v===0?'停稳':Math.max(1,Math.round(v))+' 转/分';
    return {label:'西 '+speed(c.rpm[0])+'　东 '+speed(c.rpm[1]),value:tenths(c.hold)+' / 1.5 秒',
      ratio:c.hold/brakeSeconds,warning:c.hold===0};
  }
  if(a==='E' && !s.drain04){
    const net=c.outletFlow-c.inletFlow;
    const status=net>0?'排水':c.water<basinCapacity && net<0?'回灌':c.outlet.isJammed?'卡停':!c.thawed?'冰封':'满水';
    return {label:'E1 进 '+c.inletFlow+'　E2 排 '+c.outletFlow+' m³/s',value:status+' '+c.percent+'%',
      ratio:c.water/basinCapacity,warning:net<=0};
  }
}
function tenths(v:number){return (Math.floor(v*10+1e-6)/10).toFixed(1);}

type Stop=[string,number,number,number,number,string,string];
export function mineStop(s:RecoverySnapshot,c:MineCircuit,p:Vec3Like) {
  const count=mineCount(s),on=minePowered(s),ready=canResetMine(s);
  const cross=on?'沿通道至 D 站，乘货梯回井口':ready?c.open?'检修桥已通，去 H 台复位':bridgeStatus(c):'已确认 '+count+' / 2　任选两站完成';
  const stops:Stop[]=[
    ['restore',104.8,-22,-9,3.48,on?'井心联锁 · 已复位':ready?c.open?'手动复位井心联锁':'检修桥正在展开':'井心联锁 · 未授权',
      on?count===3?'查阅完整事故记录　·　按 5 展开':cross:ready&&c.open?'接通 D 站回程货梯':cross],
    ['lift',160.76,-20,-12,2.16,on?'乘货梯返回 07 检修院':'回程货梯 · 未通电',on?'进度已保留，可继续返井探索':'先到 H 中央检修台手动复位'],
    ['brake',146,-12,-37.2,8.5,s.brake04?'查阅制动记录':'查看双筒制动说明',
      s.brake04?cross:'西 '+Math.ceil(c.rpm[0])+'　东 '+Math.ceil(c.rpm[1])+' 转/分　·　同时停稳 1.5 秒'],
    ['pump',146,-27,11,8.44,s.drain04?'查阅排水记录':'查看泵房说明',
      s.drain04?cross:'E1 进水 '+c.inletFlow+'　E2 排水 '+c.outletFlow+' m³/s'],
    ['north',103,-12,-38.3,3.9,'B　天车栈道',cross],
    ['south',103,-22,11.4,3.8,'F　井心桥南口',cross],
    ['shore',123.5,-27,14.38,4.65,'F　暗河滩 · 漂来的封签','看清封签上的字'],
    ['junction',155,-20,-12,3.07,'D　换层站',on?'向东进入黄黑门框':cross],
  ];
  for(const [id,x,y,z,range,label,detail] of stops){
    const distance=Math.hypot(p.x-x,p.z-z);
    if(distance<=range && Math.abs(p.y-y)<1.71)
      return {kind:'deep_mine' as const,id,label,prompt:'F · '+label,detail,distance,position:{x,y,z}};
  }
}

export function nextMineGoal(s:RecoverySnapshot,p:Vec3Like,c:MineCircuit,route=mineRoute(s,c.open,p)){
  const a=mineArea(p);
  return {point:route?.next??p,tip:mineHint(s,c,p,route),done:false,stageLabel:'深井 · '+areaNames[a]};
}
