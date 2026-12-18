import { countInInventory } from '../sim/inventory';
import { ITEM_BY_ID, RECIPE_BY_ID } from '../sim/types';
import type { RecoveryController, RecoveryInteractable } from '../world/RecoveryController';
import './recovery.css';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * PRTS-styled S1 Recovery HUD:
 * 1. Contextual F interaction prompt (shares exact candidate with RecoveryController)
 * 2. Live read-only monitor strip (battery, bench WIP, water flow, bag summary)
 * 3. Interactive Composite Service Bench & Yard Control Modal (live ticking while open!)
 */
export class RecoveryHud {
  private readonly cue = document.createElement('div');
  private readonly monitor = document.createElement('aside');
  private readonly dialog = document.createElement('dialog');
  private readonly bodyEl = document.createElement('div');
  private readonly ioMsg = document.createElement('div');
  private ioBox?: HTMLTextAreaElement;
  private lastRenderKey = '';
  private lastMonitorKey = '';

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
          <small>PRTS / RECOVERY YARD · 07 SERVICE</small>
          <h2 id="wa-rec-bench-title">复合检修台与水泵控制</h2>
        </div>
        <button type="button" data-action="close">返回游戏 [Esc]</button>
      </header>
    `;
    this.bodyEl.className = 'wa-rec-bench-body';
    this.dialog.append(this.bodyEl);
    app.append(this.dialog);

    // Isolate pointer/keyboard events so dialog clicks never fire arts or steal Tab focus
    for (const type of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click']) {
      this.dialog.addEventListener(type, (e) => e.stopPropagation());
    }
    this.dialog.addEventListener('keydown', (e) => {
      if (e.code === 'Tab') e.stopPropagation();
    });
    this.dialog.addEventListener('click', (e) => {
      if (e.target === this.dialog) {
        this.close();
        return;
      }
      const btn = (e.target as Element).closest<HTMLButtonElement>('button[data-action]');
      if (!btn || btn.disabled) return;
      this.handleAction(btn.dataset.action!, btn.dataset.recipe);
    });
    this.dialog.addEventListener('cancel', (e) => {
      e.preventDefault();
      this.close();
    });
  }

  get open(): boolean {
    return this.dialog.open;
  }

  public openBench(): void {
    if (this.open) return;
    this.renderDialog(true);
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
      const b = this.cue.firstElementChild!;
      const small = this.cue.lastElementChild!;
      if (b.textContent !== candidate.prompt) b.textContent = candidate.prompt;
      if (small.textContent !== candidate.detail) small.textContent = candidate.detail;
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
      this.renderDialog(false);
    }
  }

  private handleAction(action: string, recipe?: string): void {
    const c = this.controller;
    switch (action) {
      case 'close':
        this.close();
        return;
      case 'queue_missing':
        c.uiQueueMissing();
        break;
      case 'queue_recipe':
        if (recipe === 'fe' || recipe === 'cu' || recipe === 'kit') {
          c.uiQueueRecipe(recipe, 1);
        }
        break;
      case 'collect_output':
        c.uiCollectOutput();
        break;
      case 'collect_box':
        c.uiCollectRecoveryBox();
        break;
      case 'toggle_pause':
        c.uiToggleBenchPause();
        break;
      case 'crank':
        c.uiCrankBattery();
        break;
      case 'toggle_battery':
        c.uiToggleBatterySwitch();
        break;
      case 'install_kits':
        c.uiInstallPumpKits();
        break;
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
        if (this.ioBox) {
          this.ioBox.value = json;
          this.ioBox.select();
        }
        this.ioMsg.textContent = '已生成复苏存档 JSON（可复制保存或粘贴导入）';
        break;
      }
      case 'import_json': {
        const raw = this.ioBox?.value.trim() ?? '';
        if (!raw) {
          this.ioMsg.textContent = '请先在下方文本框粘贴 JSON 存档内容';
          break;
        }
        const res = c.importSaveJson(raw);
        this.ioMsg.textContent = res.ok
          ? '存档导入成功，已重新绑定矿脉与设备'
          : `导入被拒绝：${res.error ?? '格式无效'}`;
        break;
      }
    }
    this.renderDialog(true);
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
    const warn = store.temporaryMode || store.readOnlyConflict || store.futureVersionLocked
      ? store.lastWarning
      : '';

    const key = [
      s.header.tick,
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

  private renderDialog(force: boolean): void {
    const s = this.controller.state;
    const store = this.controller.store;
    const key = JSON.stringify([
      s.header.tick,
      s.header.revision,
      s.battery.energyJ,
      s.battery.switchOn,
      s.bench.lastReason,
      s.bench.paused,
      s.bench.activeJob?.ticksDone,
      s.bench.queue.length,
      s.bench.output,
      s.pump.installedKits,
      s.pump.powerOn,
      s.pump.valveOpen,
      s.pump.pipeConnected,
      s.pump.lastReason,
      s.tank.waterMl,
      s.seedbed.waterMl,
      s.rewards.firstIrrigation,
      s.bag.slots,
      s.pendingDrops.length,
      store.temporaryMode,
      store.readOnlyConflict,
      store.futureVersionLocked,
    ]);
    if (!force && key === this.lastRenderKey) return;
    this.lastRenderKey = key;

    const existingText = this.ioBox?.value ?? '';
    const existingMsg = this.ioMsg.textContent ?? '';

    const job = s.bench.activeJob;
    const pct = job ? Math.round((job.ticksDone / job.ticksTotal) * 100) : 0;
    const trayEntries = Object.entries(s.bench.output).filter(([, q]) => (q ?? 0) > 0);
    const trayText =
      trayEntries.length > 0
        ? trayEntries
            .map(([id, q]) => `${ITEM_BY_ID.get(id as never)?.name ?? id} ×${q}`)
            .join('、')
        : '空';
    const trayUsed = trayEntries.reduce((sum, [, q]) => sum + (q ?? 0), 0);

    const boxCount = s.pendingDrops
      .filter((d) => d.inRecoveryBox && d.qty > 0)
      .reduce((sum, d) => sum + d.qty, 0);

    const carriedKits = countInInventory(s.bag, 'kit');
    const benchFault =
      s.bench.lastReason === 'OUTPUT_FULL' ||
      s.bench.lastReason === 'NO_ENERGY' ||
      s.bench.lastReason === 'MISSING_INPUT' ||
      s.bench.lastReason === 'POWER_OFF';

    const warnBanner =
      store.temporaryMode || store.readOnlyConflict || store.futureVersionLocked
        ? `<div class="wa-rec-status-line fault">⚠ ${escapeHtml(store.lastWarning)}</div>`
        : '';

    this.bodyEl.innerHTML = `
      <div>
        <div class="wa-rec-card">
          <h3>复合检修台 · 串行作业（实时运转中）</h3>
          <div class="wa-rec-status-line ${benchFault ? 'fault' : ''}">
            状态：<strong>${escapeHtml(s.bench.lastDetail)}</strong>${job ? ` · ${pct}%` : ''}
          </div>
          <div class="wa-rec-status-line">
            待加工队列：<strong>${s.bench.queue.length} 批</strong>　·　出料口：<strong>${escapeHtml(trayText)}</strong> (${trayUsed}/${s.bench.outputCap})
          </div>
          <div class="wa-rec-actions">
            <button type="button" class="primary" data-action="queue_missing" ${s.pump.installedKits >= s.pump.requiredKits ? 'disabled' : ''}>一键按缺料排队</button>
            <button type="button" data-action="collect_output" ${trayUsed === 0 ? 'disabled' : ''}>领取成品入包</button>
            <button type="button" data-action="toggle_pause">${s.bench.paused ? '恢复作业' : '暂停作业'}</button>
          </div>
          <div class="wa-rec-actions">
            <button type="button" data-action="queue_recipe" data-recipe="fe">+1 直熔铁锭 (1铁矿·4kW·2s)</button>
            <button type="button" data-action="queue_recipe" data-recipe="cu">+1 直熔铜锭 (1铜矿·4kW·2s)</button>
            <button type="button" data-action="queue_recipe" data-recipe="kit">+1 压装泵件 (4铁+2铜·6kW·4s)</button>
          </div>
        </div>

