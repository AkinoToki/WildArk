import { countInInventory } from '../sim/inventory';
import { ITEM_BY_ID, RECIPE_BY_ID, WORLD_CONFIG } from '../sim/types';
import type { RecoveryController, RecoveryInteractable } from '../world/RecoveryController';
import './recovery.css';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function setText(el: Element, text: string): void {
  if (el.textContent !== text) el.textContent = text;
}

/**
 * PRTS-styled S1 Recovery HUD:
 * 1. Contextual F interaction prompt (shares exact candidate with RecoveryController)
 * 2. Live read-only monitor strip (battery, bench WIP, water flow, bag summary)
 * 3. Interactive Composite Service Bench & Yard Control Modal using a stable DOM
 *    (never tears down buttons on 100ms ticks, so mouse/touch clicks always register).
 */
export class RecoveryHud {
  private readonly cue = document.createElement('div');
  private readonly monitor = document.createElement('aside');
  private readonly dialog = document.createElement('dialog');
  private readonly bodyEl = document.createElement('div');
  private lastMonitorKey = '';

  // Stable dialog DOM references (created once, updated in place)
  private benchStatusEl!: HTMLElement;
  private benchProgressFillEl!: HTMLElement;
  private benchQueueEl!: HTMLElement;
  private benchTrayEl!: HTMLElement;
  private btnQueueMissing!: HTMLButtonElement;
  private btnCollectOutput!: HTMLButtonElement;
  private btnTogglePause!: HTMLButtonElement;

  private bagTitleEl!: HTMLElement;
  private bagSlotEls: { root: HTMLElement; name: HTMLElement; qty: HTMLElement }[] = [];
  private btnCollectBox!: HTMLButtonElement;

  private batLineEl!: HTMLElement;
  private waterLineEl!: HTMLElement;
  private pumpLineEl!: HTMLElement;
  private btnCrank!: HTMLButtonElement;
  private btnToggleBattery!: HTMLButtonElement;
  private btnInstallKits!: HTMLButtonElement;
  private btnToggleValve!: HTMLButtonElement;
  private btnTogglePump!: HTMLButtonElement;
  private btnTogglePipe!: HTMLButtonElement;
  private rewardBannerEl!: HTMLElement;

  private saveWarnEl!: HTMLElement;
  private ioBox!: HTMLTextAreaElement;
  private ioMsgEl!: HTMLElement;

  // S2 Factory stable DOM refs
  private facDiagEl!: HTMLElement;
  private facMetricsEl!: HTMLElement;
  private facBuffersEl!: HTMLElement;
  private btnFacDeploy!: HTMLButtonElement;
  private btnFacBrick!: HTMLButtonElement;
  private btnFacPower!: HTMLButtonElement;
  private btnFacSeam!: HTMLButtonElement;
  private btnFacCollect!: HTMLButtonElement;
  private btnFacBlueprint!: HTMLButtonElement;

  public onToggle?: (open: boolean) => void;

