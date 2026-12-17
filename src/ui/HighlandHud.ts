import type { PlayerController } from '../player/PlayerController';
import { beacons, type HighlandTrials } from '../sandbox/HighlandTrials';
import './highland.css';

type Objective = Pick<HighlandTrials, 'rift' | 'tower' | 'wallBroken' | 'guardsLeft' |
  'riftReady' | 'rotorStopped' | 'onRoof' | 'atConsole'>;

/** Proximity only selects a field note. The trials own all activation checks. */
export function highlandHint(trials: Objective, feet: PlayerController['position']) {
  const {x,y,z} = feet;
  const {rift,tower} = beacons;
  if (!trials.rift && Math.abs(x-rift.x) < 10 && y < rift.y+7 && z > rift.z-10 && z < rift.z+21) {
    const activate = trials.riftReady && trials.atConsole === 'rift';
    const text = !trials.wallBroken ? '击碎靶场尽头的脆岩墙'
      : !trials.riftReady ? `击败或击飞守卫　剩余 ${trials.guardsLeft}`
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
  private readonly progress = document.createElement('span');
  private readonly note = document.createElement('div');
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
    this.note.append(heading,tip);
    hud.append(this.note);
  }

  update(trials: HighlandTrials, player: PlayerController): void {
    const progress = `信标复苏 ${trials.count}/3`;
    if (this.progress.textContent !== progress) this.progress.textContent = progress;
    const hint = player.hp > 0 ? highlandHint(trials,player.position) : null;
    if (!hint) {
      if (!this.note.hidden) this.note.hidden = true;
      return;
    }
    if (this.note.hidden) this.note.hidden = false;
    if (this.message.textContent !== hint.text) {
      this.note.classList.toggle('ready',hint.activate);
      this.tag.textContent = hint.zone;
      this.title.textContent = hint.zone === 'Z-01' ? '裂谷爆破' : '观测风车';
      this.message.textContent = hint.text;
    }
  }
}
