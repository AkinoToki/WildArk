import {archive} from '../core/Playtest';
import type { SandboxBody } from '../physics/PhysicsWorld';

export type Point = {x:number; y:number; z:number};
export const eastStart = {x:60,y:0,z:32};
// y is the surface beneath each recorder, independent of the walkable floor.
// The receivers are optional narrative objects. They never solve a relay.
export const letters = [
  {name:'树庭事务所', x:78.45, y:1, z:7.5, hint:'从南面玻璃门进去，找一楼前台的黄匣',
    title:'值班簿', text:'今天只剩我来上班。浇完水，我还是把窗边那张椅子摆正了。'},
  {name:'倒悬街谷', x:121,y:0,z:25.7, hint:'穿过高架下的光带，找路南侧的黄匣',
    title:'养路员的便签', text:'桥断了以后，白鸟在旧车站做了窝。往东走，顺着草坡上去。'},
  {name:'逐云台地',x:170,y:13,z:-26, hint:'往北沿草坡上行，去白色断环下的高台',
    title:'观测手记', text:'雾终于散了。西边的船还在，船长说他把春天留在了甲板上。'},
  {name:'光隙船坞',x:95,y:3.8,z:-26,hint:'从东侧舷梯上船，找上层甲板的黄匣',
    title:'末班船的货单',text:'最后一件货，一包金盏菊种子。收件地址是树庭的楼顶，收件人是明年。'},
] as const;
export const garden = {name:'树庭屋顶',x:83,y:13.5,z:12,hint:'用 4 生息挥杖或点涂，唤醒焦黑的花床'};
export const epilogue = '今天，花开了。那张靠窗的椅子上，落了一片金色的花瓣。';
export const eastStops = [...letters,garden];
export function nearReceiver(p:Point,i:number) {
  const box=letters[i];
  return Math.abs(p.y-(i===0?0:box.y))<.85 && Math.hypot(p.x-box.x,p.z-box.z)<2.65;
}
const historyKey='wildark.east.pages.v1';
export function readPages() {
  try {
    const ids:unknown=JSON.parse(archive().getItem(historyKey)??'[]');
    if (Array.isArray(ids)) return new Set<number>(ids.filter(id=>Number.isInteger(id) && id>=0 && id<letters.length));
  } catch { /* Private browsing keeps a session copy. */ }
  return new Set<number>();
}

export class Letters {
  readonly archive=readPages();
  readonly found = new Set<number>();
  bloomed=false;
  get complete() {return this.bloomed && this.found.size===letters.length;}
  get next() {const i=letters.findIndex((_,k)=>!this.found.has(k));return i<0 ? letters.length : i;}
  reset() {this.found.clear();this.bloomed=false;}
  // Keep a discovery even if the player later burns the flowers again. Only
  // real regrowth through ChemistryEngine can record this part of the journey.
  observe(soil:Pick<SandboxBody,'state'>) {
    if (this.bloomed || soil.state.destroyed || soil.state.isScorched || !soil.state.traits.has('Regrowable')) return false;
    this.bloomed=true;
    return true;
  }
  read(p:Point, standing:boolean) {
    if (!standing) return;
    const i=letters.findIndex((_,j)=>nearReceiver(p,j));
    if(i<0) return;
    this.found.add(i);
    if(!this.archive.has(i)) {
      this.archive.add(i);
      try { archive().setItem(historyKey,JSON.stringify([...this.archive])); } catch { /* Session only. */ }
    }
    return letters[i];
  }
}
const door={x:76,y:0,z:18};
const inHouse=(p:Point)=>p.x>=62 && p.x<=90 && p.z>=-5 && p.z<=15;
export function eastGuide(book:Letters,feet:Point) {
  const goal=book.next, site=eastStops[goal];
  const guide=(x:number,y:number,z:number,tip:string)=>({
    name:site.name,code:goal===4?'RF':'E-0'+(goal+1),point:{x,y,z},tip,
  });
  if(goal<letters.length && nearReceiver(feet,goal))
    return guide(site.x,site.y,site.z,'按 F 阅读 · '+letters[goal].title);

  const {x,y,z}=feet;
  const inside=inHouse(feet);
  if(goal===0 || goal===4) {
    // Wrap around the west end of the dry dock instead of steering through
    // the raised breakwater on the return leg.
    if(z<-10 && x>62 && x<=122 && y<10) {
      if(x>=87 && x<106 && y>1.35) return guide(107,0,-30,'沿舷梯下船，从北侧绕过船身');
      if(x>80 && z>-37) return guide(107,0,-39,'从船北侧的草滩绕行');
      if(x>70) return guide(69,0,-39,'沿芦苇滩向西走，绕过船尾');
      return guide(60,0,-24,'从船坞西口出去，沿楼外侧往南走');
    }
    if(x<34 && z>13) return guide(36,0,29,'沿 07 号站南面的坡道绕行');
    if(x<50 && z>15) return guide(52,0,23,'沿旧路向东，去屋顶有大树的楼房');
    if(!inside && y<13.3) {
      if(x>90 && z<18) return guide(93,0,20,'绕到事务所南面，从中间的玻璃门进入');
      if(x<62 && z<19) return guide(59,0,22,'沿楼外侧往南走，正门在南面');
      if(Math.abs(x-76)>1.3 || z>19.5)
        return guide(door.x,0,door.z,goal===0?letters[0].hint:'进门向左，沿西侧楼梯登上花园');
      return guide(76,0,11.9,'从两盏青灯之间的正门进入');
    }
    if(goal===4) {
      if(y<4.36) {
        if(x>67.4 && z>13) return guide(76,0,11.9,'穿过门厅，向左找楼梯');
        if(x>67.4) return guide(66,0,12,'从西侧楼梯上楼，跟着金色扶手走');
        return guide(66,4.5,-2.6,'沿楼梯向北上行，在尽头折返');
      }
      if(y<8.86) {
        if(x<69.95) return guide(71,4.5,-2.6,'过休息平台，到相邻梯道折返');
        return guide(71,9,12,'沿斜梯向南上行');
      }
      if(y<13.38) {
        if(x>67) return guide(66,9,12,'转回西侧梯道');
        return guide(66,13.5,-2.6,'向北登上屋顶');
      }
      if(x<75 && z<1) return guide(76,13.5,-2.6,'沿屋顶北侧走过楼梯口');
      if(x<79 && z<11) return guide(76,13.5,12,'从大树左边走向南护栏');
      return guide(80.34,13.5,12,'面向焦黑花床，用 4 生息挥杖或点涂');
    }
  }
  if(goal>0 && goal<4 && inside && y<4) return guide(76,0,18,'从正门离开，向东进入高架下方');
  if(goal===1 && x<94) return guide(97,0,23,'向东走到倒塌的高架下');
  if(goal===2 && y<11 && x<168.8 && z>0) return guide(170,0,23,'向东走到白崖脚下，再转向北上坡');
  if(goal===3) {
    if(x>134) return guide(133,0,-24,'从观景台向西，沿草坡下到船坞');
    if(y<1 && x>107.8) return guide(107,0,-30,'在船的东端找到倾斜的舷梯');
    if(x>100) return guide(99.15,3.2,-26,'沿舷梯向西南登上甲板');
  }
  return guide(site.x,site.y,site.z,site.hint);
}