        <div class="wa-rec-card">
          <h3>检修背包 (${s.bag.slots.filter(Boolean).length}/${s.bag.maxSlots} 格 · 每格上限 ${s.bag.stackMax})</h3>
          <div class="wa-rec-slots">
            ${s.bag.slots
              .map((slot) =>
                slot
                  ? `<div class="wa-rec-slot"><b>${escapeHtml(ITEM_BY_ID.get(slot.itemId)?.name ?? slot.itemId)}</b><span>×${slot.qty}</span></div>`
                  : `<div class="wa-rec-slot"><span style="opacity:.4">空位</span></div>`
              )
              .join('')}
          </div>
          ${
            boxCount > 0
              ? `<div class="wa-rec-actions"><button type="button" class="primary" data-action="collect_box">领取找回箱物资 (${boxCount} 件)</button></div>`
              : ''
          }
        </div>
      </div>

      <div>
        <div class="wa-rec-card">
          <h3>电池箱 · 水泵 · 引水管 · 苗床</h3>
          <div class="wa-rec-status-line">
            电池：<strong>${(s.battery.energyJ / 1000).toFixed(1)} / ${(s.battery.capJ / 1000).toFixed(0)} kJ</strong>
            （${s.battery.switchOn ? '总闸已合' : '总闸已断'} · 负载 ${(s.battery.lastDrawW / 1000).toFixed(1)}/6.0 kW）
          </div>
          <div class="wa-rec-status-line">
            水箱余水：<strong>${(s.tank.waterMl / 1000).toFixed(1)} / ${(s.tank.capacityMl / 1000).toFixed(0)} L</strong>
            　·　苗床受水：<strong>${(s.seedbed.waterMl / 1000).toFixed(1)} / 10.0 L</strong>
          </div>
          <div class="wa-rec-status-line ${s.pump.lastReason !== 'RUNNING' && !s.rewards.firstIrrigation ? 'fault' : ''}">
            水泵：<strong>${escapeHtml(s.pump.lastDetail)}</strong>（已装泵件 ${s.pump.installedKits}/${s.pump.requiredKits}）
          </div>
          <div class="wa-rec-actions">
            <button type="button" data-action="crank" ${s.battery.energyJ >= s.battery.capJ ? 'disabled' : ''}>手摇发电 +3 kJ</button>
            <button type="button" data-action="toggle_battery">${s.battery.switchOn ? '断开总闸' : '合上总闸'}</button>
            <button type="button" class="primary" data-action="install_kits" ${carriedKits === 0 || s.pump.installedKits >= s.pump.requiredKits ? 'disabled' : ''}>安装泵件 (${carriedKits} 可装)</button>
            <button type="button" data-action="toggle_valve">${s.pump.valveOpen ? '关闭水阀' : '拧开水阀'}</button>
            <button type="button" data-action="toggle_pump">${s.pump.powerOn ? '关闭水泵' : '合闸水泵'}</button>
            <button type="button" data-action="toggle_pipe">${s.pump.pipeConnected ? '断开引水管' : '接通引水管'}</button>
          </div>
          ${
            s.rewards.firstIrrigation
              ? `<div class="wa-rec-status-line" style="color:#86efac;margin-top:8px">✓ 首泵通水已完成！已解锁复种图纸与起始花种袋，可前往树庭屋顶试种。</div>`
              : ''
          }
        </div>

        <div class="wa-rec-card">
          <h3>本地复苏存档（v${s.header.schemaVersion} · 独立于旧记录）</h3>
          ${warnBanner}
          <div class="wa-rec-actions">
            <button type="button" data-action="export_json">导出 JSON 存档</button>
            <button type="button" data-action="import_json">导入 JSON 存档</button>
          </div>
          <textarea class="wa-rec-io-area" placeholder="点击「导出 JSON 存档」查看，或粘贴备份 JSON 后点导入"></textarea>
          <div class="wa-rec-status-line wa-rec-io-msg"></div>
        </div>
      </div>
    `;

    this.ioBox = this.bodyEl.querySelector<HTMLTextAreaElement>('.wa-rec-io-area') ?? undefined;
    if (this.ioBox && existingText) this.ioBox.value = existingText;
    const msgSlot = this.bodyEl.querySelector('.wa-rec-io-msg');
    if (msgSlot) {
      msgSlot.textContent = existingMsg;
      this.ioMsg.textContent = existingMsg;
    }
  }
}
