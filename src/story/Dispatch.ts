import { costs,type Duty,type Handover,type Partner } from '../escort/Handover';
import type { Lane,EscortStatus } from '../escort/route';
import './dispatch.css';

export const people={guide:'管理员',astra:'Astra',solo:'独自折返',amiya:'阿米娅'};
const roleNames={shield:'执盾岗',watch:'瞭望岗'};
const laneNames={bridge:'桥洞 A',alley:'东巷 B'};

export function deployment(h:Handover,s:Readonly<EscortStatus>,redraw:()=>void,change:()=>void,
    command:(kind:'counter'|'rescue')=>void){
  const panel=document.createElement('div');
  panel.className='wa-dispatch';
  const helper=h.support?' · '+Math.ceil(h.support)+' 秒':' · 就绪';
  panel.innerHTML=`
    <div class="wa-duty-head"><strong>部署点　${h.dp} / 9</strong><span>每 6 秒 +1</span></div>
    <div class="wa-duty-track"><b>桥洞 A</b><div><i style="left:${Math.round(s.progress*100)}%"></i></div><b>东巷 B</b></div>
    <div class="wa-duty-rows"></div>
    <p>撤岗返还 1 点，12 秒后可换路。两个岗位可以守同一路。</p>
    <div class="wa-duty-head"><strong>协同　${h.charge} / 3</strong><span>${h.reserve?'守护中':h.recovering?'冷却 '+Math.ceil(h.recovering)+' 秒':'击倒、侦察或接应积累'}</span></div>
    <div class="wa-duty-link"></div>
    <div class="wa-duty-head"><strong>前队　${h.backup==='solo'?'自行照看':people[h.backup]+helper}</strong></div>`;
  function button(parent:Element,label:string,action:()=>void,disabled=false){
    const b=document.createElement('button');b.textContent=label;b.onclick=action;b.disabled=disabled;parent.append(b);
    return b;
  }
  for(const role of ['shield','watch'] as Duty[]){
    const d=h.duties[role],name=roleNames[role];
    const row=document.createElement('div');
    row.className='wa-duty';
    const info=role==='shield'?'拦截近敌 5 秒':'远程点射';
    row.innerHTML='<div>'+name+'<small>'+info+' · '+costs[role]+' 点</small></div>';
    for(const lane of ['bridge','alley'] as Lane[]){
      const selected=d.lane===lane;
      const btn=button(row,selected?'撤岗'+(d.cooldown?' · '+Math.ceil(d.cooldown)+'s':''):
        d.rejoin?Math.ceil(d.rejoin)+'s':laneNames[lane],()=>{
          h.order(role,selected?null:lane);
          redraw();
        },!selected&&(!!d.lane||!!d.rejoin||costs[role]>h.dp));
      btn.setAttribute('aria-label',name+' '+laneNames[lane]+(selected?' 撤岗':' 部署'));
      btn.setAttribute('aria-pressed',String(selected));
    }
    panel.querySelector('.wa-duty-rows')!.append(row);
  }
  const link=panel.querySelector('.wa-duty-link')!;
  const locked=h.charge<3||h.reserve||!!h.recovering;
  button(link,'合击 · 16 米内优先破盾',()=>command('counter'),locked);
  button(link,'护灯 · 拦下下一击',()=>command('rescue'),locked);
  button(panel.lastElementChild!,'换班',change);
  return panel;
}
export function partnerName(id:Partner){
  return id==='guide'?'管理员 · 牵制':id==='astra'?'Astra · 星矢':'独自折返';
}
