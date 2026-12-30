import {remember} from '../story/LastRun';
import { sampleKey,sampleStore } from '../core/Playtest';
import { RecoveryStore } from '../recovery/storage/store';
import './testDesk.css';

const samples=[
  ['lake','寒湖来电','在湖心按 F 通桥，选择下一站。',()=>import('./samples/Lake-v1.json?raw')],
  ['first','首趟护车','按 F 查看候车牌，选择转弯线或原直线。',()=>import('./samples/WarmWindow-v1.json?raw')],
  ['second','次班接应','按 F 选同行者，折返回到黄标。',()=>import('./samples/FirstTrip-v1.json?raw')],
  ['shift','轮班分流','按 F 排班，试试不领材料的过街方案。',()=>import('./samples/SecondTrip-v1.json?raw')],
  ['works','工程备料','按 F 排班，对比西侧踏板和东巷挡板。',()=>import('./samples/Workshop-v1.json?raw')],
  ['last','收工班','按 F 打开班表，选「收工站」约定晚餐。',()=>import('./samples/Clockout-v1.json?raw')],
  ['market','暖窗开市','在早餐摊按 F，试试送粮、分粥和留碗。',()=>import('./samples/Market-v1.json?raw')],
] as const;

// Only the selected stage loads its save. A normal web launch requests none.
export async function prepare(){
  const selected=samples.find(row=>row[0]===sampleKey);
  if(!sampleStore||!selected)return;
  const store=new RecoveryStore(sampleStore);
  const restored=store.importJson((await selected[3]()).default);
  if(!restored.ok||!restored.snapshot)throw Error('阶段存档校验失败，请刷新页面。');
  // This legacy fixture predates the radio. The first-trip shortcut starts
  // after the call so the sign opens directly, without granting a trip result.
  if(sampleKey==='first'&&remember(restored.snapshot,false,{kind:'listen'}))store.save(restored.snapshot);
  // The browser may disallow replacing a file URL. The explicit return
  // action in the sample picker is available in both cases.
  try {history.replaceState(null,'',location.href.split('#')[0]);}catch{ /* file URL */ }
  return selected;
}
export function mount(selected:Awaited<ReturnType<typeof prepare>>){
  const pick=document.createElement('button');
  pick.id='wa-sample-open';
  pick.textContent=selected?'更换阶段':'阶段试玩';
  pick.setAttribute('aria-haspopup','dialog');
  const dlg=document.createElement('dialog');
  dlg.id='wa-samples';dlg.setAttribute('aria-labelledby','wa-samples-title');
  dlg.innerHTML='<header>R47　 /　 PLAYTEST　 <button aria-label="关闭">×</button></header><h2 id="wa-samples-title">从哪一段出发？</h2><p>选择后将重新载入。阶段进度仅在本页有效，和正式存档分开。进入后点击「进入试玩」。</p><section></section>';
  const jump=(id:string)=>{
    location.hash=id?'try-'+id:'';
    location.reload();
  };
  for(const [index,[id,name,description]] of samples.entries()){
    const b=document.createElement('button');
    b.innerHTML=`<small>0${index+1}</small><b>${name}</b><span>${description}</span>`;
    b.onclick=()=>jump(id);
    dlg.querySelector('section')!.append(b);
  }
  if(selected){
    const b=document.createElement('button');b.textContent='返回正式存档';b.onclick=()=>jump('');
    dlg.append(b);
    const primary=document.getElementById('wa-continue-btn')!;
    primary.childNodes[1].textContent='进入试玩';
    primary.querySelector('span')!.textContent='TRIAL';
    document.querySelector('.wa-continue small')!.textContent='临时试玩 · '+selected[1]+' · 进度不写入正式档';
    document.querySelector('.wa-continue strong')!.textContent=selected[2];
    const back=document.createElement('button');
    back.id='wa-sample-back';back.textContent='试玩 · 返回标题';
    back.title='离开会清除本次阶段进度';back.onclick=()=>jump('');
    document.body.append(back);
  }
  document.getElementById('wa-study-open')!.before(pick);
  document.body.append(dlg);
  pick.onclick=()=>dlg.showModal();
  dlg.querySelector('button')!.onclick=()=>dlg.close();
  dlg.onkeydown=e=>e.stopPropagation();
}
