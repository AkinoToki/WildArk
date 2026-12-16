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

  public onStartClick?: () => void;
  public onSelectPhaseFromWheel?: (phase: PhaseId) => void;
  public onTimeModeChange?: (mode: TimeOfDayMode) => void;
  public onToggleGiIbl?: () => boolean;
  public onToggleMute?: () => boolean;

  constructor(container: HTMLElement) {
    this.root = container;
    this.mountDom();
  }

  private mountDom(): void {
    const hudWrap = document.createElement('div');
    hudWrap.innerHTML = `
      <div class="wa-title" id="wa-title">
        <div class="wa-card wa-title-panel">
          <div class="wa-badge-row">
            <span class="wa-tag">RHODES ISLAND // PRTS</span>
            <span class="wa-tag cyan">FREE FAN PROTOTYPE</span>
            <span class="wa-tag yellow">GI + WATER + SANDBOX</span>
          </div>
          <div class="wa-logo">WILDARK</div>
          <p class="wa-subtitle">
            明日方舟同人 3D 物理沙盒预演 Demo —— 融合 PMREM 全局光照、GLSL 可交互涟漪湖泊、阵风高原草坡与三时段（晴昼/黄昏/星夜）平滑演算，自由实验四相源石技艺。
          </p>
          <div class="wa-phase-strip">
            ${PHASE_ORDER.map((id) => {
              const p = PHASE_CONFIGS[id];
              return `<div class="wa-phase-pill" style="border-top: 5px solid ${p.colorHex}">
                <strong>${p.slot}. ${p.name}</strong>
                <span>${p.enName}</span>
              </div>`;
            }).join('')}
          </div>
          <button class="wa-deploy-btn" id="wa-deploy-btn">▶ CLICK TO DEPLOY · 点击进入沙盒演练</button>
          <div class="wa-disclaimer">
            * 非盈利免费同人学习原型（Three.js + Rapier3D WASM · Unity 同构四层架构）
          </div>
        </div>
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
          <button class="wa-env-btn active" data-time="day">晴昼</button>
          <button class="wa-env-btn" data-time="dusk">黄昏</button>
          <button class="wa-env-btn" data-time="night">星夜</button>
          <button class="wa-env-btn" id="wa-gi-btn" title="切换 PMREM 高画质环境反射（独立显卡推荐）">GI+</button>
          <button class="wa-env-btn" id="wa-mute-btn" title="音效开关 [M]">🔊</button>
        </div>

        <div class="wa-card wa-status">
          <div class="wa-op-header">
            <span>OP // PRISM-01</span>
            <span id="wa-loco" style="color:#0284c7">GROUNDED</span>
          </div>
          <div class="wa-hp-row" id="wa-hp-row"></div>
          <div class="wa-meta-row">
            <span>PRTS 物理反应发现</span>
            <span id="wa-combos">0 / 10</span>
          </div>
        </div>

        <div class="wa-reticle">
          <svg class="wa-charge-svg" viewBox="0 0 56 56">
            <circle cx="28" cy="28" r="22" fill="none" stroke="rgba(20,23,31,0.22)" stroke-width="4" />
            <circle id="wa-charge-circle" cx="28" cy="28" r="22" fill="none" stroke="var(--phase-color)" stroke-width="4.5" stroke-dasharray="138.2" stroke-dashoffset="138.2" />
          </svg>
          <div class="wa-reticle-dot"></div>
        </div>
        <div class="wa-lock-banner" id="wa-lock-banner"></div>

        <div class="wa-feed" id="wa-feed"></div>

        <div class="wa-card wa-hints" id="wa-hints">
          <div class="wa-hints-title">
            <span>PRTS 操控速查</span>
            <span>[H] 隐藏</span>
          </div>
          <div class="wa-hint-row"><span>移动 / 冲刺</span><span class="wa-kbd">WASD / Shift</span></div>
          <div class="wa-hint-row"><span>跳跃 / 空中滑翔</span><span class="wa-kbd">Space</span></div>
          <div class="wa-hint-row"><span>挥杖 / 长按旋风斩</span><span class="wa-kbd">LMB</span></div>
          <div class="wa-hint-row"><span>瞄准点涂 (T1)</span><span class="wa-kbd">RMB + 点LMB</span></div>
          <div class="wa-hint-row"><span>瞄准蓄力高阶 (T2)</span><span class="wa-kbd">RMB + 满环LMB</span></div>
          <div class="wa-hint-row"><span>切换四相 / 轮盘</span><span class="wa-kbd">1-4 / E / Tab</span></div>
          <div class="wa-hint-row"><span>锁定 / 完美闪避</span><span class="wa-kbd">Q / Space</span></div>
          <div class="wa-hint-row"><span>反重力御杖飞行</span><span class="wa-kbd">R</span></div>
          <div class="wa-hint-row"><span>昼夜切换 / 音效</span><span class="wa-kbd">T / M</span></div>
          <div class="wa-hint-row"><span>藤梯松手 / 重置场</span><span class="wa-kbd">C / Backspace</span></div>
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
    this.lockBannerEl = hudWrap.querySelector('#wa-lock-banner')!;
    this.feedEl = hudWrap.querySelector('#wa-feed')!;
    this.hintsEl = hudWrap.querySelector('#wa-hints')!;
    this.wheelEl = hudWrap.querySelector('#wa-wheel')!;
    this.reflexEl = hudWrap.querySelector('#wa-reflex')!;
    this.relockEl = hudWrap.querySelector('#wa-relock')!;
    this.giBtn = hudWrap.querySelector('#wa-gi-btn')!;
    this.muteBtn = hudWrap.querySelector('#wa-mute-btn')!;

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
    });

    this.muteBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const enabled = this.onToggleMute?.() ?? true;
      this.setMuteVisual(!enabled);
    });

    const deployBtn = hudWrap.querySelector('#wa-deploy-btn')!;
    deployBtn.addEventListener('click', () => {
      this.hideTitle();
      this.onStartClick?.();
    });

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
    }
  }

  public setMuteVisual(muted: boolean): void {
    this.muteBtn.classList.toggle('muted', muted);
    this.muteBtn.textContent = muted ? '🔇' : '🔊';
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

  public pushLog(msg: string, phase?: PhaseId, comboId?: string): void {
    if (comboId && !this.discoveredCombos.has(comboId)) {
      this.discoveredCombos.add(comboId);
      this.comboCountEl.textContent = `${this.discoveredCombos.size} / 10`;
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

    // Locomotion badge
    const locoMap: Record<PlayerHudState['locomotion'], string> = {
      grounded: 'GROUNDED',
      airborne: 'AIRBORNE',
      gliding: 'GLIDING · 滑翔',
      climbing: 'CLIMBING · 攀藤',
      riding: 'SKIMMER · 御杖飞行',
      dodging: 'DODGE',
    };
    this.locoEl.textContent = locoMap[state.locomotion];

    // SP Jars
    for (const id of PHASE_ORDER) {
      const entry = this.paletteEls.get(id)!;
      const val = Math.round(state.sp[id]);
      entry.fill.style.height = `${val}%`;
      entry.pct.textContent = `${val}%`;
      entry.card.classList.toggle('active', id === state.phase);
    }

    // Charge Ring SVG
    const circ = 138.2;
    this.chargeCircleEl.style.strokeDashoffset = `${circ * (1 - state.chargeRatio)}`;

    // Lock-on or pending tether prompt
    if (state.pendingTetherLabel) {
      this.lockBannerEl.textContent = `藤索锚点: ${state.pendingTetherLabel} → 瞄准第二物体按 T2`;
      this.lockBannerEl.classList.add('on');
    } else if (state.lockedTargetLabel) {
      this.lockBannerEl.textContent = `LOCKED // ${state.lockedTargetLabel} [Space 闪避]`;
      this.lockBannerEl.classList.add('on');
    } else {
      this.lockBannerEl.classList.remove('on');
    }

    // Tactical Reflex overlay
    this.reflexEl.classList.toggle('on', state.tacticalReflexTimer > 0);

    // Compass projection
    this.renderCompass(state.position, state.yawDeg, landmarks);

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

  private renderCompass(playerPos: THREE.Vector3, yawDeg: number, landmarks: CompassLandmark[]): void {
    const stripW = 500;
    const fovDeg = 140;
    let html = '';

    // Cardinal bearings along bottom row so they never overlap zone markers
    const cardinals: [string, number][] = [
      ['N', 0],
      ['NE', 45],
      ['E', 90],
      ['SE', 135],
      ['S', 180],
      ['SW', 225],
      ['W', 270],
      ['NW', 315],
    ];
    for (const [label, deg] of cardinals) {
      let diff = ((deg - yawDeg + 540) % 360) - 180;
      if (Math.abs(diff) <= fovDeg / 2) {
        const x = stripW / 2 + (diff / fovDeg) * stripW;
        html += `<div class="wa-compass-mark" style="left:${x.toFixed(1)}px;color:#64748b;top:auto;bottom:2px;font-size:9px;opacity:0.75">${label}</div>`;
      }
    }

    // Zone Landmarks
    for (const lm of landmarks) {
      const dx = lm.position.x - playerPos.x;
      const dz = lm.position.z - playerPos.z;
      const dist = Math.round(Math.hypot(dx, dz));
      const bearing = ((Math.atan2(dx, -dz) * 180) / Math.PI + 360) % 360;
      const diff = ((bearing - yawDeg + 540) % 360) - 180;
      if (Math.abs(diff) <= fovDeg / 2) {
        const x = stripW / 2 + (diff / fovDeg) * stripW;
        html += `<div class="wa-compass-mark" style="left:${x.toFixed(1)}px">
          <div class="wa-compass-dot" style="background:${lm.color}"></div>
          <span>${lm.shortCode} ${dist}m</span>
        </div>`;
      }
    }

    this.compassStripEl.innerHTML = html;
  }
}