  constructor(
    app: HTMLElement,
    private readonly controller: RecoveryController
  ) {
    const hud = app.querySelector('#wa-hud')!;

    this.cue.className = 'wa-rec-cue';
    this.cue.hidden = true;
    this.cue.setAttribute('role', 'status');
    this.cue.innerHTML = '<b></b><small></small>';

    this.monitor.className = 'wa-rec-monitor';
    this.monitor.hidden = true;
    this.monitor.setAttribute('aria-live', 'polite');

    hud.append(this.cue, this.monitor);

    this.dialog.className = 'wa-rec-bench';
    this.dialog.setAttribute('aria-labelledby', 'wa-rec-bench-title');
    this.dialog.innerHTML = `
      <header class="wa-rec-bench-head">
        <div>
          <small>PRTS / RECOVERY YARD · 07 SERVICE · S1 + S2</small>
          <h2 id="wa-rec-bench-title">复合检修台 · 水泵与 S2 自动化产线</h2>
        </div>
        <button type="button" data-action="close">返回游戏 [Esc]</button>
      </header>
    `;
    this.bodyEl.className = 'wa-rec-bench-body';
    this.buildStaticDialogBody();
    this.dialog.append(this.bodyEl);
    app.append(this.dialog);

    // Handle dialog actions before stopping propagation to the canvas/document
    this.dialog.addEventListener('click', (e) => {
      e.stopPropagation();
      if (e.target === this.dialog) {
        this.close();
        return;
      }
      const btn = (e.target as Element).closest<HTMLButtonElement>('button[data-action]');
      if (!btn || btn.disabled) return;
      this.handleAction(btn.dataset.action!, btn.dataset.recipe);
    });
    for (const type of ['pointerdown', 'pointerup', 'mousedown', 'mouseup']) {
      this.dialog.addEventListener(type, (e) => e.stopPropagation());
    }
    this.dialog.addEventListener('keydown', (e) => {
      if (e.code === 'Tab') e.stopPropagation();
    });
    this.dialog.addEventListener('cancel', (e) => {
      e.preventDefault();
      this.close();
    });
  }

