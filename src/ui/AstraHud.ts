import * as THREE from 'three';
import type { FieldRecords } from '../core/FieldRecords';
import type { AstraGauge } from './AstraGauge';
import { astraLanding, type AstraEncounter } from '../combat/AstraEncounter';
import { atAstraAnchor, canRetryAstra } from '../combat/AstraRetry';
import type { PlayerController } from '../player/PlayerController';

/** The blue anchor belongs to Z-05. It never participates in aim or collision queries. */
export class AstraHud {
  private readonly anchor = new THREE.Group();
  private readonly hud: HTMLElement;
  private gauge?: AstraGauge;
  private readonly tip = document.createElement('div');
  constructor(app: HTMLElement, scene: THREE.Scene, private readonly records: FieldRecords) {
    this.hud = app.querySelector<HTMLElement>('#wa-hud')!;
    this.tip.className = 'wa-astra-tip';
    this.tip.hidden = true;
    this.hud.append(this.tip);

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

  async prepare() {
    const { AstraGauge } = await import('./AstraGauge');
    this.gauge ??= new AstraGauge(this.hud,this.records);
  }

  showAnchor(show: boolean, time: number) {
    this.anchor.visible = show;
    this.anchor.rotation.y = time * .9;
    this.anchor.position.y = 1.28 + .13 * Math.sin(time * 2);
  }

  update(encounter: AstraEncounter, player: PlayerController, time: number, direct: boolean, unlocked = false, asAstra = false) {
    if (player.physics.frame && player.physics.frame.region!=='singularity') {
      this.anchor.visible=false;
      this.tip.hidden=true;
      return;
    }
    const available = !encounter.unit && !encounter.pending;
    const retry = canRetryAstra(encounter, player, direct);
    this.showAnchor(available || !!encounter.unit?.state.destroyed, time);
    const alive = player.hp > 0 && player.locomotion !== 'defeated';
    const near = atAstraAnchor(player);
    const reviewing = this.gauge?.update(encounter,player,retry,asAstra,time);
    const pct = encounter.loadProgress;
    const progress = pct === 100 ? '正在准备 Astra…' :
      pct === undefined ? '正在载入 Astra…' : '正在载入 Astra　' + pct + '%';
    this.tip.classList.toggle('loading', encounter.pending && pct !== undefined);
    if (encounter.pending && pct !== undefined) this.tip.style.setProperty('--progress', pct + '%');
    const prompt = reviewing ? '' : encounter.pending && alive ? progress :
      available && near ? (encounter.failed ? '载入失败　F 重新载入' : 'F　挑战 Astra') :
      retry && alive && !near ? '' :
      retry && alive && unlocked ? (asAstra ? 'B　切回 PRISM' : 'B　操控 Astra') + '　·　F / N　再战' :
      retry ? (near ? 'F / N　再战 Astra · 保留探索进度' : 'N　再战 Astra · 保留探索进度') : '';
    this.tip.hidden = !prompt;
    if (this.tip.textContent !== prompt) this.tip.textContent = prompt;
  }
}
