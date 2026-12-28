import { experimentCount, type FieldRecords } from '../core/FieldRecords';
import { TitleDesk, type Destination } from './TitleDesk';
import { Vista, vistaNavigation } from './Vista';
import { compassLane, compassX, readLandmark } from './Compass';
import * as THREE from 'three';
import { PhaseDisplay } from './PhaseDisplay';
import { PHASE_CONFIGS, type EnergyCircuit } from '../arts/EnergyCircuit';
import type { PhaseId } from '../arts/types';
import type { PlayerHudState } from '../player/PlayerController';
import type { CompassLandmark } from '../sandbox/SandboxArena';
import type { TimeOfDayMode } from '../visuals/AtmosphereController';

const bearings = ['N','NE','E','SE','S','SW','W','NW'];
const movement = {grounded:'地面', crouching:'蹲行', rolling:'翻滚', airborne:'滞空',
  gliding:'滑翔', climbing:'攀爬', riding:'御杖', dodging:'闪避'};

export function actionHint(state: Pick<PlayerHudState,'hp'|'locomotion'|'pendingTetherLabel'|'lockedTargetLabel'>, inDuel=false) {
  if (state.hp === 0) return inDuel ? '' : 'N　保留进度复归　·　Backspace 会重置野外';
  if (state.locomotion === 'defeated') return '';
  if (state.locomotion === 'climbing') return 'W S 上下　A D 横移　Space 蹬跳　C 松手';
  if (state.pendingTetherLabel) return `已锚定 ${state.pendingTetherLabel}　对第二个物体蓄力施术`;
  return state.lockedTargetLabel ? `${state.lockedTargetLabel}　Space 闪避　Q 解除` : '';
}

interface FloatingLabel {
  el: HTMLDivElement;
  worldPos: THREE.Vector3;
  life: number;
}

export class PrtsHud {
  private root: HTMLElement;
  private titleEl!: HTMLDivElement;
  private compassStripEl!: HTMLDivElement;
  private hpRowEl!: HTMLDivElement;
  private locoEl!: HTMLSpanElement;
  private comboCountEl!: HTMLSpanElement;
  private readonly phases: PhaseDisplay;
  private hpValue!: HTMLElement;
  private heading!: HTMLElement;
  private ticks!: HTMLElement;
  private compassWidth = 0;
  private chargeCircleEl!: SVGCircleElement;
  private castTag!: HTMLSpanElement;
  private focusPin!: HTMLDivElement;
  private hitVeil!: HTMLDivElement;
  private coreStatus!: HTMLSpanElement;
  private readonly marker = new THREE.Vector3();
  private lockBannerEl!: HTMLDivElement;
  private feedEl!: HTMLDivElement;
  private hintsEl!: HTMLDivElement;
  private reflexEl!: HTMLDivElement;
  private relockEl!: HTMLDivElement;
  private timeBtns = new Map<TimeOfDayMode, HTMLButtonElement>();
  private muteBtn!: HTMLButtonElement;

  public discoveredCombos = new Set<string>();
  private floatingLabels: FloatingLabel[] = [];
  private toasts: { el: HTMLDivElement; life: number; label:string; count:number }[] = [];

  readonly vista: Vista;
  public onPreviewDefeat?: () => void;
  private previewButton!: HTMLButtonElement;
  public onStartClick?: (destination: Destination) => void;
  public onSelectPhaseFromWheel?: (phase: PhaseId) => void;
  public onTimeModeChange?: (mode: TimeOfDayMode) => void;
  public onToggleMute?: () => boolean;

  readonly desk: TitleDesk;

  constructor(container: HTMLElement, private readonly records: FieldRecords, prices: EnergyCircuit) {
    this.root = container;
    this.mountDom();
    this.phases = new PhaseDisplay(container,prices,id => this.onSelectPhaseFromWheel?.(id));
    this.desk = new TitleDesk(container,records, id => {
      this.hideTitle();
      this.previewButton.hidden = !this.hasClip;
      this.onStartClick?.(id);
    });
    this.discoveredCombos = new Set(records.discovered);
    this.comboCountEl.textContent = `${this.records.snapshot.discoveries}/${experimentCount}`;
    this.vista = new Vista(container);
  }