  private buildStaticDialogBody(): void {
    const s = this.controller.state;
    const slotCount = Math.max(8, s.bag.maxSlots);
    const slotsHtml = Array.from({ length: slotCount }, () =>
      '<div class="wa-rec-slot"><b></b><span></span></div>'
    ).join('');

    this.bodyEl.innerHTML = `
      <div>
        <div class="wa-rec-card">
          <h3>复合检修台 · 串行作业（实时运转中）</h3>
          <div class="wa-rec-status-line" data-ref="bench-status"></div>
          <div class="wa-rec-bar" style="height:6px;background:#ffffff1f;margin:6px 0 8px;overflow:hidden">
            <i data-ref="bench-prog" style="display:block;height:100%;width:0%;background:#38bdf8;transition:width 0.1s linear"></i>
          </div>
          <div class="wa-rec-status-line">
            待加工队列：<strong data-ref="bench-queue">0 批</strong>　·　出料口：<strong data-ref="bench-tray">空 (0/16)</strong>
          </div>
          <div class="wa-rec-actions">
            <button type="button" class="primary" data-action="queue_missing" data-ref="btn-queue-missing">一键按缺料排队</button>
            <button type="button" data-action="collect_output" data-ref="btn-collect-output">领取成品入包</button>
            <button type="button" data-action="toggle_pause" data-ref="btn-toggle-pause">暂停作业</button>
          </div>
          <div class="wa-rec-actions">
            <button type="button" data-action="queue_recipe" data-recipe="fe">+1 直熔铁锭 (1铁矿·4kW·2s)</button>
            <button type="button" data-action="queue_recipe" data-recipe="cu">+1 直熔铜锭 (1铜矿·4kW·2s)</button>
            <button type="button" data-action="queue_recipe" data-recipe="kit">+1 压装泵件 (4铁+2铜·6kW·4s)</button>
          </div>
        </div>

        <div class="wa-rec-card">
          <h3 data-ref="bag-title">检修背包</h3>
          <div class="wa-rec-slots" data-ref="bag-slots">${slotsHtml}</div>
          <div class="wa-rec-actions">
            <button type="button" class="primary" data-action="collect_box" data-ref="btn-collect-box" hidden>领取找回箱物资</button>
          </div>
        </div>
      </div>

      <div>
        <div class="wa-rec-card">
          <h3>电池箱 · 水泵 · 引水管 · 苗床</h3>
          <div class="wa-rec-status-line" data-ref="bat-line"></div>
          <div class="wa-rec-status-line" data-ref="water-line"></div>
          <div class="wa-rec-status-line" data-ref="pump-line"></div>
          <div class="wa-rec-actions">
            <button type="button" data-action="crank" data-ref="btn-crank">手摇发电 +3 kJ</button>
            <button type="button" data-action="toggle_battery" data-ref="btn-toggle-battery">断开总闸</button>
            <button type="button" class="primary" data-action="install_kits" data-ref="btn-install-kits">安装泵件</button>
            <button type="button" data-action="toggle_valve" data-ref="btn-toggle-valve">拧开水阀</button>
            <button type="button" data-action="toggle_pump" data-ref="btn-toggle-pump">合闸水泵</button>
            <button type="button" data-action="toggle_pipe" data-ref="btn-toggle-pipe">断开引水管</button>
          </div>
          <div class="wa-rec-status-line" data-ref="reward-banner" style="color:#86efac;margin-top:8px" hidden>
            ✓ 首泵通水已完成！已解锁复种图纸、起始花种袋与 S2 自动化洗矿产线。
          </div>
        </div>

        <div class="wa-rec-card">
          <h3>本地复苏存档（v${WORLD_CONFIG.schemaVersion} · 独立于旧记录）</h3>
          <div class="wa-rec-status-line fault" data-ref="save-warn" hidden></div>
          <div class="wa-rec-actions">
            <button type="button" data-action="export_json">导出 JSON 存档</button>
            <button type="button" data-action="import_json">导入 JSON 存档</button>
          </div>
          <textarea class="wa-rec-io-area" data-ref="io-box" placeholder="点击「导出 JSON 存档」或「导出产线蓝图」查看，也可粘贴备份 JSON 后点导入"></textarea>
          <div class="wa-rec-status-line" data-ref="io-msg"></div>
        </div>
      </div>

      <div style="grid-column:1/-1">
        <div class="wa-rec-card" style="margin-bottom:0">
          <h3>S2 自动化洗矿产线 · 12×12 工业地块（浅钻 → 破碎 → 洗矿 → 电炉 / 尾料压砖）</h3>
          <div class="wa-rec-status-line" data-ref="fac-diag"></div>
          <div class="wa-rec-status-line" data-ref="fac-metrics"></div>
          <div class="wa-rec-status-line" data-ref="fac-buffers"></div>
          <div class="wa-rec-actions">
            <button type="button" class="primary" data-action="fac_deploy" data-ref="btn-fac-deploy">一键部署 S2 借出洗矿线</button>
            <button type="button" data-action="fac_brick" data-ref="btn-fac-brick">接入压砖机 (3 kW)</button>
            <button type="button" data-action="fac_power" data-ref="btn-fac-power">切换 14 kW 欠电演练</button>
            <button type="button" data-action="fac_seam" data-ref="btn-fac-seam">切换矿带</button>
            <button type="button" data-action="fac_collect" data-ref="btn-fac-collect">领取铁锭与路基砖</button>
            <button type="button" data-action="fac_blueprint" data-ref="btn-fac-blueprint">导出产线蓝图 JSON</button>
          </div>
        </div>
      </div>
    `;

    const q = <T extends HTMLElement>(ref: string) =>
      this.bodyEl.querySelector<T>(`[data-ref="${ref}"]`)!;

    this.benchStatusEl = q('bench-status');
    this.benchProgressFillEl = q('bench-prog');
    this.benchQueueEl = q('bench-queue');
    this.benchTrayEl = q('bench-tray');
    this.btnQueueMissing = q('btn-queue-missing');
    this.btnCollectOutput = q('btn-collect-output');
    this.btnTogglePause = q('btn-toggle-pause');

    this.bagTitleEl = q('bag-title');
    this.bagSlotEls = Array.from(q('bag-slots').children).map((el) => ({
      root: el as HTMLElement,
      name: el.querySelector('b')!,
      qty: el.querySelector('span')!,
    }));
    this.btnCollectBox = q('btn-collect-box');

    this.batLineEl = q('bat-line');
    this.waterLineEl = q('water-line');
    this.pumpLineEl = q('pump-line');
    this.btnCrank = q('btn-crank');
    this.btnToggleBattery = q('btn-toggle-battery');
    this.btnInstallKits = q('btn-install-kits');
    this.btnToggleValve = q('btn-toggle-valve');
    this.btnTogglePump = q('btn-toggle-pump');
    this.btnTogglePipe = q('btn-toggle-pipe');
    this.rewardBannerEl = q('reward-banner');

    this.saveWarnEl = q('save-warn');
    this.ioBox = q('io-box');
    this.ioMsgEl = q('io-msg');

    this.facDiagEl = q('fac-diag');
    this.facMetricsEl = q('fac-metrics');
    this.facBuffersEl = q('fac-buffers');
    this.btnFacDeploy = q('btn-fac-deploy');
    this.btnFacBrick = q('btn-fac-brick');
    this.btnFacPower = q('btn-fac-power');
    this.btnFacSeam = q('btn-fac-seam');
    this.btnFacCollect = q('btn-fac-collect');
    this.btnFacBlueprint = q('btn-fac-blueprint');
  }

