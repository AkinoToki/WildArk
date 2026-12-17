import * as THREE from 'three';
import { astraLanding, type AstraEncounter } from '../combat/AstraEncounter';
import type { PlayerController } from '../player/PlayerController';
import './astra.css';

/** The blue anchor belongs to Z-05. It never participates in aim or collision queries. */
export class AstraHud {
  private readonly anchor = new THREE.Group();
  private readonly hud: HTMLElement;
  private readonly bar = document.createElement('div');
  private readonly tip = document.createElement('div');
  private readonly label: HTMLElement;
  private readonly health: HTMLElement;
  private readonly fill: HTMLElement;

  constructor(app: HTMLElement, scene: THREE.Scene) {
    this.hud = app.querySelector<HTMLElement>('#wa-hud')!;
    this.bar.className = 'wa-astra-bar';
    this.bar.innerHTML = `
      <svg viewBox="0 0 40 40" width="34" height="34" aria-hidden="true">
        <path fill="none" stroke="#7db8ff" stroke-width="1.5" d="M20 1 39 20 20 39 1 20Z"/>
        <path fill="white" d="M20 3 23 17 35 20 23 23 20 37 17 23 5 20 17 17Z"/>
      </svg>
      <div><div class="wa-astra-info"><b>ASTRA</b><span></span><strong></strong></div>
      <div class="wa-astra-track"><i></i></div></div>`;
    this.label = this.bar.querySelector('span')!;
    this.health = this.bar.querySelector('strong')!;
    this.fill = this.bar.querySelector('i')!;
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

  update(encounter: AstraEncounter, player: PlayerController, time: number, interact: boolean) {
    const distance = player.position.distanceTo(astraLanding);
    const available = !encounter.unit && !encounter.pending;
    this.anchor.visible = available;
    this.anchor.rotation.y = time * .9;
    this.anchor.position.y = 1.28 + .13 * Math.sin(time * 2);
    const near = distance < 3.4 && player.hp > 0 && player.locomotion !== 'defeated';
    if (available && near && interact) void encounter.summon();
    const state = encounter.unit?.state;
    const show = !!state && distance < 22 && player.position.z >= 16;
    this.hud.classList.toggle('wa-astra-active', show);
    this.bar.hidden = !show;
    if (show && state) {
      const text = state.destroyed ? '挑战完成' : state.isFrozen ? '冻结' : state.isStasis ? '定影' :
        state.isBound ? '束缚' : encounter.casting ? '水晶展开' : state.resistsControl ? '控制抗性' : '首领挑战';
      if (text !== this.label.textContent) this.label.textContent = text;
      const hp = state.hp + ' / ' + state.maxHp;
      if (hp !== this.health.textContent) {
        this.health.textContent = hp;
        this.fill.style.transform = 'scaleX(' + state.hp / state.maxHp + ')';
      }
    }
    const prompt = encounter.pending ? '正在载入 Astra…' :
      available && near ? (encounter.failed ? '载入失败　F 重新载入' : 'F　挑战 Astra') :
      state?.destroyed && show && player.hp > 0 ? '挑战完成　Backspace 重新部署' : '';
    this.tip.hidden = !prompt;
    if (prompt !== this.tip.textContent) this.tip.textContent = prompt;
  }
}