  private mountDom(): void {
    const hudWrap = document.createElement('div');
    hudWrap.innerHTML = `
      <div class="wa-title" id="wa-title">
        ${vistaNavigation}
      </div>

      <div class="wa-reflex" id="wa-reflex">
        <div class="wa-reflex-tag">TACTICAL REFLEX // 神经加速 0.25×</div>
      </div>

      <div class="wa-hud" id="wa-hud">
        <div class="wa-compass">
          <div class="wa-ticks"></div><div class="wa-compass-caret"></div>
          <div class="wa-compass-strip" id="wa-compass-strip"></div>
        </div>

        <div class="wa-env-bar">
          <button class="wa-env-btn active" data-time="day" title="白昼"><span>白昼</span><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="5"/><path d="M12 1v3m0 16v3M1 12h3m16 0h3M4 4l2 2m12 12 2 2M4 20l2-2M18 6l2-2"/></svg></button>
          <button class="wa-env-btn" data-time="dusk" title="黄昏"><span>黄昏</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M1 16h22M5 20h14M6 16a6 6 0 1 1 12 0M3 7l2 2m14 0 2-2M12 3v4"/></svg></button>
          <button class="wa-env-btn" data-time="night" title="星夜"><span>星夜</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 14A9 9 0 1 1 10 3a8 8 0 0 0 11 11ZM17 3v6m-3-3h6"/></svg></button>
          <button class="wa-env-btn" id="wa-pixels" aria-label="堆叠像素" aria-pressed="false"><svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" fill="currentColor"><path d="M6 1h4v1h2v1h2v1h2v2h-2v1h-2v1h-2v1H6V8H4V7H2V6H0V4h2V3h2V2h2zM0 8h2v1h2v1h2v1h4v-1h2V9h2V8h2v2h-2v1h-2v1h-2v1H6v-1H4v-1H2v-1H0z"/></svg><span>像素</span></button>
          <button class="wa-env-btn" id="wa-gi-btn" aria-pressed="false" title="湖面实时倒影、环境反射、体积光与柔光（独立显卡推荐）">GI+</button>
          <button class="wa-env-btn" id="wa-fx" aria-expanded="false" aria-controls="wa-fx-panel" aria-haspopup="dialog" title="画质设置 [G]" aria-keyshortcuts="G"><span>画质 G</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 7h5m4 0h11M2 17h11m4 0h5"/><circle cx="9" cy="7" r="2.5"/><circle cx="15" cy="17" r="2.5"/></svg></button>
          <button type="button" id="wa-preview-defeat" hidden>预览倒地动作</button>
          <button class="wa-env-btn" id="wa-mute-btn" title="音效开关 [M]"></button>
        </div>

        <div class="wa-status">
          <div class="wa-vitals">
            <svg viewBox="0 0 48 48" aria-hidden="true">
              <path fill="currentColor" d="M4 2l11 7 8 16h2l7-19 10-5-8 23 5 8-2 9-13 6-14-6-2-9 5-8Z"/>
              <path fill="#182025" d="M13 31l9 3-3 3h-4zm22 0-9 3 3 3h4zM10 10l6 11h2l-3-8zM37 8l-6 13h-2l3-10z"/>
            </svg>
            <svg class="wa-astra-emblem" viewBox="0 0 48 48" aria-hidden="true">
              <path fill="#122a51" stroke="#9ecaff" stroke-width="2" d="M24 2 46 24 24 46 2 24Z"/>
              <path fill="white" d="m24 4 4 16 16 4-16 4-4 16-4-16-16-4 16-4Z"/>
              <path fill="#52adff" d="m24 16 5 8-5 8-5-8Z"/>
            </svg>
            <div><div class="wa-op-header"><strong>PRISM<span>01</span></strong><span id="wa-loco"></span><b></b></div>
              <div class="wa-hp-row" id="wa-hp-row" role="meter" aria-label="生命值" aria-valuemin="0"></div>
            </div>
          </div>
          <div class="wa-meta-row">
            <span id="wa-core-status">实验手册</span>
            <span id="wa-combos"></span>
          </div>
        </div>

        <div id="wa-hit-veil" aria-hidden="true"></div>
        <div id="wa-focus" hidden aria-hidden="true"><i></i></div>
        <div class="wa-reticle">
          <svg class="wa-charge-svg" viewBox="0 0 56 56">
            <circle cx="28" cy="28" r="22" fill="none" stroke="rgba(20,23,31,0.22)" stroke-width="4" />
            <circle id="wa-charge-circle" cx="28" cy="28" r="22" fill="none" stroke="var(--phase-color)" stroke-width="4.5" stroke-dasharray="138.2" stroke-dashoffset="138.2" />
          </svg>
          <div class="wa-reticle-dot"></div>
          <span id="wa-cast-tag" hidden></span>
        </div>
        <div class="wa-lock-banner" id="wa-lock-banner"></div>

        <div class="wa-feed" id="wa-feed"></div>

        <div class="wa-hints hidden" id="wa-hints">
          <div class="wa-hints-title">
            <span>PRTS 操控速查</span>
            <span>[H] 隐藏</span>
          </div>
          <div class="wa-hint-row"><span>移动 / 冲刺</span><span class="wa-kbd">WASD / Shift</span></div>
          <div class="wa-hint-row"><span>跳跃 / 滑翔 / 闪避</span><span class="wa-kbd">Space</span></div>
          <div class="wa-hint-row"><span>蹲行 / 翻滚</span><span class="wa-kbd">C / V</span></div>
          <div class="wa-hint-row"><span>挥杖 / 按住瞄准</span><span class="wa-kbd">LMB / RMB</span></div>
          <div class="wa-hint-row"><span>切相 / 四相轮盘</span><span class="wa-kbd">1–4 / Tab</span></div>
          <div class="wa-hint-row"><span>锁定 / 御杖 / 交互</span><span class="wa-kbd">Q / R / F</span></div>
          <div class="wa-hint-row"><span>昼夜 / 天气 / 音效</span><span class="wa-kbd">T / Y / M</span></div>
          <div class="wa-hint-row"><span>路线与手册 / 画质</span><span class="wa-kbd">J / G</span></div>
          <div class="wa-hint-row"><span>建造 / 地图 / 背包</span><span class="wa-kbd">I / O / K</span></div>
          <div class="wa-hint-row"><span>货运委托 / 物流规划</span><span class="wa-kbd">L / Shift+L</span></div>
          <div class="wa-hint-row"><span>切换干员 · 击败 Astra 解锁</span><span class="wa-kbd">B</span></div>
          <div class="wa-hint-row"><span>复归或再战 / 重置野外</span><span class="wa-kbd">N / Backspace</span></div>
          <div class="wa-field-tip">F 与管理员交谈　·　入队后 U 交接 / 切回</div>
          <div class="wa-field-tip" id="wa-astral-help" hidden>
            跳起后按住 Shift 悬浮，落地恢复。<br>
            按住 X 连射星矢。Q 锁定，右键手动瞄准。<br>
            按住 Z 预览引力井，松开投放。让爆裂源石簇、燃烧物或蓄满动能的物体穿入井心即可过载。
          </div>
          <div class="wa-field-tip">瞄准时点按左键施放 T1，蓄满后松开施放 T2。<br>1 熔燃　2 凝霜　3 重力　4 生息</div>
        </div>

        <div class="wa-palette" id="wa-palette"></div>
      </div>

      <div class="wa-wheel" id="wa-wheel" role="group" aria-label="四相切换">
        <div class="wa-wheel-body">
          <header>四相切换 <small>PHASE SELECT</small><span>慢速　0.2×</span></header>
          <div class="wa-wheel-grid" id="wa-wheel-grid"></div>
          <footer>1–4 选相　·　E 轮换　·　锁定视角或开启自由鼠标后，移向四角松开 Tab</footer>
        </div>
      </div>

      <div class="wa-relock" id="wa-relock">点击画面锁定视角 · 按 Esc 释放鼠标</div>
    `;

    this.root.appendChild(hudWrap);

    this.titleEl = hudWrap.querySelector('#wa-title')!;
    this.compassStripEl = hudWrap.querySelector('#wa-compass-strip')!;
    this.hpRowEl = hudWrap.querySelector('#wa-hp-row')!;
    this.locoEl = hudWrap.querySelector('#wa-loco')!;
    this.comboCountEl = hudWrap.querySelector('#wa-combos')!;
    this.chargeCircleEl = hudWrap.querySelector('#wa-charge-circle')!;
    this.castTag = hudWrap.querySelector('#wa-cast-tag')!;
    this.focusPin = hudWrap.querySelector('#wa-focus')!;
    this.hitVeil = hudWrap.querySelector('#wa-hit-veil')!;
    this.coreStatus = hudWrap.querySelector('#wa-core-status')!;
    this.lockBannerEl = hudWrap.querySelector('#wa-lock-banner')!;
    this.feedEl = hudWrap.querySelector('#wa-feed')!;
    this.hintsEl = hudWrap.querySelector('#wa-hints')!;
    this.hpValue = hudWrap.querySelector('.wa-op-header b')!;
    this.heading = hudWrap.querySelector('.wa-compass-caret')!;
    this.ticks = hudWrap.querySelector('.wa-ticks')!;
    new ResizeObserver(([entry]) => { this.compassWidth = entry.contentRect.width; }).observe(this.compassStripEl);
    this.reflexEl = hudWrap.querySelector('#wa-reflex')!;
    this.relockEl = hudWrap.querySelector('#wa-relock')!;
    this.muteBtn = hudWrap.querySelector('#wa-mute-btn')!;
    this.previewButton = hudWrap.querySelector('#wa-preview-defeat')!;
    this.previewButton.addEventListener('click', () => {
      this.previewButton.blur();
      this.onPreviewDefeat?.();
    });

    hudWrap.querySelectorAll<HTMLButtonElement>('[data-time]').forEach((btn) => {
      const mode = btn.dataset.time as TimeOfDayMode;
      this.timeBtns.set(mode, btn);
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.setTimeModeVisual(mode);
        this.onTimeModeChange?.(mode);
      });
    });

    this.setMuteVisual(false);
    this.setTimeModeVisual('day');
    this.muteBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const enabled = this.onToggleMute?.() ?? true;
      this.setMuteVisual(!enabled);
    });
  }

  public setOperator(astra: boolean, guide=false) {
    const vitals = this.root.querySelector('.wa-vitals')!;
    vitals.classList.toggle('astra',astra);
    vitals.querySelector('strong')!.innerHTML = guide ? 'ADMIN<span>03</span>' : astra ? 'ASTRA<span>02</span>' : 'PRISM<span>01</span>';
    this.root.querySelector<HTMLElement>('#wa-astral-help')!.hidden = !astra;
    this.previewButton.hidden = guide || astra || !this.hasClip;
  }

  public hideTitle(): void {
    if(document.activeElement instanceof HTMLElement && this.titleEl.contains(document.activeElement)) document.activeElement.blur();
    this.titleEl.classList.add('hidden');
  }

  public isTitleVisible(): boolean {
    return !this.titleEl.classList.contains('hidden');
  }

  public toggleHints(): void {
    this.hintsEl.classList.toggle('hidden');
  }

  public setTimeModeVisual(mode: TimeOfDayMode): void {
    for (const [m, btn] of this.timeBtns) {
      btn.classList.toggle('active', m === mode);
      btn.setAttribute('aria-pressed', String(m === mode));
    }
  }

  public setMuteVisual(muted: boolean): void {
    this.muteBtn.classList.toggle('muted', muted);
    this.muteBtn.setAttribute('aria-label', muted ? '打开音效' : '关闭音效');
    this.muteBtn.innerHTML = `<svg width="17" height="17" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
      <path fill="currentColor" d="M2 8h3l5-4v12l-5-4H2z"/>
      <path d="${muted ? 'm13 8 5 5m0-5-5 5' : 'M13 7q3 3 0 6m2-9q6 6 0 12'}"/>
    </svg>`;
  }

  public setWheelOpen(open: boolean, activePhase: PhaseId): void {
    this.phases.show(open,activePhase);
  }

  public setRelockPrompt(visible: boolean): void {
    this.relockEl.classList.toggle('on', visible && !this.isTitleVisible());
  }

  public clearTransient(): void {
    for (const entry of this.toasts) entry.el.remove();
    for (const entry of this.floatingLabels) entry.el.remove();
    this.toasts.length = this.floatingLabels.length = 0;
  }

  private lesson?:HTMLDivElement;
  public pushLesson(tip:string) {
    const old=this.toasts.findIndex(entry=>entry.el===this.lesson);
    if(old>=0) this.toasts.splice(old,1)[0].el.remove();
    this.pushLog(tip,'cryo');
    this.lesson=this.toasts.at(-1)?.el;
  }

  public pushLog(msg: string, phase?: PhaseId, comboId?: string): void {
    if (comboId && !this.discoveredCombos.has(comboId)) {
      this.discoveredCombos.add(comboId);
      this.records.unlock(comboId);
      this.comboCountEl.textContent = `${this.records.snapshot.discoveries}/${experimentCount}`;
    }
    const label = comboId ? `★ ${msg}` : msg;
    const previous = this.toasts[this.toasts.length-1];
    if (previous?.label === label) {
      previous.el.textContent = label + '　×' + ++previous.count;
      previous.life = 4.2;
      return;
    }
    const el = document.createElement('div');
    el.className = 'wa-toast';
    const color = phase ? PHASE_CONFIGS[phase].colorHex : '#0ea5e9';
    el.style.borderLeftColor = color;
    el.textContent = label;
    this.feedEl.appendChild(el);
    this.toasts.push({ el, life: 4.2, label, count:1 });

    while (this.toasts.length > 4) {
      const old = this.toasts.shift();
      old?.el.remove();
    }
  }

  public spawnFloatingNumber(worldPos: THREE.Vector3, text: string, color: string): void {
    const el = document.createElement('div');
    el.className = 'wa-float-num';
    el.textContent = text;
    el.style.color = color;
    this.root.appendChild(el);
    this.floatingLabels.push({ el, worldPos: worldPos.clone(), life: 0.9 });
  }

  private hasClip = false;
  public enableDeploy(hasClip: boolean): void {
    this.hasClip = hasClip;
    this.desk.complete();
    this.previewButton.hidden = !hasClip || this.isTitleVisible();
  }

  public update(
    dt: number,
    state: PlayerHudState,
    landmarks: CompassLandmark[],
    camera: THREE.PerspectiveCamera,
    tracking?: CompassLandmark,
    inDuel = false
  ): void {
    this.phases.update(state);
    const health = state.hp + ' / ' + state.maxHp;
    if (health !== this.hpValue.textContent) {
      this.hpValue.textContent = health;
      this.hpRowEl.setAttribute('aria-valuemax',String(state.maxHp));
      this.hpRowEl.setAttribute('aria-valuenow',String(state.hp));
      this.hpRowEl.classList.toggle('critical',state.hp === 1);
    }

    // HP cells
    if (this.hpRowEl.children.length !== state.maxHp) {
      this.hpRowEl.innerHTML = '';
      for (let i = 0; i < state.maxHp; i++) {
        const c = document.createElement('div');
        c.className = 'wa-hp-cell';
        this.hpRowEl.appendChild(c);
      }
    }
    for (let i = 0; i < state.maxHp; i++) {
      this.hpRowEl.children[i].classList.toggle('empty', i >= state.hp);
    }

    const preview = state.locomotion === 'defeated' && state.hp > 0;
    const previewLabel = preview ? '结束预览' : '预览倒地动作';
    if (this.previewButton.textContent !== previewLabel) this.previewButton.textContent = previewLabel;
    const disabled = !preview && state.locomotion !== 'grounded';
    if (this.previewButton.disabled !== disabled) this.previewButton.disabled = disabled;
    const badge = state.hasCore ? `谐振 T2 ${state.t2Cost} SP` : '实验手册';
    if (this.coreStatus.textContent !== badge) this.coreStatus.textContent = badge;
    this.coreStatus.classList.toggle('resonant',state.hasCore);
    this.hitVeil.style.opacity = String(state.hitFlash);
    this.hpRowEl.classList.toggle('hurt', state.hitFlash > .08);

    // Locomotion badge
    const loco = state.locomotion === 'defeated' ? (state.hp > 0 ? '预览 · G' : '倒地')
      : movement[state.locomotion];
    if (this.locoEl.textContent !== loco) this.locoEl.textContent = loco;

    this.chargeCircleEl.parentElement!.parentElement!.classList.toggle('aiming', state.aiming || state.chargeRatio > 0);
    this.chargeCircleEl.classList.toggle('ready', state.highArtReady);
    // Charge Ring SVG
    const circ = 138.2;
    this.chargeCircleEl.style.strokeDashoffset = String(state.highArtReady ? 0 : circ * (1 - state.chargeRatio));

    const affordable = state.sp[state.phase] >= state.castCost;
    this.castTag.hidden = !state.aiming || (!state.castLabel && affordable);
    if (!this.castTag.hidden) {
      const tag = !state.castCost ? state.castLabel : affordable ? `${state.castLabel} · ${state.castCost} SP` : `技力不足 · ${state.castCost} SP`;
      if (this.castTag.textContent !== tag) this.castTag.textContent = tag;
      this.castTag.classList.toggle('low', !affordable);
    }

    let targetVisible = false;
    if (state.lockPoint && state.hp > 0) {
      const at = this.marker.copy(state.lockPoint);
      at.y += 1.24;
      at.project(camera);
      if (at.z > -1 && at.z < 1 && Math.abs(at.x) < .97 && Math.abs(at.y) < .96) {
        this.focusPin.style.left = `${(at.x+1)*50}%`;
        this.focusPin.style.top = `${(1-at.y)*50}%`;
        this.focusPin.style.setProperty('--hp', String(state.targetHealth));
        targetVisible = true;
      }
    }

    this.focusPin.hidden = !targetVisible;
    const banner = actionHint(state,inDuel);
    this.lockBannerEl.classList.toggle('down', state.hp === 0);
    this.lockBannerEl.classList.toggle('on', !!banner);
    if (this.lockBannerEl.textContent !== banner) this.lockBannerEl.textContent = banner;

    // Tactical Reflex overlay
    this.reflexEl.classList.toggle('on', state.tacticalReflexTimer > 0);

    // Compass projection
    this.renderCompass(state.position, state.yawDeg, landmarks, state.hasCore, tracking);

    // Update toast timers
    for (let i = this.toasts.length - 1; i >= 0; i--) {
      this.toasts[i].life -= dt;
      if (this.toasts[i].life <= 0) {
        this.toasts[i].el.remove();
        this.toasts.splice(i, 1);
      }
    }

    // Project floating 3D damage/momentum popups
    for (let i = this.floatingLabels.length - 1; i >= 0; i--) {
      const fl = this.floatingLabels[i];
      fl.life -= dt;
      fl.worldPos.y += 1.4 * dt;
      const proj = fl.worldPos.clone().project(camera);
      if (proj.z < 1) {
        const sx = (proj.x * 0.5 + 0.5) * window.innerWidth;
        const sy = (-proj.y * 0.5 + 0.5) * window.innerHeight;
        fl.el.style.left = `${sx}px`;
        fl.el.style.top = `${sy}px`;
        fl.el.style.opacity = `${Math.max(0, fl.life / 0.9)}`;
      }
      if (fl.life <= 0) {
        fl.el.remove();
        this.floatingLabels.splice(i, 1);
      }
    }
  }

  private readonly marks = new Map<string, HTMLDivElement>();

  private renderCompass(playerPos: THREE.Vector3, yawDeg: number, landmarks: CompassLandmark[], collected: boolean, tracking?: CompassLandmark): void {
    const width = this.compassWidth;
    if (width <= 88) return;
    const heading = bearings[Math.round(yawDeg/45) % 8] + ' ' + String(Math.round(yawDeg) % 360).padStart(3,'0')+'°';
    if (this.heading.textContent !== heading) this.heading.textContent = heading;
    const ticks = this.ticks;
    const step = (width - 88) / 28;
    ticks.style.setProperty('--step',step + 'px');
    ticks.style.backgroundPositionX = `calc(50% + ${step * (.5 - yawDeg % 5 / 5)}px)`;
    const project = (bearing: number) => compassX(bearing,yawDeg,width);
    const mark = (key: string, x: number, label: string, top: number, color?: string) => {
      let el = this.marks.get(key);
      if (!el) {
        el = document.createElement('div');
        el.className = 'wa-compass-mark' + (color ? '' : ' cardinal');
        if (color) {
          const dot = document.createElement('i');
          dot.className = 'wa-compass-dot';
          dot.style.background = color;
          el.appendChild(dot);
        }
        el.appendChild(document.createElement('span'));
        this.compassStripEl.appendChild(el);
        this.marks.set(key, el);
      }
      el.hidden = x < 0 || x > 100;
      if (el.hidden) return;
      el.style.left = x + '%';
      el.style.top = top + 'px';
      if (el.lastElementChild!.textContent !== label) el.lastElementChild!.textContent = label;
    };
    bearings.forEach((label, i) => {
      const x = project(i * 45);
      mark(label, Math.abs(x - 50) * width < 4600 ? -1 : x, label, 0);
    });

    // Two label lanes for shared bearings (notably SKY and Z-01 at spawn).
    const occupied: number[][] = [[], []];
    // Reserve the first available lane for the chosen objective. Leave authored world markers intact.
    for (const lm of tracking ? [tracking,...landmarks] : landmarks) {
      if (tracking && tracking!==lm && tracking.id===lm.id) continue;
      const reading = readLandmark(lm,playerPos,yawDeg,lm!==tracking && collected);
      if (!reading) {
        const previous = this.marks.get(lm.id);
        if (previous) previous.hidden = true;
        continue;
      }
      const x = project(reading.bearing);
      const lane = compassLane(occupied,x,width);
      mark(lm.id, lane < 0 ? -1 : x, reading.label, 25 + lane * 15, lm.color);
      const node = this.marks.get(lm.id)!;
      node.classList.toggle('tracked',lm===tracking);
      const dot = node.firstElementChild as HTMLElement;
      if (dot.dataset.color!==lm.color) {
        dot.dataset.color=lm.color;
        dot.style.background=lm.color;
      }
    }
  }
}