  get open(): boolean {
    return this.dialog.open;
  }

  public openBench(): void {
    if (this.open) return;
    if (typeof document !== 'undefined' && document.pointerLockElement && document.exitPointerLock) {
      document.exitPointerLock();
    }
    this.syncDialog();
    this.dialog.showModal();
    this.onToggle?.(true);
  }

  public close(): void {
    if (!this.open) return;
    this.dialog.close();
    this.onToggle?.(false);
  }

  public update(
    candidate: RecoveryInteractable | null,
    showMonitor: boolean,
    visible: boolean
  ): void {
    if (!visible) {
      this.cue.hidden = true;
      this.monitor.hidden = true;
      return;
    }

    if (candidate && !this.open) {
      this.cue.hidden = false;
      setText(this.cue.firstElementChild!, candidate.prompt);
      setText(this.cue.lastElementChild!, candidate.detail);
    } else {
      this.cue.hidden = true;
    }

    if (showMonitor && !this.open) {
      this.monitor.hidden = false;
      this.renderMonitor();
    } else {
      this.monitor.hidden = true;
    }

    if (this.open) {
      this.syncDialog();
    }
  }

  private handleAction(action: string, recipe?: string): void {
    const c = this.controller;
    switch (action) {
      case 'close':
        this.close();
        return;
      case 'queue_missing': {
        const added = c.uiQueueMissing();
        if (added === 0) {
          setText(this.ioMsgEl, '无需新增排队：所需原料不足或工单已全部排入');
        } else {
          setText(this.ioMsgEl, `已按缺料排入 ${added} 批工单，检修台开始串行作业`);
        }
        break;
      }
      case 'queue_recipe':
        if (recipe === 'fe' || recipe === 'cu' || recipe === 'kit') {
          const added = c.uiQueueRecipe(recipe, 1);
          const name = RECIPE_BY_ID.get(recipe)?.name ?? recipe;
          setText(
            this.ioMsgEl,
            added > 0 ? `已加入队列：${name} ×1` : '待加工队列已达上限'
          );
        }
        break;
      case 'collect_output': {
        const moved = c.uiCollectOutput();
        const total = Object.values(moved).reduce<number>((sum, n) => sum + (n ?? 0), 0);
        setText(
          this.ioMsgEl,
          total > 0 ? `已领取 ${total} 件成品入包` : '背包已满或出料口为空'
        );
        break;
      }
      case 'collect_box': {
        const n = c.uiCollectRecoveryBox();
        setText(this.ioMsgEl, n > 0 ? `已从找回箱领取 ${n} 件物资` : '背包已满，无法领取');
        break;
      }
      case 'toggle_pause':
        c.uiToggleBenchPause();
        break;
      case 'crank':
        c.uiCrankBattery();
        break;
      case 'toggle_battery':
        c.uiToggleBatterySwitch();
        break;
      case 'install_kits': {
        const n = c.uiInstallPumpKits();
        if (n > 0) setText(this.ioMsgEl, `已安装 ${n} 套水泵检修件`);
        break;
      }
      case 'toggle_valve':
        c.uiTogglePumpValve();
        break;
      case 'toggle_pump':
        c.uiTogglePumpPower();
        break;
      case 'toggle_pipe':
        c.uiTogglePipe();
        break;
      case 'export_json': {
        const json = c.exportSaveJson();
        this.ioBox.value = json;
        this.ioBox.select();
        setText(this.ioMsgEl, '已生成复苏存档 JSON（可复制保存或粘贴导入）');
        break;
      }
      case 'import_json': {
        const raw = this.ioBox.value.trim();
        if (!raw) {
          setText(this.ioMsgEl, '请先在下方文本框粘贴 JSON 存档内容');
          break;
        }
        const res = c.importSaveJson(raw);
        setText(
          this.ioMsgEl,
          res.ok
            ? '存档导入成功，已重新绑定矿脉与设备'
            : `导入被拒绝：${res.error ?? '格式无效'}`
        );
        break;
      }
      case 'fac_deploy': {
        const count = c.uiDeployStarterLine();
        setText(
          this.ioMsgEl,
          count > 0
            ? `已部署 ${count} 台借出洗矿产线设备至 12×12 工业地块`
            : '请先完成首泵 10.0 L 通水以解锁 S2 产线'
        );
        break;
      }
      case 'fac_brick': {
        const added = c.uiToggleBrickPress();
        setText(
          this.ioMsgEl,
          added
            ? '已接入尾料压砖机 (3 kW)：2 尾料 → 1 路基砖，开始疏通尾料箱'
            : '已拆除尾料压砖机（未完工尾料已退回尾料箱）'
        );
        break;
      }
      case 'fac_power': {
        const w = c.uiToggleFactoryPowerMode();
        setText(
          this.ioMsgEl,
          w <= 14000
            ? '已切换为 14 kW 欠电演练：优先保水泵与电炉，按优先级自动限载'
            : '已恢复 24 kW 调试供电：产线满负荷稳定运转'
        );
        break;
      }
      case 'fac_seam': {
        const mode = c.uiToggleFactorySeam();
        setText(
          this.ioMsgEl,
          mode === 'branch'
            ? '已切换至分支矿带（浅铁矿带 / 浅铜矿带）'
            : '已切换至院内试样矿带（120 单位）'
        );
        break;
      }
      case 'fac_collect': {
        const moved = c.uiCollectFactoryOutputs();
        const total = moved.fe + moved.roadBrick;
        setText(
          this.ioMsgEl,
          total > 0
            ? `已领取产线成品：铁锭 ×${moved.fe}、路基砖 ×${moved.roadBrick}`
            : '产线出料箱为空或背包已满'
        );
        break;
      }
      case 'fac_blueprint': {
        const bp = c.uiExportBlueprint();
        this.ioBox.value = bp;
        this.ioBox.select();
        setText(this.ioMsgEl, '已导出当前 12×12 产线蓝图 JSON（可复制分享）');
        break;
      }
    }
    this.syncDialog();
  }

