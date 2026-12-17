import { Vista } from './Vista';
import { readLandmark } from './Compass';
import * as THREE from 'three';
import { PHASE_CONFIGS, PHASE_ORDER } from '../arts/EnergyCircuit';
import type { PhaseId } from '../arts/types';
import type { PlayerHudState } from '../player/PlayerController';
import type { CompassLandmark } from '../sandbox/SandboxArena';
import type { TimeOfDayMode } from '../visuals/AtmosphereController';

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
  private paletteEls = new Map<PhaseId, { card: HTMLDivElement; fill: HTMLDivElement; pct: HTMLSpanElement }>();
  private chargeCircleEl!: SVGCircleElement;
  private castTag!: HTMLSpanElement;
  private focusPin!: HTMLDivElement;
  private hitVeil!: HTMLDivElement;
  private coreStatus!: HTMLSpanElement;
  private readonly marker = new THREE.Vector3();
  private lockBannerEl!: HTMLDivElement;
  private feedEl!: HTMLDivElement;
  private hintsEl!: HTMLDivElement;
  private wheelEl!: HTMLDivElement;
  private wheelItems = new Map<PhaseId, HTMLDivElement>();
  private reflexEl!: HTMLDivElement;
  private relockEl!: HTMLDivElement;
  private timeBtns = new Map<TimeOfDayMode, HTMLButtonElement>();
  private giBtn!: HTMLButtonElement;
  private muteBtn!: HTMLButtonElement;

  public discoveredCombos = new Set<string>();
  private floatingLabels: FloatingLabel[] = [];
  private toasts: { el: HTMLDivElement; life: number }[] = [];

  readonly vista: Vista;
  public onCloudDetail?: (fine: boolean) => void;
  public onPreviewDefeat?: () => void;
  private previewButton!: HTMLButtonElement;
  public onStartClick?: (destination: 'lake' | 'field' | 'astra') => void;
  public onSelectPhaseFromWheel?: (phase: PhaseId) => void;
  public onTimeModeChange?: (mode: TimeOfDayMode) => void;
  public onToggleGiIbl?: () => boolean;
  public onToggleMute?: () => boolean;

  constructor(container: HTMLElement) {
    this.root = container;
    this.mountDom();
    this.vista = new Vista(container);
  }

  private mountDom(): void {
    const hudWrap = document.createElement('div');
    hudWrap.innerHTML = `
      <div class="wa-title" id="wa-title">
        <div class="wa-station">
          <svg width="38" height="32" viewBox="0 0 38 32" aria-hidden="true">
            <path fill="currentColor" d="M0 30 14 4l4 7L8 30zm11 0L26 2l12 28h-8l-5-13-7 13z"/>
            <path fill="#facc15" d="M21 30l4-7 3 7z"/>
          </svg>
          <span>PRTS <b>/</b> FIELD LAB</span>
        </div>
        <div class="wa-title-panel">
          <div class="wa-kicker">泰拉高原　/　旧城遗址</div>
          <h1 class="wa-logo">WILD<span>ARK</span></h1>
          <div class="wa-destinations">
          <button class="wa-deploy-btn" id="wa-deploy-btn" disabled>正在载入干员 <span>LOADING</span>
            <svg width="25" height="16" viewBox="0 0 25 16" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true">
              <path d="M0 8h22m-7-7 7 7-7 7"/>
            </svg>
          </button>
          <button class="wa-deploy-btn wa-lake-btn" id="wa-lake-btn" disabled>
            <svg width="20" height="22" viewBox="0 0 20 22" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
              <path d="M10 1v3M5 8l5-4 5 4H5Zm2 1-1 7m7-7 1 7M2 18l4-1 4 1 4-1 4 1M1 12l3-1m12 0 3 1"/>
            </svg>
            寒湖复航 <span>Z-02</span>
          </button>
          <button class="wa-deploy-btn wa-astra-btn" id="wa-astra-btn" disabled>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M12 0 15 9 24 12 15 15 12 24 9 15 0 12 9 9Z"/>
              <path d="M20 0 21 3 24 4 21 5 20 8 19 5 16 4 19 3Z"/>
            </svg>
            首领挑战 <span>ASTRA</span>
          </button>
          </div>
          <div class="wa-disclaimer">明日方舟非官方同人作品　·　免费非营利</div>
        </div>
        <div class="wa-shortcuts"><span><kbd>T</kbd> 时段　 <kbd>Y</kbd> 天气　 <kbd>H</kbd> 操作　 </span><button id="wa-vista"><kbd>P</kbd> 观景</button></div>
        <nav aria-label="观景">
          <button aria-label="上一景">←</button><b aria-live="polite"></b><button aria-label="下一景">→</button>
          <button title="轻点画面恢复">净屏</button><button>V 纯景</button><button>Esc 返回</button>
        </nav>
      </div>

      <div class="wa-reflex" id="wa-reflex">
        <div class="wa-reflex-tag">TACTICAL REFLEX // 神经加速 0.25×</div>
      </div>

      <div class="wa-hud" id="wa-hud">
        <div class="wa-card wa-compass">
          <div class="wa-compass-caret"></div>
          <div class="wa-compass-strip" id="wa-compass-strip"></div>
        </div>

        <div class="wa-env-bar">
          <button class="wa-env-btn active" data-time="day">白昼</button>
          <button class="wa-env-btn" data-time="dusk">黄昏</button>
          <button class="wa-env-btn" data-time="night">星夜</button>
          <button class="wa-env-btn" id="wa-gi-btn" aria-pressed="false" title="湖面实时倒影、环境反射、体积光与柔光（独立显卡推荐）">GI+</button>
          <button class="wa-env-btn" id="wa-fx" aria-expanded="false" aria-controls="wa-fx-panel" title="云层、战斗特效与镜头动效" aria-label="云层、战斗特效与镜头动效">FX</button>
          <div class="wa-fx-panel" id="wa-fx-panel" hidden>
            <label>特效密度<select id="wa-density"><option value="1">精细</option><option value="0">轻量</option></select></label>
            <label>云层细节<select id="wa-cloud-detail"><option value="1">精细</option><option value="0">轻量</option></select></label>
            <label>镜头动效<select id="wa-motion"><option value="1">标准</option><option value="0.4">轻微</option><option value="0">关闭</option></select></label>
            <button type="button" id="wa-preview-defeat" hidden>预览倒地动作</button>
          </div>
          <button class="wa-env-btn" id="wa-mute-btn" title="音效开关 [M]"></button>
        </div>

        <div class="wa-card wa-status">
          <div class="wa-op-header">
            <span>OP // PRISM-01</span>
            <span id="wa-loco" style="color:#0284c7">GROUNDED</span>
          </div>
          <div class="wa-hp-row" id="wa-hp-row"></div>
          <div class="wa-meta-row">
            <span id="wa-core-status">PRTS 物理反应发现</span>
            <span id="wa-combos">0 项</span>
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

        <div class="wa-card wa-hints hidden" id="wa-hints">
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
          <div class="wa-hint-row"><span>实验手册</span><span class="wa-kbd">J</span></div>
          <div class="wa-hint-row"><span>再战 / 重置全图</span><span class="wa-kbd">N / Backspace</span></div>
          <div class="wa-field-tip">瞄准时点按左键施放 T1，蓄满后松开施放 T2。<br>1 熔燃　2 凝霜　3 重力　4 生息</div>
        </div>

        <div class="wa-palette" id="wa-palette"></div>
      </div>

      <div class="wa-wheel" id="wa-wheel">
        <div class="wa-wheel-grid" id="wa-wheel-grid"></div>
      </div>

      <div class="wa-card wa-relock" id="wa-relock">点击画面锁定视角 · 按 Esc 释放鼠标</div>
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
    this.wheelEl = hudWrap.querySelector('#wa-wheel')!;
    this.reflexEl = hudWrap.querySelector('#wa-reflex')!;
    this.relockEl = hudWrap.querySelector('#wa-relock')!;
    this.giBtn = hudWrap.querySelector('#wa-gi-btn')!;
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

    this.giBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const enabled = this.onToggleGiIbl?.() ?? false;
      this.giBtn.classList.toggle('active', enabled);
      this.giBtn.setAttribute('aria-pressed', String(enabled));
    });

    this.setMuteVisual(false);
    this.setTimeModeVisual('day');
    this.muteBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const enabled = this.onToggleMute?.() ?? true;
      this.setMuteVisual(!enabled);
    });

    for (const id of ['wa-deploy-btn', 'wa-lake-btn', 'wa-astra-btn']) {
      hudWrap.querySelector('#'+id)!.addEventListener('click', () => {
        this.hideTitle();
        this.previewButton.hidden = !this.hasClip;
        this.onStartClick?.(id === 'wa-astra-btn' ? 'astra' : id === 'wa-lake-btn' ? 'lake' : 'field');
      });
    }

    // Build 4 SP jars
    const paletteEl = hudWrap.querySelector('#wa-palette')!;
    const wheelGrid = hudWrap.querySelector('#wa-wheel-grid')!;

    for (const id of PHASE_ORDER) {
      const cfg = PHASE_CONFIGS[id];
      const jar = document.createElement('div');
      jar.className = 'wa-jar';
      jar.innerHTML = `
        <div class="wa-jar-top">
          <span>[${cfg.slot}]</span>
          <span class="wa-jar-pct">100%</span>
        </div>
        <div class="wa-jar-bar-bg">
          <div class="wa-jar-fill" style="height:100%; background:${cfg.colorHex}"></div>
        </div>
        <div class="wa-jar-name">${cfg.name}</div>
      `;
      paletteEl.appendChild(jar);
      this.paletteEls.set(id, {
        card: jar,
        fill: jar.querySelector('.wa-jar-fill')!,
        pct: jar.querySelector('.wa-jar-pct')!,
      });

      const wItem = document.createElement('div');
      wItem.className = 'wa-card wa-wheel-item';
      wItem.style.borderTop = `6px solid ${cfg.colorHex}`;
      wItem.innerHTML = `
        <div style="font-family:var(--font-mono);font-size:11px;font-weight:800;color:#475569">${cfg.code} · KEY ${cfg.slot}</div>
        <div style="font-size:18px;font-weight:900;margin:2px 0 6px">${cfg.name} ${cfg.enName}</div>
        <div style="font-size:12px;color:#334155;line-height:1.4">
          <b>T1 点涂:</b> ${cfg.t1.desc ?? ''}<br/>
          <b>T2 蓄力:</b> ${cfg.t2.desc ?? ''}
        </div>
      `;
      wItem.addEventListener('click', () => {
        this.onSelectPhaseFromWheel?.(id);
      });
      wheelGrid.appendChild(wItem);
      this.wheelItems.set(id, wItem);
    }
  }

  public hideTitle(): void {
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

  public setupFeedback(apply: (high: boolean, motion: number) => void): void {
    const button = this.root.querySelector<HTMLButtonElement>('#wa-fx')!;
    const panel = this.root.querySelector<HTMLElement>('#wa-fx-panel')!;
    const density = this.root.querySelector<HTMLSelectElement>('#wa-density')!;
    const motion = this.root.querySelector<HTMLSelectElement>('#wa-motion')!;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) motion.value = '0';
    if (navigator.hardwareConcurrency <= 4) density.value = '0';
    const toggle = (open: boolean) => {
      button.setAttribute('aria-expanded', String(open));
      button.classList.toggle('active', open);
      panel.hidden = !open;
    };
    const refresh = () => apply(density.value === '1', Number(motion.value));
    button.addEventListener('click', () => toggle(panel.hidden));
    const clouds = panel.querySelector<HTMLSelectElement>('#wa-cloud-detail')!;
    panel.addEventListener('change', e => {
      if (e.target === clouds) this.onCloudDetail?.(clouds.value === '1');
      else refresh();
    });
    document.addEventListener('pointerdown', e => {
      if (!panel.hidden && e.target !== button && !panel.contains(e.target as Node)) toggle(false);
    });
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape' && !panel.hidden) toggle(false);
    });
    refresh();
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
    this.wheelEl.classList.toggle('open', open);
    for (const [id, el] of this.wheelItems) {
      el.classList.toggle('active', id === activePhase);
    }
  }

  public setRelockPrompt(visible: boolean): void {
    this.relockEl.classList.toggle('on', visible && !this.isTitleVisible());
  }

  public clearTransient(): void {
    for (const entry of this.toasts) entry.el.remove();
    for (const entry of this.floatingLabels) entry.el.remove();
    this.toasts.length = this.floatingLabels.length = 0;
  }

  public pushLog(msg: string, phase?: PhaseId, comboId?: string): void {
    if (comboId && !this.discoveredCombos.has(comboId)) {
      this.discoveredCombos.add(comboId);
      this.comboCountEl.textContent = `${this.discoveredCombos.size} 项`;
    }
    const el = document.createElement('div');
    el.className = 'wa-card wa-toast';
    const color = phase ? PHASE_CONFIGS[phase].colorHex : '#0ea5e9';
    el.style.borderLeftColor = color;
    el.textContent = comboId ? `★ ${msg}` : msg;
    this.feedEl.appendChild(el);
    this.toasts.push({ el, life: 4.2 });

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
    const button = this.titleEl.querySelector<HTMLButtonElement>('#wa-deploy-btn')!;
    button.firstChild!.textContent = '进入沙盒演练 ';
    button.querySelector('span')!.textContent = 'DEPLOY';
    button.disabled = false;
    this.titleEl.querySelector<HTMLButtonElement>('#wa-lake-btn')!.disabled = false;
    this.titleEl.querySelector<HTMLButtonElement>('#wa-astra-btn')!.disabled = false;
    this.previewButton.hidden = !hasClip || this.isTitleVisible();
  }

  public update(
    dt: number,
    state: PlayerHudState,
    landmarks: CompassLandmark[],
    camera: THREE.PerspectiveCamera
  ): void {
    const phaseCfg = PHASE_CONFIGS[state.phase];
    document.documentElement.style.setProperty('--phase-color', phaseCfg.colorHex);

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
    const badge = state.hasCore ? `◆ 谐振 · T2 ${state.t2Cost} SP　反应` : 'PRTS 物理反应发现';
    if (this.coreStatus.textContent !== badge) this.coreStatus.textContent = badge;
    this.coreStatus.classList.toggle('resonant',state.hasCore);
    this.hitVeil.style.opacity = String(state.hitFlash);
    this.hpRowEl.classList.toggle('hurt', state.hitFlash > .08);

    // Locomotion badge
    const locoMap: Record<PlayerHudState['locomotion'], string> = {
      grounded: 'GROUNDED',
      crouching: 'CROUCH · 蹲行',
      rolling: 'ROLL · 翻滚',
      airborne: 'AIRBORNE',
      gliding: 'GLIDING · 滑翔',
      climbing: 'CLIMB · 攀爬',
      riding: 'SKIMMER · 御杖飞行',
      dodging: 'DODGE',
      defeated: state.hp > 0 ? 'PREVIEW · FX 退出' : 'DEFEATED · Backspace 重置',
    };
    const loco = locoMap[state.locomotion];
    if (this.locoEl.textContent !== loco) this.locoEl.textContent = loco;

    // SP Jars
    for (const id of PHASE_ORDER) {
      const entry = this.paletteEls.get(id)!;
      const val = Math.round(state.sp[id]);
      entry.fill.style.height = `${val}%`;
      if (entry.pct.textContent !== `${val}%`) entry.pct.textContent = `${val}%`;
      entry.card.classList.toggle('active', id === state.phase);
    }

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

    this.focusPin.hidden = true;
    if (state.lockPoint && state.hp > 0) {
      const at = this.marker.copy(state.lockPoint);
      at.y += 1.24;
      at.project(camera);
      if (at.z > -1 && at.z < 1 && Math.abs(at.x) < .97 && Math.abs(at.y) < .96) {
        this.focusPin.style.left = `${(at.x+1)*50}%`;
        this.focusPin.style.top = `${(1-at.y)*50}%`;
        this.focusPin.style.setProperty('--hp', String(state.targetHealth));
        this.focusPin.hidden = false;
      }
    }

    // Lock-on or pending tether prompt
    this.lockBannerEl.classList.toggle('climbing', state.locomotion === 'climbing');
    this.lockBannerEl.classList.toggle('down', state.hp === 0);
    if (state.hp === 0) {
      this.lockBannerEl.textContent = '演练中断　Backspace 重置全图';
      this.lockBannerEl.classList.add('on');
    } else if (state.locomotion === 'climbing') {
      this.lockBannerEl.textContent = 'W S 上下　A D 横移　Space 蹬跳　C 松手';
      this.lockBannerEl.classList.add('on');
    } else if (state.pendingTetherLabel) {
      this.lockBannerEl.textContent = `已锚定 ${state.pendingTetherLabel}　对第二个物体蓄力施术`;
      this.lockBannerEl.classList.add('on');
    } else if (state.lockedTargetLabel) {
      this.lockBannerEl.textContent = `${state.lockedTargetLabel}　Space 闪避　Q 解除`;
      this.lockBannerEl.classList.add('on');
    } else {
      this.lockBannerEl.classList.remove('on');
    }

    // Tactical Reflex overlay
    this.reflexEl.classList.toggle('on', state.tacticalReflexTimer > 0);

    // Compass projection
    this.renderCompass(state.position, state.yawDeg, landmarks, state.hasCore);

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

  private renderCompass(playerPos: THREE.Vector3, yawDeg: number, landmarks: CompassLandmark[], collected: boolean): void {
    const width = Math.max(this.compassStripEl.clientWidth, 1);
    const project = (bearing: number) => {
      const diff = THREE.MathUtils.euclideanModulo(bearing - yawDeg + 180, 360) - 180;
      return Math.abs(diff) > 70 ? -1 : 50 + diff * (100 - 7700 / width) / 140;
    };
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
    ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'].forEach((label, i) => {
      mark(label, project(i * 45), label, 33);
    });

    // Two label lanes for shared bearings (notably SKY and Z-01 at spawn).
    const occupied: number[][] = [[], []];
    const spacing = 100 * 74 / width;
    for (const lm of landmarks) {
      const reading = readLandmark(lm,playerPos,yawDeg,collected);
      if (!reading) {
        const previous = this.marks.get(lm.id);
        if (previous) previous.hidden = true;
        continue;
      }
      const x = project(reading.bearing);
      const lane = occupied.findIndex(row => row.every(other => Math.abs(other - x) >= spacing));
      if (lane >= 0 && x >= 0 && x <= 100) occupied[lane].push(x);
      mark(lm.id, lane < 0 ? -1 : x, reading.label, 4 + lane * 14, lm.color);
    }
  }
}
