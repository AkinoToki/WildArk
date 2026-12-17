import * as THREE from 'three';
import { breakDuration } from '../combat/AstraDuel';
import { astraLanding, type AstraEncounter } from '../combat/AstraEncounter';
import { atAstraAnchor, canRetryAstra } from '../combat/AstraRetry';
import type { PlayerController } from '../player/PlayerController';
import './astra.css';

const moves = {
  pulse: '星矢', volley: '星矢齐射', well: '微型引力井',
  horizon: '事件视界', rain: '奇点星陨', helix: '双螺旋斩波',
};
const horizonHints = {
  thermal: '1　点燃草地，持续削减稳态',
  cryo: '2　蓄力造冰，躲到冰块后方挡波',
  kinetic: '3　把晶簇击入黑洞，触发过载',
  bio: '4　背向黑洞点涂地面，锚定藤索',
};
const phases = ['', 'I', 'II', 'III'];

function text(el: HTMLElement, value: string) {
  if (el.textContent !== value) el.textContent = value;
}

/** The blue anchor belongs to Z-05. It never participates in aim or collision queries. */
export class AstraHud {
  private readonly anchor = new THREE.Group();
  private readonly hud: HTMLElement;
  private readonly bar = document.createElement('div');
  private readonly tip = document.createElement('div');
  private readonly phase: HTMLElement;
  private readonly label: HTMLElement;
  private readonly health: HTMLElement;
  private readonly fill: HTMLElement;
  private readonly poise: HTMLElement;
  private readonly poiseFill: HTMLElement;
  private readonly guide: HTMLElement;

  constructor(app: HTMLElement, scene: THREE.Scene) {
    this.hud = app.querySelector<HTMLElement>('#wa-hud')!;
    this.bar.className = 'wa-astra-bar';
    this.bar.innerHTML = `
      <div class="wa-astra-panel">
        <svg viewBox="0 0 40 40" width="34" height="34" aria-hidden="true">
          <path fill="none" stroke="#7db8ff" stroke-width="1.5" d="M20 1 39 20 20 39 1 20Z"/>
          <path fill="white" d="M20 3 23 17 35 20 23 23 20 37 17 23 5 20 17 17Z"/>
        </svg>
        <div>
          <div class="wa-astra-info"><b>ASTRA</b><em></em><span></span><strong></strong></div>
          <div class="wa-astra-track"><i></i></div>
          <div class="wa-astra-poise"><small></small><div><i></i></div></div>
        </div>
      </div>
      <div class="wa-astra-guide"></div>`;
    this.phase = this.bar.querySelector('em')!;
    this.label = this.bar.querySelector('span')!;
    this.health = this.bar.querySelector('strong')!;
    this.fill = this.bar.querySelector('.wa-astra-track i')!;
    this.poise = this.bar.querySelector('small')!;
    this.poiseFill = this.bar.querySelector('.wa-astra-poise i')!;
    this.guide = this.bar.querySelector('.wa-astra-guide')!;
    this.tip.className = 'wa-astra-tip';
    this.bar.hidden = this.tip.hidden = true;
    this.hud.append(this.bar, this.tip);

    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(.32),
      new THREE.MeshBasicMaterial({ color: 0x153ac2 }));
    gem.scale.y = 1.75;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(.56, .024, 6, 44),
      new THREE.MeshBasicMaterial({ color: 0x78deff }));
    ring.rotation.x = -.35;
    const trim = new THREE.LineSegments(new THREE.EdgesGeometry(gem.geometry),
      new THREE.LineBasicMaterial({ color: 0xcbefff }));
    trim.scale.copy(gem.scale).multiplyScalar(1.02);
    this.anchor.add(gem, ring, trim);
    this.anchor.position.copy(astraLanding);
    this.anchor.visible = false;
    scene.add(this.anchor);
  }

  update(encounter: AstraEncounter, player: PlayerController, time: number, direct: boolean) {
    const available = !encounter.unit && !encounter.pending;
    const retry = canRetryAstra(encounter, player, direct);
    this.anchor.visible = available || !!encounter.unit?.state.destroyed;
    this.anchor.rotation.y = time * .9;
    this.anchor.position.y = 1.28 + .13 * Math.sin(time * 2);
    const alive = player.hp > 0 && player.locomotion !== 'defeated';
    const near = atAstraAnchor(player);
    const state = encounter.unit?.state;
    const show = alive && !!state && encounter.inRange(player.position);
    this.hud.classList.toggle('wa-astra-active', show);
    this.bar.hidden = !show;
    if (show && state) {
      const { phase, poise, broken, wellKind, overloading } = encounter;
      const stunned = !state.destroyed && broken > 0;
      const interrupt = state.destroyed ? '挑战完成' : overloading ? '奇点过载' : stunned ? '伤害 ×1.6' :
        state.isFrozen ? '冻结' : state.isStasis ? '定影' : state.isBound ? '束缚' : '';
      const well = wellKind === 'major' ? '事件视界' : wellKind === 'minor' ? (phase === 3 ? '星陨' : '引力井') : '';
      const move = encounter.telegraphedMove;
      const action = move ? moves[move] : encounter.sweeping ? moves.helix : state.resistsControl ? '控制抗性' : '首领挑战';
      text(this.phase, phases[phase]);
      text(this.label, interrupt || well || action);
      const counter = player.activePhase === 'kinetic' ? '近战将晶簇击入黑洞' : '按 3 切换动能 · 近战将晶簇击入黑洞';
      const hint = wellKind === 'major' || move === 'horizon' ? horizonHints[player.activePhase] :
        encounter.sweeping || move === 'helix' ? '迎刃翻滚，或解除锁定后跳过' :
        well ? counter : move === 'rain' ? '远离脚下星阵' : move === 'volley' ? '侧闪或用斥力弹板反击' : '';
      text(this.guide, interrupt ? '' : hint);
      const hp = state.hp + ' / ' + state.maxHp;
      if (hp !== this.health.textContent) {
        this.health.textContent = hp;
        this.fill.style.transform = 'scaleX(' + state.hp / state.maxHp + ')';
      }
      // During a break the lower gauge shows the time left to exploit it.
      this.bar.classList.toggle('broken', stunned);
      const remaining = Math.ceil(broken * 10) / 10;
      const level = state.destroyed ? 0 : Math.ceil(poise);
      const caption = stunned ? '破稳 ' + remaining.toFixed(1) + 's' : '稳态 ' + level;
      if (caption !== this.poise.textContent) {
        this.poise.textContent = caption;
        this.poiseFill.style.transform = 'scaleX(' + (stunned ? remaining / breakDuration : level / 100) + ')';
      }
    }
    const pct = encounter.loadProgress;
    const progress = pct === 100 ? '正在准备 Astra…' :
      pct === undefined ? '正在载入 Astra…' : '正在载入 Astra　' + pct + '%';
    this.tip.classList.toggle('loading', encounter.pending && pct !== undefined);
    if (encounter.pending && pct !== undefined) this.tip.style.setProperty('--progress', pct + '%');
    const prompt = encounter.pending && alive ? progress :
      available && near ? (encounter.failed ? '载入失败　F 重新载入' : 'F　挑战 Astra') :
      retry ? (near ? 'F / N　再战 Astra · 保留探索进度' : 'N　再战 Astra · 保留探索进度') : '';
    this.tip.hidden = !prompt;
    text(this.tip, prompt);
  }
}