  private renderMonitor(): void {
    const s = this.controller.state;
    const store = this.controller.store;
    const job = s.bench.activeJob;
    const pct = job ? Math.round((job.ticksDone / job.ticksTotal) * 100) : 0;
    const energyPct = Math.round((s.battery.energyJ / s.battery.capJ) * 100);
    const waterPct = Math.round((s.seedbed.waterMl / s.seedbed.capacityMl) * 100);
    const feOre = countInInventory(s.bag, 'feOre');
    const cuOre = countInInventory(s.bag, 'cuOre');
    const fe = countInInventory(s.bag, 'fe') + (s.bench.output.fe ?? 0);
    const cu = countInInventory(s.bag, 'cu') + (s.bench.output.cu ?? 0);
    const kit = countInInventory(s.bag, 'kit') + (s.bench.output.kit ?? 0);
    const warn =
      store.temporaryMode || store.readOnlyConflict || store.futureVersionLocked
        ? store.lastWarning
        : '';

    const key = [
      s.battery.energyJ,
      s.battery.lastDrawW,
      s.bench.lastReason,
      pct,
      s.bench.queue.length,
      s.pump.installedKits,
      s.pump.lastReason,
      s.seedbed.waterMl,
      feOre,
      cuOre,
      fe,
      cu,
      kit,
      warn,
    ].join('|');
    if (key === this.lastMonitorKey) return;
    this.lastMonitorKey = key;

    const jobTitle = job
      ? `${RECIPE_BY_ID.get(job.recipeId)?.name ?? job.recipeId} ${pct}%`
      : s.bench.lastDetail;

    this.monitor.innerHTML = `
      <header><span>R-01 检修院实时监看</span><span>${(s.battery.lastDrawW / 1000).toFixed(1)} / 6.0 kW</span></header>
      <div class="wa-rec-row"><span>电池余量</span><span>${(s.battery.energyJ / 1000).toFixed(1)} / ${(s.battery.capJ / 1000).toFixed(0)} kJ</span></div>
      <div class="wa-rec-bar energy"><i style="width:${energyPct}%"></i></div>
      <div class="wa-rec-row"><span>复合检修台</span><span>${escapeHtml(jobTitle)}</span></div>
      <div class="wa-rec-bar"><i style="width:${pct}%"></i></div>
      <div class="wa-rec-row"><span>苗床净受水</span><span>${(s.seedbed.waterMl / 1000).toFixed(1)} / 10.0 L</span></div>
      <div class="wa-rec-bar water"><i style="width:${waterPct}%"></i></div>
      <div class="wa-rec-row"><span>水泵状态</span><span>${escapeHtml(s.pump.lastDetail)}</span></div>
      <div class="wa-rec-bag">铁矿 ${feOre} · 铜矿 ${cuOre} · 铁锭 ${fe} · 铜锭 ${cu} · 泵件 ${kit} (已装 ${s.pump.installedKits}/2)</div>
      ${warn ? `<div class="wa-rec-warn">${escapeHtml(warn)}</div>` : ''}
    `;
  }

