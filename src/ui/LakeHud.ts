import { Vector3, type Camera } from 'three';
import { stations, type LakeTrial } from '../sandbox/LakeTrial';
import { LAKE } from '../sandbox/LakePlan';
import './lake.css';

const objectives = [...stations, {...LAKE.hub, number: '✦', name: '信标'}];
const heights = [1, 2.45, 1.25, 4.15];

/** Region-only field notes. The in-world labels follow the rendered camera,
 * including the game's temporary aim offset. Detailed solutions live under H. */
export class LakeHud {
  private readonly root = document.createElement('div');
  private readonly pin = new Vector3();
  private readonly help: HTMLElement;
  private readonly generalTip: HTMLElement;
  private readonly badges: HTMLElement[];
  private readonly marks: HTMLElement[];
  private readonly hint: HTMLElement;
  private readonly count: HTMLElement;
  private readonly action: HTMLElement;
  private readonly summary: HTMLElement;
  private readonly hud: HTMLElement;
  private active = false;

  constructor(app: HTMLElement) {
    this.root.hidden = true;
    this.root.className = 'wa-lake';
    this.root.innerHTML = `
      <div class="wa-mission">
        <div class="wa-mission-title"><b>寒湖复航</b><span></span></div>
        <div class="wa-circuits">${stations.map(s => `<div><b>${s.number}</b>${s.name}</div>`).join('')}</div>
        <div class="wa-mission-tip"></div>
      </div>
      ${objectives.map(s => `<div class="wa-locator"><b>${s.number}</b><span></span></div>`).join('')}
      <div class="wa-arrival"><b>寒湖复航</b><span></span><small>移动或转动视角返回</small></div>
      <div class="wa-activate" hidden><kbd>F</kbd> 启动湖心信标</div>`;
    this.hud = app.querySelector('#wa-hud')!;
    this.hud.append(this.root);
    this.summary = this.root.querySelector('.wa-arrival span')!;
    this.generalTip = app.querySelector<HTMLElement>('#wa-hints .wa-field-tip')!;
    this.help = document.createElement('div');
    this.help.hidden = true;
    this.help.className = 'wa-field-tip wa-lake-help';
    this.help.innerHTML = '<b>寒湖复航 · 任意顺序</b><br>' +
      stations.map(s => `${s.number}　${s.help}`).join('<br>') + '<br>三灯亮起后，在湖心信标旁落地按 F。';
    this.hud.querySelector('.wa-hints-title')!.after(this.help);
    this.badges = Array.from(this.root.querySelectorAll<HTMLElement>('.wa-circuits > div'));
    this.marks = Array.from(this.root.querySelectorAll<HTMLElement>('.wa-locator'));
    this.hint = this.root.querySelector('.wa-mission-tip')!;
    this.count = this.root.querySelector('.wa-mission-title span')!;
    this.action = this.root.querySelector('.wa-activate')!;
  }

  update(trial: LakeTrial, feet: Vector3, camera: Camera, visible: boolean, cutaway: boolean) {
    this.hud.classList.toggle('wa-ferry-view', cutaway);
    if (this.active !== trial.nearLake) {
      this.active = trial.nearLake;
      this.generalTip.hidden = this.active;
      this.help.hidden = !this.active;
    }
    this.root.hidden = !visible || !this.active;
    if (this.root.hidden) return;
    if (cutaway) {
      this.text(this.summary, trial.solutions.join('　/　'));
      return;
    }

    const ready = trial.count === 3;
    this.action.hidden = !ready || !trial.atConsole || trial.online;
    this.root.classList.toggle('restored', trial.online);
    this.text(this.count, trial.online ? '已复航' : trial.count + ' / 3');
    let nearest = Infinity;
    let objective = '';
    for (let i=0; i<objectives.length; i++) {
      const s = objectives[i], mark = this.marks[i];
      const distance = Math.hypot(feet.x-s.x, feet.y-s.y, feet.z-s.z);
      if (i < stations.length) {
        const badge = this.badges[i];
        badge.classList.toggle('lit', !!trial.solutions[i]);
        this.text(badge.firstElementChild!, trial.solutions[i] ? '✓' : s.number);
        const level = Math.round(trial.levels[i]*100)+'%';
        if (badge.style.getPropertyValue('--level') !== level) badge.style.setProperty('--level', level);
        if (!trial.solutions[i] && distance < nearest) {
          nearest = distance;
          objective = stations[i].hint;
        }
      }
      if (trial.online || (i===3 ? !ready || trial.atConsole : trial.solutions[i]) || distance<2.65) {
        mark.hidden = true;
        continue;
      }
      this.pin.set(s.x, s.y+heights[i], s.z).project(camera);
      mark.hidden = this.pin.z>1 || this.pin.z<0 || Math.abs(this.pin.x)>.93 || Math.abs(this.pin.y)>.78;
      if (mark.hidden) continue;
      mark.style.left = (50+50*this.pin.x)+'%';
      mark.style.top = (50-50*this.pin.y)+'%';
      this.text(mark.lastElementChild!, s.name+' '+Math.round(distance)+'m');
    }
    this.text(this.hint, trial.online ? (trial.restored<1 ? '南岸栈桥正在升起' : '南岸栈桥已连通')
      : ready ? (trial.atConsole ? '三路已接通' : '前往湖心岛，在信标旁落地')
      : objective + '　H 提示');
  }

  private text(node: Element, value: string) {
    if (node.textContent !== value) node.textContent = value;
  }
}
