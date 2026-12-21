import type { RecoverySnapshot,Vec3Like } from '../sim/types';
import { type MineCircuit,canResetMine,mineCount,minePowered } from '../sim/mineCircuit';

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
  if(x>89 && y< -13)return 'X';
  return 'Y';
}
export const stationNames=['A 称重','C 制动','E 排水'] as const;
export const excerpts=[
  '02:13　留存柜 04 收到一粒发芽的种子。封签完好，样本来自暗河。',
  '02:16　卷扬工逆转空车，把样本送上去了。两只制动器同时过热。',
  '02:19　涌水灌入辅井，值班员切断总闸，最后一班货梯带全员撤离。',
];
export const ending='交班附记　种子已在井口试种。采掘机继续封存，只恢复救援通道。';

export function mineHint(s:RecoverySnapshot,c:MineCircuit,p:Vec3Like){
  const a=mineArea(p),ready=canResetMine(s),on=minePowered(s);
  if(a==='W')return '沿琥珀灯下坡，向左进入主井';
  if(a==='C' && !s.brake04){
    if(c.hold>0)return '双筒已停　保持 '+Math.min(c.hold,1.5).toFixed(1)+' / 1.5 秒';
    if(!c.rpm[0] || !c.rpm[1])return '趁停转，瞄准另一只卷筒点射';
    return '朝北看双卷筒　用 4 生息或 2 凝霜分别卡停';
  }
  if(a==='E' && !s.drain04){
    if(c.outletFlow && !c.inletFlow)return '正在排水　水量 '+c.percent+'%　保持进水阀关闭';
    if(!c.thawed || c.outlet.isJammed)return '用 1 熔燃化开 E2 出口的冰封';
    return '用 2 凝霜或 4 生息关停 E1 进水阀';
  }
  if(a==='A' && !s.sample04)return '推入配重，或在秤上并排放两块蓄力冰';
  if(a==='D'){
    if(on)return '走进货梯，按 F 返回 07 检修院';
    return ready?'沿北坡到 C 或南坡到 E，再走 B 或 F 去 H':'北坡通往 C 卷扬站，南坡下至 E 泵房';
  }
  if(a==='B' && p.z< -35 && p.x<101)return on?'沿栈道进 C，东侧坡道通往 D':'向东到 C 卷扬站，栈道中段可见 H 桥头';
  if(a==='X')return p.x>130?'北上到 C，南下到 E':'北上到 A，南下到 G';
  if(a==='H' && !ready)return '联锁尚未满足，跳回南侧桥头继续检修';
  if(a==='H')return on?'经 B、C 或 F、E 到 D 乘梯':'进入检修台，按 F 核对联锁并复位';
  if(on)return a==='B'||a==='A'||a==='C'?'沿天车栈道到 C，走东侧下坡至 D':'沿旧矿轨经 F 去 E，走东侧上坡至 D';
  if(ready)return a==='B'||a==='F'?'沿亮起的桥头标志去 H 复位':a==='A'||a==='C'?'到 B 栈道中段，从 H 牌下过桥':'到 F 西端桥头，过桥去 H 复位';
  if(a==='B')return '沿栈道向东至 C　向西回 A';
  if(a==='G')return '越过矿车向东下坡，经 F 进 E 泵房';
  if(a==='F')return '沿蓝管向东进 E　向西上坡回 G';
  if(a==='A')return '从实验室东门去 B，沿栈道到 C';
  if(a==='C')return '西行回 A，或沿近侧长坡下到 E';
  if(a==='E')return '西行回 G，或沿西侧长坡上到 C';
  return '北行到 A 实验室，南行沿旧轨去 F';
}

type Stop=[string,number,number,number,number,string,string];
export function mineStop(s:RecoverySnapshot,c:MineCircuit,p:Vec3Like) {
  const count=mineCount(s),on=minePowered(s),ready=canResetMine(s);
  const cross=on?'沿通道至 D 站，乘货梯回井口':ready?'中央通道已接通，去 H 台复位':'已确认 '+count+' / 2　任选两站完成';
  const stops:Stop[]=[
    ['restore',104.8,-22,-9,3.48,on?'井心联锁 · 已复位':ready?'手动复位井心联锁':'井心联锁 · 未授权',
      on?count===3?'查阅完整事故记录　·　按 5 展开':cross:ready?'接通 D 站回程货梯':cross],
    ['lift',160.76,-20,-12,2.16,on?'乘货梯返回 07 检修院':'回程货梯 · 未通电',on?'进度已保留，可继续返井探索':'先到 H 中央检修台手动复位'],
    ['brake',146,-12,-37.2,8.5,s.brake04?'查阅制动记录':'查看双筒制动说明',
      s.brake04?cross:'西 '+Math.round(c.rpm[0])+'　东 '+Math.round(c.rpm[1])+' 转/分　·　同时停稳 1.5 秒'],
    ['pump',146,-27,11,8.44,s.drain04?'查阅排水记录':'查看泵房说明　·　余水 '+c.percent+'%',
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

export function nextMineGoal(s:RecoverySnapshot,p:Vec3Like,c:MineCircuit){
  const a=mineArea(p);
  const point=minePowered(s)?{x:160.76,y:-20,z:-12}
    :canResetMine(s)?{x:104.8,y:-22,z:-9}
    :(!s.drain04 && (a==='E'||a==='G'||a==='F'||s.brake04))?{x:146,y:-27,z:11}
    :!s.brake04 && (a==='C'||a==='B'||s.sample04)?{x:146,y:-12,z:-37}
    :{x:88,y:-12,z:-35};
  return {point,tip:mineHint(s,c,p),done:false,stageLabel:'深井 · '+areaNames[a]};
}