  /**
   * Updates dialog text, bars, and button disabled states in place without replacing DOM nodes.
   */
  public syncDialog(): void {
    const s = this.controller.state;
    const store = this.controller.store;

    const job = s.bench.activeJob;
    const pct = job ? Math.round((job.ticksDone / job.ticksTotal) * 100) : 0;
    const benchFault =
      s.bench.lastReason === 'OUTPUT_FULL' ||
      s.bench.lastReason === 'NO_ENERGY' ||
      s.bench.lastReason === 'MISSING_INPUT' ||
      s.bench.lastReason === 'POWER_OFF';

    setText(
      this.benchStatusEl,
      `状态：${s.bench.lastDetail}${job ? ` · ${pct}%` : ''}`
    );
    this.benchStatusEl.classList.toggle('fault', benchFault);
    this.benchProgressFillEl.style.width = `${pct}%`;

    const trayEntries = Object.entries(s.bench.output).filter(([, q]) => (q ?? 0) > 0);
    const trayUsed = trayEntries.reduce((sum, [, q]) => sum + (q ?? 0), 0);
    const trayText =
      trayEntries.length > 0
        ? trayEntries
            .map(([id, q]) => `${ITEM_BY_ID.get(id as never)?.name ?? id} ×${q}`)
            .join('、')
        : '空';

    setText(this.benchQueueEl, `${s.bench.queue.length} 批`);
    setText(this.benchTrayEl, `${trayText} (${trayUsed}/${s.bench.outputCap})`);

    this.btnQueueMissing.disabled = s.pump.installedKits >= s.pump.requiredKits;
    this.btnCollectOutput.disabled = trayUsed === 0;
    setText(this.btnTogglePause, s.bench.paused ? '恢复作业' : '暂停作业');

    const usedSlots = s.bag.slots.filter(Boolean).length;
    setText(this.bagTitleEl, `检修背包 (${usedSlots}/${s.bag.maxSlots} 格 · 每格上限 ${s.bag.stackMax})`);
    for (let i = 0; i < this.bagSlotEls.length; i++) {
      const slot = s.bag.slots[i];
      const ui = this.bagSlotEls[i];
      if (i >= s.bag.maxSlots) {
        ui.root.hidden = true;
      } else {
        ui.root.hidden = false;
        if (slot) {
          setText(ui.name, ITEM_BY_ID.get(slot.itemId)?.name ?? slot.itemId);
          setText(ui.qty, `×${slot.qty}`);
          ui.qty.style.opacity = '1';
        } else {
          setText(ui.name, '');
          setText(ui.qty, '空位');
          ui.qty.style.opacity = '0.4';
        }
      }
    }

    const boxCount = s.pendingDrops
      .filter((d) => d.inRecoveryBox && d.qty > 0)
      .reduce((sum, d) => sum + d.qty, 0);
    this.btnCollectBox.hidden = boxCount === 0;
    if (boxCount > 0) {
      setText(this.btnCollectBox, `领取找回箱物资 (${boxCount} 件)`);
    }

    setText(
      this.batLineEl,
      `电池：${(s.battery.energyJ / 1000).toFixed(1)} / ${(s.battery.capJ / 1000).toFixed(0)} kJ（${s.battery.switchOn ? '总闸已合' : '总闸已断'} · 负载 ${(s.battery.lastDrawW / 1000).toFixed(1)}/6.0 kW）`
    );
    setText(
      this.waterLineEl,
      `水箱余水：${(s.tank.waterMl / 1000).toFixed(1)} / ${(s.tank.capacityMl / 1000).toFixed(0)} L　·　苗床受水：${(s.seedbed.waterMl / 1000).toFixed(1)} / 10.0 L`
    );
    setText(
      this.pumpLineEl,
      `水泵：${s.pump.lastDetail}（已装泵件 ${s.pump.installedKits}/${s.pump.requiredKits}）`
    );
    this.pumpLineEl.classList.toggle(
      'fault',
      s.pump.lastReason !== 'RUNNING' && !s.rewards.firstIrrigation
    );

    const carriedKits = countInInventory(s.bag, 'kit');
    this.btnCrank.disabled = s.battery.energyJ >= s.battery.capJ;
    setText(this.btnToggleBattery, s.battery.switchOn ? '断开总闸' : '合上总闸');
    this.btnInstallKits.disabled = carriedKits === 0 || s.pump.installedKits >= s.pump.requiredKits;
    setText(this.btnInstallKits, `安装泵件 (${carriedKits} 可装)`);
    setText(this.btnToggleValve, s.pump.valveOpen ? '关闭水阀' : '拧开水阀');
    setText(this.btnTogglePump, s.pump.powerOn ? '关闭水泵' : '合闸水泵');
    setText(this.btnTogglePipe, s.pump.pipeConnected ? '断开引水管' : '接通引水管');
    this.rewardBannerEl.hidden = !s.rewards.firstIrrigation;

    const showWarn = store.temporaryMode || store.readOnlyConflict || store.futureVersionLocked;
    this.saveWarnEl.hidden = !showWarn;
    if (showWarn) {
      setText(this.saveWarnEl, `⚠ ${store.lastWarning}`);
    }

    // S2 Automated Washing Line panel
    const fac = s.factory;
    if (!fac || !fac.unlocked) {
      setText(
        this.facDiagEl,
        '状态：待解锁（完成 S1 首泵 10.0 L 通水后自动解锁 12×12 工业地块与借出洗矿产线）'
      );
      this.facDiagEl.classList.remove('fault');
      setText(
        this.facMetricsEl,
        '供电配置：24 kW 调试供电 / 14 kW 欠电演练　·　基准稳态 30 铁锭/分钟'
      );
      setText(
        this.facBuffersEl,
        '洗矿链路：浅钻(5kW) → 破碎(4kW) → 洗矿(3kW) → 电炉(4kW) + 水泵(2kW) + 压砖(3kW)'
      );
      this.btnFacDeploy.disabled = true;
      this.btnFacBrick.disabled = true;
      this.btnFacPower.disabled = true;
      this.btnFacSeam.disabled = true;
      this.btnFacCollect.disabled = true;
      this.btnFacBlueprint.disabled = true;
    } else {
      const hasLine = fac.machines.length > 0;
      const hasBrick = fac.machines.some((m) => m.kind === 'brickPress');
      const facFault =
        fac.diagnosis.code === 'TAILINGS_FULL' ||
        fac.diagnosis.code === 'POWER_DEFICIT' ||
        fac.diagnosis.code === 'SEAM_DEPLETED' ||
        fac.diagnosis.code === 'NO_WATER';

      setText(this.facDiagEl, `诊断：${fac.diagnosis.message}`);
      this.facDiagEl.classList.toggle('fault', facFault);

      const seamLeft =
        fac.seamMode === 'sample'
          ? `试样矿带余 ${fac.sampleSeamRemaining}`
          : `分支铁矿余 ${fac.branchIronRemaining}`;
      setText(
        this.facMetricsEl,
        `供电：${(fac.allocatedW / 1000).toFixed(1)} / ${(fac.sourceW / 1000).toFixed(0)} kW（需 ${(fac.requestedW / 1000).toFixed(1)} kW） · 洗矿水 ${(fac.waterBufferMl / 1000).toFixed(1)} L · ${seamLeft} · 设备 ${fac.machines.length} 台`
      );
      setText(
        this.facBuffersEl,
        `缓冲：原矿 ${fac.buffers.feOre} · 矿砂 ${fac.buffers.feSand} · 精矿 ${fac.buffers.feConc} · 尾料 ${fac.buffers.tailings}/${fac.tailBinCap} · 出料 铁锭 ${fac.buffers.fe} / 路基砖 ${fac.buffers.roadBrick}（累计产锭 ${fac.stats.smeltedIngots}）`
      );

      this.btnFacDeploy.disabled = hasLine;
      setText(
        this.btnFacDeploy,
        hasLine ? 'S2 洗矿线已部署' : '一键部署 S2 借出洗矿线'
      );
      this.btnFacBrick.disabled = !hasLine;
      setText(
        this.btnFacBrick,
        hasBrick ? '拆除压砖机 (释放 3 kW)' : '接入压砖机 (3 kW · 清尾料)'
      );
      this.btnFacPower.disabled = !hasLine;
      setText(
        this.btnFacPower,
        fac.sourceW <= 14000 ? '恢复 24 kW 调试供电' : '切换 14 kW 欠电演练'
      );
      this.btnFacSeam.disabled = !hasLine;
      setText(
        this.btnFacSeam,
        fac.seamMode === 'sample' ? '切换分支矿带' : '切回试样矿带'
      );
      const outTotal = fac.buffers.fe + fac.buffers.roadBrick;
      this.btnFacCollect.disabled = outTotal === 0;
      setText(
        this.btnFacCollect,
        outTotal > 0 ? `领取成品 (${fac.buffers.fe} 锭 / ${fac.buffers.roadBrick} 砖)` : '领取铁锭与路基砖'
      );
      this.btnFacBlueprint.disabled = !hasLine;
    }
  }
}
