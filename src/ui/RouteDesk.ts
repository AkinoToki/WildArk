import { stations, type WhaleTrail } from '../east/WhaleTrail';
import { letters, epilogue, type Letters } from '../east/Letters';
import { chooseRoute, routeReading, stops, waypoint, type Tracking, type Stop, type RouteState } from './FieldRoute';
import type { Vector3 } from 'three';
import './routes.css';

const ids = Object.keys(stops) as Stop[];

/** Rebuild only on opening the paused journal, using this deployment's live relays. */
export function mountRoutes(panel:HTMLElement, select:(id:Tracking)=>void) {
  const nav = document.createElement('nav');
  nav.className = 'wa-route-list';
  nav.setAttribute('aria-label','切换外勤路线');
  nav.innerHTML = `<div><small>PRTS &nbsp;/&nbsp; ROUTE</small><h3>外勤路线</h3><span></span></div>
    <div class="wa-east-route"></div>
    <div class="wa-routes"></div><footer>
    <button type="button" data-stop="auto">自动指引</button>
    <button type="button" data-stop="free">自由探索</button></footer>`;
  const tab = document.createElement('button');
  tab.type = 'button';
  tab.className = 'wa-route-tab';
  const toggle = (routes:boolean) => {
    panel.classList.toggle('routes',routes);
    tab.textContent = routes ? '查看实验' : '外勤路线';
    tab.setAttribute('aria-expanded', String(routes));
  };
  tab.onclick=()=>toggle(!panel.classList.contains('routes'));
  panel.querySelector('header')!.append(tab);
  panel.querySelector('section')!.after(nav);
  nav.addEventListener('click', e=>{
    const button=(e.target as Element).closest<HTMLButtonElement>('button[data-stop]');
    if (button && !button.disabled) select(button.dataset.stop as Tracking);
  });
  return (state:RouteState,feet:Vector3,mode:Tracking,routes=false) => {
    toggle(routes);
    const current = mode==='free' ? undefined : state.activeStop ?? chooseRoute(mode,null,state,feet)?.stop;
    const t = state.trials;
    nav.scrollTop=0;
    nav.querySelector('.wa-east-route')!.innerHTML=state.east ? lineMap(state.east,feet,state.trail,mode==='passage') : '';
    nav.querySelector('span')!.textContent = '区域信标　'+[t.lake,t.rift,t.tower,state.ember?.done].filter(Boolean).length+' / '+(state.ember?4:3);
    const priority=(id:Stop)=>id===current?0:id==='window'?1:2;
    nav.querySelector('.wa-routes')!.innerHTML = ids.filter(id=>
      (id!=='ember'||state.ember) && (id!=='relay'||state.relay) && (id!=='window'||state.window) && (id!=='garden'||state.recovery?.done)
    ).sort((a,b)=>priority(a)-priority(b)).map(id=>{
      const stop = waypoint(id,state,feet);
      const dist = routeReading(feet,stop.point,0).distance;
      const {hits,peakSpeed}=state.bowling;
      const detail=id==='window' && stop.done ? '旧城暖窗已点亮 · O 查看回信' :
        id==='east' && state.east ? '本次 '+state.east.found.size+'/4　'+(stop.done?'屋顶已开花':stop.name) :
        id==='passage' && state.trail ? (stop.done?'东线落地按 P 观鲸':
          '航标 '+state.trail.count+'/3　'+(state.trail.unlocked?'P 观鲸':stop.name)) :
        id==='recovery' && state.recovery ? (stop.done?'已通水 10.0 L · 南侧林田已复苏':
          state.recovery.stageLabel+' · '+(state.recovery.waterMl/1000).toFixed(1)+'/10.0 L') :
        id==='slope' && hits>0 ? '最佳 '+hits+'/3 · '+peakSpeed.toFixed(1)+' m/s' : stop.tip;
      const locked = id==='sky' && !state.flight;
      return `<button type="button" data-stop="${id}" ${id===current?'aria-current="step"':''} ${stop.done||locked ? 'disabled' : ''}>
        <small>${id==='east'?'EAST':id==='passage'?'WAVE':stop.code}</small><b>${id==='east'?'给明年的信':id==='passage'?'候鲸航线':stop.name}</b><span>${stop.done?'✓ 已完成':locked?'待解锁':stop.local?'就地选址':dist+' m'}</span>
        <em>${id===current?'追踪中 · ':''}${detail}</em></button>`;
    }).join('');
    nav.querySelectorAll('button').forEach(el=>el.setAttribute('aria-pressed',String(el.dataset.stop===mode)));
  };
}

// A paused, north-up strip map in world coordinates. The player dot never
// changes trial state. All copy comes from authored local entries.
function lineMap(book:Letters,feet:Vector3,trail:WhaleTrail|undefined,passage:boolean) {
  const sites=(passage ? stations : letters).map(({x,z,name},i)=>{
    const pos=(passage?[[103,39],[145,-36],[66,-36]]:[[60,4],[104,39],[145,-36],[72,-36]])[i];
    const active=passage ? trail?.lit[i] : book.found.has(i);
    return `<circle cx="${x}" cy="${z}" r="3.5" fill="${active?'#6ce0b4':'#ffe344'}"/>
      <text x="${pos[0]}" y="${pos[1]}">${name}</text>`;
  });
  return `<svg viewBox="-54 -52 254 104" class="wa-east-map" role="img" aria-label="东线旧城路线图，白点为当前位置，北方朝上">
    <path fill="#263e46" d="M-49-40L-39-48H192V38L181 47H-49Z"/>
    <path fill="#37505b" d="M-49-40L-39-48H49V47H-49Z"/>
    <path fill="#407b8c" d="M-40-17H-12V14H-40Z"/>
    <path fill="#425d4a" d="M147-46H191V15L168 10L135-16Z"/>
    <path fill="#536760" d="M62-5H90V15H62ZM98 3H143V15H98ZM98 31H143V45H98Z"/>
    <path stroke="#b5c5bc" opacity=".18" d="M-50 0H193M0-48V48M50-48V48M100-48V48M150-48V48"/>
    <path fill="none" stroke="#b2c5ab" stroke-dasharray="2 2" d="${passage ? 'M0 22L33 29L55 23H170L175-25L133-24L107-30L93-24' : 'M0 22L33 29L55 23H76V8M76 23H170V-26L133-24L107-30L95-26L107-30V-39H69L60-24L59 20L76 18V8'}"/>
    <circle cx="52.8" cy="5.8" r="3" fill="#38bdf8"/>
    <g fill="#e9f2ec" font-size="7" font-weight="600"><text x="-36" y="-2">寒湖</text>
      <text x="-10" y="37">起降坪</text><text x="-41" y="-34" fill="#9fc1cb">N ↑</text><text x="34" y="13" fill="#7dd3fc">检修院</text>${sites.join('')}</g>
    <circle cx="${feet.x}" cy="${feet.z}" r="6" fill="#ffffff36"/>
    <circle cx="${feet.x}" cy="${feet.z}" r="3.2" stroke="#112534" fill="white"/>
  </svg><details class="wa-east-paper"><summary>东线手记　${book.archive.size} / 4　·　白点是你</summary>
    ${letters.map(({name,text},i)=>`<p><strong>${name}</strong>${book.archive.has(i)?text:'尚未阅读'}</p>`).join('')}
    ${book.complete?`<p>${epilogue}</p>`:''}
  </details>`;
}
