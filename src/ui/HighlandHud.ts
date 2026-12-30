import type { PlayerController } from '../player/PlayerController';
import { beacons, type HighlandTrials } from '../sandbox/HighlandTrials';
import './highland.css';
import { chooseRoute, routeReading, routeMarker, type RouteState, type Tracking } from './FieldRoute';

type Objective = Pick<HighlandTrials, 'rift' | 'tower' | 'wallBroken' | 'guardsLeft' |
  'riftReady' | 'rotorStopped' | 'onRoof' | 'atConsole'>;

/** Proximity only selects a field note. The trials own all activation checks. */
export function highlandHint(trials: Objective, feet: PlayerController['position']) {
  const {x,y,z} = feet;
  const {rift,tower} = beacons;
  if (!trials.rift && Math.abs(x-rift.x) < 10 && y < rift.y+7 && z > rift.z-10 && z < rift.z+21) {
    const activate = trials.riftReady && trials.atConsole === 'rift';
    const text = !trials.wallBroken ? '击碎靶场尽头的脆岩墙'
      : !trials.riftReady ? `击败或击飞巡逻源石虫 · 剩 ${trials.guardsLeft}`
      : activate ? '启动裂谷信标' : '在岩墙后方的信标旁落地';
    return {zone:'Z-01', text, activate};
  }
  if (!trials.tower && x > tower.x-16 && x < tower.x+10 &&
      y < tower.y+6 && z > tower.z-9 && z < tower.z+16) {
    const activate = trials.rotorStopped && trials.onRoof && trials.atConsole === 'tower';
    const text = !trials.rotorStopped ? '用凝霜或藤蔓制动风车 0.5 秒'
      : activate ? '启动观测信标'
      : trials.onRoof ? '靠近塔顶信标' : '登上观测哨塔，在信标旁落地';
    return {zone:'Z-04', text, activate};
  }
  return null;
}

export class HighlandHud {
  activeStop?:RouteState['activeStop'];
  private readonly cue = document.createElement('div');
  private readonly progress = document.createElement('span');
  private readonly note = document.createElement('div');
  private readonly count = document.createElement('span');
  private readonly tag = document.createElement('small');
  private readonly title = document.createElement('b');
  private readonly message = document.createElement('span');

  constructor(app: HTMLElement) {
    const hud = app.querySelector('#wa-hud')!;
    this.progress.className = 'wa-beacon-progress';
    hud.querySelector('.wa-status .wa-meta-row')!.append(this.progress);
    this.note.hidden = true;
    this.note.className = 'wa-objective wa-highland-note';
    const heading = document.createElement('div');
    heading.className = 'wa-mission-title';
    heading.append(this.tag,this.title);
    const tip = document.createElement('div');
    tip.className = 'wa-mission-tip';
    tip.innerHTML = '<kbd>F</kbd>';
    tip.append(this.message);
    this.cue.className = 'wa-route-cue';
    this.cue.innerHTML = '<i></i><b></b><span>J　切换路线</span>';
    heading.append(this.count);
    this.note.append(heading,tip,this.cue);
    hud.append(this.note);
  }

  update(state:RouteState, player:PlayerController, tracking:Tracking, visible:boolean) {
    const { trials } = state;
    const progress = '高原 '+[trials.lake,trials.rift,trials.tower].filter(Boolean).length+'/3'+(state.ember?' · 南风塔 '+(state.ember.done?'●':'○'):'');
    if (this.progress.textContent !== progress) this.progress.textContent = progress;
    this.activeStop=undefined;
    if (!visible || player.hp<=0 || player.locomotion==='defeated') {
      this.note.hidden = true;
      return;
    }
    const feet = player.position;
    const hint = !state.regionId || state.regionId === 'highlands' ? highlandHint(trials,feet) : null;
    const atLake = !state.regionId || state.regionId === 'frostlake';
    const region = atLake && state.lake.nearLake && !trials.lake ? 'lake' :
      hint?.zone==='Z-01' ? 'golf' : hint ? 'tower' : null;
    // Armed consoles always take priority, even while exploring without a pin.
    const mode = hint?.activate || (atLake && state.lake.atConsole && state.lake.count===3 && !trials.lake)
      ? 'auto' : tracking;
    const route = chooseRoute(mode,region,state,feet);
    this.activeStop=route?.stop;
    this.text(this.count,route?.stop==='east' && state.east ? state.east.found.size+'/4':
      route?.stop==='passage' && state.trail ? state.trail.count+'/3':'');
    if (route && (region!=='lake' || route.stop!=='lake')) {
      this.note.hidden = false;
      const ready = !!hint?.activate;
      this.note.classList.toggle('ready',ready);
      this.text(this.tag,route.code);
      this.text(this.title,route.name);
      this.text(this.message,route.tip);
      this.cue.hidden = ready||!!route.local;
      if (!ready&&!route.local) {
        const {direction,angle,distance,above} = routeReading(feet,route.point,-player.yaw*180/Math.PI);
        const arrow = this.cue.firstElementChild as HTMLElement;
        arrow.hidden = above || direction==='附近';
        arrow.style.transform = 'rotate('+Math.round(angle)+'deg)';
        this.text(arrow.nextElementSibling!,direction+' · '+distance+' m');
      }
    } else if (!route && hint) {
      this.note.hidden = false;
      this.note.classList.toggle('ready',hint.activate);
      this.text(this.tag,hint.zone);
      this.text(this.title,hint.zone==='Z-01' ? '裂谷爆破' : '观测风车');
      this.text(this.message,hint.text);
      this.cue.hidden = true;
    } else this.note.hidden = true;
    return route && !route.local ? routeMarker(route) : undefined;
  }

  private text(node:Element,value:string) {
    if (node.textContent!==value) node.textContent=value;
  }
}
