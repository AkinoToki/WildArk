import type { Reading } from '../story/Reading';
import type { Tracking } from './FieldRoute';

export function junction(reader:Reading, listen:()=>void, choose:(id:Tracking)=>void,
  highland:Tracking, camp:Tracking){
  const panel=document.createElement('div');
  panel.className='wa-junction';
  const add=(band:string,title:string,tip:string,path:string,action:()=>void)=>{
    const b=document.createElement('button');
    b.innerHTML=`<svg viewBox="0 0 32 32" width="32" height="32" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${path}"/></svg>
      <small>${band}</small><strong>${title}</strong><span>${tip}</span>`;
    b.onclick=action;
    panel.append(b);
  };
  add('01　旧城主线','接听禾穗','给面包房送去四份谷物，让暖窗重新亮起。','M4 14a12 12 0 0 1 24 0M9 14a7 7 0 0 1 14 0M16 13v14m-5 0h10M14 14a2 2 0 1 0 4 0a2 2 0 1 0 -4 0',listen);
  add('02　高原探索','继续探索',highland==='golf'?'去裂谷击碎岩墙，点亮下一座信标。':highland==='tower'?'去观测塔制动风车，唤醒下一站。':'御杖飞行，看看浮空残骸和更远的地方。','M2 26 14 5l6 11 4-6 7 16H2m7-12 5 2 4-3m-4 13 6-10',()=>choose(highland));
  add('03　营地生活','前往检修院',camp==='recovery'?'下矿修复首泵，让林田通水。也可按 I 建家。':'回到 07 照料林田，或按 I 为自己搭个家。','M3 15 16 4l13 11M6 14v13h20V14M13 27v-9h6v9',()=>choose(camp));
  const later=()=>choose('free');
  reader.page('Z-02　/　寒湖复航　　 ● ● ●　公共频段','栈桥的另一端',[
    '禾穗｜喂，听得见吗？桥头那盏灯下面……还有人在等车吗？',
    '栈桥已经升起。随时按回车收听广播，按 J 改道。'
  ],[['稍后再说　Esc',later]],'story',panel,later);
}
