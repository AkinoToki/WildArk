import type { PhaseId } from '../arts/types';
import type { Destination } from './TitleDesk';

type Walk = {
  x:number; z:number; phase:PhaseId; nearLake:boolean; relays:number;
  reached:boolean; casting:boolean; aiming:boolean; free:boolean;
};

/** Small contextual nudges. They never mutate physics, latch a goal or take input focus. */
export class FirstWalk {
  private lesson?: { x:number; z:number; atRing:number; seen:Set<string>; tried:boolean };
  start(destination:Destination, returning:boolean, x:number, z:number) {
    this.lesson = !returning && (destination==='field' || destination==='lake')
      ? { x,z,atRing:0,seen:new Set(),tried:false } : undefined;
  }
  step(dt:number, w:Walk) {
    const session=this.lesson;
    if (!session) return;
    if (w.free || w.reached || w.relays) {
      this.lesson=undefined;
      if(!w.free) return '水面有了回应。J 查看外勤路线，O 找可以复苏的站点。';
      return;
    }
    const moved=Math.hypot(w.x-session.x,w.z-session.z)>2;
    session.atRing=w.nearLake ? session.atRing+dt : 0;
    session.tried ||= w.casting && w.nearLake;
    const msg=!w.nearLake
      ? !moved ? 'WASD 移动，沿黄色罗盘去湖边。H 查看操作。'
        : w.phase==='cryo' ? '沿罗盘到湖边，对准浮环中的水面造冰。'
        : w.phase==='kinetic' ? '去湖岸找木箱，试着把它推入浮环。'
        : '前方的浮环能承重。试试用 2 切换凝霜。'
      : w.phase==='kinetic' ? '站在木箱后，朝浮环轻挥一杖。'
      : session.atRing>18 ? '也可以切换 3，用动能把岸边木箱推入环内。'
      : session.atRing>9 && session.tried && w.phase==='cryo' ? '对准浮环中央的水面，让冰在环内停稳。'
      : w.phase!=='cryo' ? '按 2 切换凝霜，试试改变水面。'
      : w.aiming ? '瞄准环内的水面，点按左键。' : '按住右键瞄准浮环，点左键造冰。';
    // Do not repeat the same toast each time the player aims or steps back.
    if (session.seen.has(msg)) return;
    session.seen.add(msg);
    return msg;
  }
}
