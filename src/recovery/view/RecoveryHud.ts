import {stationSupply} from '../sim/guestWork';
import {OrderCard,checkpoint} from './OrderCard';
import { factoryAdvice, factoryLines } from '../sim/factory';
import { countInInventory } from '../sim/inventory';
import { ITEM_BY_ID, RECIPE_BY_ID, WORLD_CONFIG } from '../sim/types';
import type { RecoveryController, RecoveryInteractable, RecoveryTab } from '../world/RecoveryController';
import { FactoryEditor } from './FactoryEditor';
import { FactoryLinesView } from './FactoryLinesView';
import { GardenPanel } from './GardenPanel';
import './recovery.css';

const TABS: Record<RecoveryTab, string> = {
  service: '检修与水泵', factory: '洗矿产线', garden: '林田厨房', save: '存档与蓝图',
};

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
 * Recovery yard HUD
 * 1. Contextual F interaction prompt (shares exact candidate with RecoveryController)
 * 2. Live read-only monitor strip (battery, bench WIP, water flow, bag summary)
 * 3. Interactive Composite Service Bench & Yard Control Modal using a stable DOM
 *    (never tears down buttons on 100ms ticks, so mouse/touch clicks always register).
 */
export class RecoveryHud {
  private readonly orderCard:OrderCard;
  onLocate?: (page:'leak'|'water')=>void;
  private readonly cue = document.createElement('div');
  private readonly monitor = document.createElement('aside');
  private readonly dialog = document.createElement('dialog');
  private readonly bodyEl = document.createElement('div');
  public readonly editor: FactoryEditor;
  public onNetwork?: (port?: string) => void;
  public onTrialChange?: (active: boolean) => void;
  private readonly garden: GardenPanel;
  private readonly lines = new FactoryLinesView();
  private readonly tabs = document.createElement('nav');
  private readonly boost = document.createElement('div');
  private tab: RecoveryTab = 'service';
  private lastTick = -1;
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
  private previewRaw = '';
  private cancelPreview(){
    this.previewRaw='';
    this.dialog.querySelector<HTMLElement>('[data-ref="import-preview"]')!.hidden=true;
  }
  private ioBox!: HTMLTextAreaElement;
  private ioMsgEl!: HTMLElement;

  // S2 Factory stable DOM refs
  private facDiagEl!: HTMLElement;
  private facMetricsEl!: HTMLElement;
  private facBuffersEl!: HTMLElement;
  private btnFacTwin!: HTMLButtonElement;
  private btnFacEdit!: HTMLButtonElement;
  private btnFacPaste!: HTMLButtonElement;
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

    this.boost.className = 'wa-trail-food';
    this.boost.hidden = true;
    this.orderCard=new OrderCard(controller,()=>this.handleAction('trial'));
    this.orderCard.onLocate = page => this.onLocate?.(page);
    hud.append(this.cue, this.monitor, this.boost,this.orderCard.node);

    this.editor = new FactoryEditor(app, controller, () => {
      setText(this.ioMsgEl, '已返回调度，产线继续运行');
      this.dialog.showModal();
      this.syncDialog();
      this.btnFacEdit.focus({ preventScroll: true });
    });
    this.garden = new GardenPanel((action) => {
      const result = controller.uiEcology(action);
      setText(this.ioMsgEl, result.message);
      this.syncDialog();
    });

    this.dialog.className = 'wa-rec-bench';
    this.dialog.setAttribute('aria-labelledby', 'wa-rec-bench-title');
    this.dialog.innerHTML = `
      <header class="wa-rec-bench-head">
        <div>
          <small>PRTS　/　07　RECOVERY</small>
          <h2 id="wa-rec-bench-title">七号站检修院</h2>
        </div>
        <span class="wa-yard-hint">返回游戏按 <kbd>I</kbd> 野外建造</span>
        <button type="button" data-action="rescue_trial" title="试调八条线路，观察断料抢修和让行补位">断料演练</button>
        <button type="button" data-action="line_trial" title="在独立样板院追踪两条产线与六张运单">双线联运</button>
        <button type="button" data-action="delivery_trial" title="在临时样板院观察两仓接力，保留原进度">多仓试运</button>
        <button type="button" class="wa-yard-trial" data-action="trial">试玩已通水样板院</button>
        <button type="button" data-action="close">返回游戏 [Esc]</button>
      </header>
    `;
    this.bodyEl.className = 'wa-rec-bench-body';
    this.buildStaticDialogBody();
    this.tabs.className = 'wa-yard-tabs';
    this.tabs.setAttribute('aria-label', '检修院分区');
    for (const [id, label] of Object.entries(TABS)) {
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.action = 'tab_' + id;
      button.textContent = label;
      this.tabs.append(button);
    }
    this.ioMsgEl.setAttribute('role', 'status');
    this.dialog.append(this.tabs, this.bodyEl, this.ioMsgEl);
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
      // Hand off the open modal directly, without reacquiring pointer lock between dialogs.
      if (btn.dataset.port && this.onNetwork) {
        this.dialog.close();
        this.onNetwork(btn.dataset.port);
        return;
      }
      this.handleAction(btn.dataset.action!, btn.dataset.recipe, btn.dataset.lineId);
    });
    for (const type of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'keydown', 'keyup', 'wheel']) {
      this.dialog.addEventListener(type, (e) => e.stopPropagation());
    }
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
      <section class="wa-scenarios" data-panel="service">
        <div><strong>住宅联调</strong><small>独立试玩 · 退出恢复原进度</small></div>
        <button data-action="home_trial">一键住宅样板院</button>
        <button data-action="storm_trial">雨夜抢修　↗</button>
        <button hidden data-action="resume_storm">续接抢修</button>
      </section>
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
            ✓ 首泵已通水，洗矿产线和林田厨房已开放。
          </div>
        </div>
      </div>

      <section data-panel="factory">
        <div class="wa-rec-card">
          <h3>工业地块　/　12 × 12</h3>
          <p class="wa-yard-instructions" data-demand hidden></p>
          <div class="wa-rec-actions">
            <button type="button" class="primary" data-action="fac_twin" data-ref="btn-fac-twin">借用双线 · 含压砖机</button>
            <button type="button" data-action="fac_edit" data-ref="btn-fac-edit">逐格建造 ↗</button>
            <button type="button" data-action="fac_deploy" data-ref="btn-fac-deploy">借用整条洗矿线</button>
            <button type="button" data-action="fac_brick" data-ref="btn-fac-brick">接入压砖机 (3 kW)</button>
            <button type="button" data-action="fac_blueprint" data-ref="btn-fac-blueprint">导出产线蓝图 JSON</button>
          </div>
          <p class="wa-yard-instructions">各线独立供料，共用电网与矿带。欠电时可暂停一线。按 I 手动补货，或在下方选一条产线设置自动配送。</p>
          <div class="wa-rec-status-line" data-ref="fac-diag"></div>
          <div class="wa-rec-status-line" data-ref="fac-metrics"></div>
          <div class="wa-rec-status-line" data-ref="fac-buffers"></div>
          <div class="wa-rec-actions">
            <button type="button" data-action="fac_power" data-ref="btn-fac-power">切换 14 kW 欠电演练</button>
            <button type="button" data-action="fac_seam" data-ref="btn-fac-seam">切换矿带</button>
            <button type="button" data-action="fac_collect" data-ref="btn-fac-collect">领取全部成品</button>
          </div>
        </div>
      </section>

      <section class="wa-rec-card" data-panel="save">
        <h3>本地复苏存档（v${WORLD_CONFIG.schemaVersion} · 独立于旧记录）</h3>
        <div class="wa-rec-status-line" data-ref="slot-info"></div>
        <div class="wa-rec-status-line fault" data-ref="save-warn" hidden></div>
        <div class="wa-rec-actions">
          <button type="button" data-action="export_json">导出 JSON 存档</button>
          <button type="button" data-action="import_json">预览导入 JSON 存档</button>
          <button type="button" data-action="previous_json">取回导入前备份</button>
        </div>
        <section data-ref="import-preview" hidden>
          <h3>即将替换检修院进度</h3><p data-ref="summary"></p>
          <div class="wa-rec-actions">
            <button data-action="apply_json">备份当前进度并导入</button>
            <button data-action="cancel_json">取消</button>
          </div>
        </section>
        <textarea class="wa-rec-io-area"  aria-label="存档或蓝图 JSON" data-ref="io-box"
          placeholder="导出存档或产线蓝图后可在此复制。也可粘贴存档或蓝图 JSON 后导入。"></textarea>
        <div class="wa-rec-actions wa-blueprint">
          <label>列 <input type="number" min="1" max="12" value="2" data-axis="x"></label>
          <label>行 <input type="number" min="1" max="12" value="4" data-axis="z"></label>
          <button type="button" data-action="fac_paste" data-ref="btn-fac-paste">按左上角坐标铺设蓝图</button>
        </div>
        <p class="wa-yard-instructions">蓝图只含设备和朝向。优先借用设备，超出名额后从背包扣料。格位冲突或缺料时取消整次铺设。</p>
      </section>
      <div class="wa-rec-status-line" data-ref="io-msg"></div>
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
    this.ioBox.addEventListener('input',()=>this.cancelPreview());
    this.ioMsgEl = q('io-msg');

    this.bodyEl.querySelector('[data-panel="factory"]')!.append(this.lines.element);
    this.bodyEl.append(this.garden.element);
    this.btnFacTwin = q('btn-fac-twin');
    this.btnFacEdit = q('btn-fac-edit');
    this.btnFacPaste = q('btn-fac-paste');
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
    return this.dialog.open || this.editor.active;
  }

  private selectTab(tab: RecoveryTab, station?: string): void {
    this.cancelPreview();
    this.tab = tab;
    for (const panel of this.bodyEl.children) {
      if (panel instanceof HTMLElement) panel.hidden = (panel.dataset.panel ?? 'service') !== tab;
    }
    for (const button of this.tabs.querySelectorAll('button')) {
      button.setAttribute('aria-pressed', String(button.dataset.action === 'tab_' + tab));
    }
    const scenarios=this.dialog.querySelector<HTMLElement>('.wa-scenarios')!;
    scenarios.hidden=tab!=='service'||this.controller.inTrial;
    scenarios.querySelector<HTMLElement>('[data-action="resume_storm"]')!.hidden=!checkpoint();
    this.garden.focus(station);
    this.dialog.scrollTop = 0;
    this.bodyEl.scrollTop = 0;
    setText(this.ioMsgEl, '');
    this.syncDialog();
  }

  public openBench(tab: RecoveryTab = 'service', station?: string): void {
    if (this.open) return;
    if (typeof document !== 'undefined' && document.pointerLockElement && document.exitPointerLock) {
      document.exitPointerLock();
    }
    this.selectTab(tab, station);
    this.dialog.showModal();
    this.onToggle?.(true);
  }

  public close(): void {
    if (!this.open) return;
    this.editor.close();
    this.dialog.close();
    this.onToggle?.(false);
  }

  public update(
    candidate: RecoveryInteractable | null,
    showMonitor: boolean,
    visible: boolean
  ): void {
    this.orderCard.update(visible&&!this.open);
    if(this.controller.inHomeTrial)showMonitor=false;
    const buff = this.controller.state.ecology?.buffTicks ?? 0;
    this.boost.hidden = !visible || !buff || this.open;
    if (buff) setText(this.boost, `枫蜜行粮　${Math.ceil(buff / 10)} s`);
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

    if (this.dialog.open && this.lastTick !== this.controller.state.header.tick) {
      this.syncDialog();
    }
  }

  private handleAction(action: string, recipe?: string, lineId?: string): void {
    const c = this.controller;
    if (action !== 'apply_json') this.cancelPreview();
    if (action.startsWith('tab_')) {
      this.selectTab(action.slice(4) as RecoveryTab);
      return;
    }
    switch (action) {
      case 'storm_trial':
      case 'home_trial':
      case 'resume_storm':
      case 'rescue_trial':
      case 'line_trial':
      case 'delivery_trial':
      case 'trial': {
        if(action==='trial' && c.inTrial && !this.orderCard.allowExit()) return;
        const wasHome=c.inHomeTrial;
        const delivery = action==='home_trial'?'home':action==='storm_trial'||action==='resume_storm'?'storm':action === 'rescue_trial' ? 'rescue' : action === 'line_trial' ? 'lines' : action === 'delivery_trial';
        if (delivery && c.inTrial) return;
        const saved=action==='resume_storm'?checkpoint():undefined;
        if ((action==='resume_storm'&&!saved)||!c.toggleTrial(delivery,saved)) {
          setText(this.ioMsgEl, '样板存档校验失败，已保留当前进度');
          break;
        }
        const active = c.inTrial;
        this.dialog.classList.toggle('wa-trial', active);
        this.dialog.querySelector<HTMLButtonElement>('[data-action="delivery_trial"]')!.hidden = active;
        this.dialog.querySelector<HTMLButtonElement>('[data-action="line_trial"]')!.hidden = active;
        this.dialog.querySelector<HTMLButtonElement>('[data-action="rescue_trial"]')!.hidden = active;
        setText(this.dialog.querySelector('[data-action="trial"]')!, active ? '退出样板院' : '试玩已通水样板院');
        setText(this.dialog.querySelector('h2')!, active ? '临时样板院 · 不保存' : '七号站检修院');
        for (const btn of this.dialog.querySelectorAll<HTMLButtonElement>('[data-action="export_json"], [data-action="import_json"]')) {
          btn.disabled = active;
        }
        this.orderCard.reset();
        this.onTrialChange?.(active);
        this.selectTab(active && !delivery ? 'factory' : 'service');
        if(c.inHomeTrial||wasHome){this.close();return;}
        if (delivery && this.onNetwork) {
          this.dialog.close();
          this.onNetwork();
          return;
        }
        setText(this.ioMsgEl, active
          ? '原进度已暂停。可以借用双线或去林田厨房，退出样板院会丢弃试玩进度。'
          : '已返回自己的检修院，原进度继续运行');
        break;
      }
      case 'fac_edit':
        if (c.state.factory?.unlocked) {
          this.dialog.close();
          this.editor.open();
        }
        return;
      case 'fac_paste': {
        const origin = (axis: 'x' | 'z') => this.bodyEl.querySelector<HTMLInputElement>(`[data-axis="${axis}"]`)!.valueAsNumber - 1;
        const result = c.uiPasteBlueprint(this.ioBox.value, origin('x'), origin('z'));
        if (result.ok) this.selectTab('factory');
        setText(this.ioMsgEl, result.ok ? `蓝图已铺设 ${result.placed} 台设备` : result.error ?? '无法铺设蓝图');
        break;
      }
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
      case 'previous_json': {
        const backup = c.store.importBackup();
        if (backup) {
          this.ioBox.value = backup;
          this.ioBox.select();
        }
        setText(this.ioMsgEl, backup ? '导入前的备份已放入文本框，可复制或点击导入恢复。' : '暂无导入前备份。');
        break;
      }
      case 'cancel_json': setText(this.ioMsgEl,'已取消导入'); break;
      case 'apply_json':
      case 'import_json': {
        const raw = this.ioBox.value.trim();
        if (!raw) {
          setText(this.ioMsgEl, '请先在下方文本框粘贴 JSON 存档内容');
          break;
        }
        if(c.inTrial)break;
        if(action==='import_json'||raw!==this.previewRaw){
          const result=c.store.previewJson(raw);
          if(!result.summary){setText(this.ioMsgEl,result.error??'无效存档');break;}
          this.previewRaw=raw;
          const preview=this.dialog.querySelector<HTMLElement>('[data-ref="import-preview"]')!;
          preview.hidden=false;
          setText(preview.querySelector('[data-ref="summary"]')!,result.summary);
          setText(this.ioMsgEl,'已校验，尚未导入。可取消后导出当前存档。');
          break;
        }
        this.cancelPreview();
        const res = c.importSaveJson(raw);
        setText(
          this.ioMsgEl,
          res.ok
            ? res.persisted ? '导入并保存成功，已保留导入前备份' : '仅在本次会话中导入，未写入本地。关闭前请导出 JSON'
            : `导入被拒绝：${res.error ?? '格式无效'}`
        );
        break;
      }
      case 'fac_twin':
      case 'fac_deploy': {
        const twin = action === 'fac_twin';
        const added = c.uiDeployStarterLine(twin);
        setText(this.ioMsgEl, added
          ? `已借用 ${added} 台设备。${twin ? '可分别暂停北线或南线，观察另一线的产量。' : '尾料积满前可接入压砖机。'}`
          : '该布局需要空地或原样单线。现有设备已保留，可进入逐格建造。');
        break;
      }
      case 'fac_line_pause': {
        if (!lineId) return;
        const paused = c.uiToggleLine(lineId);
        setText(this.ioMsgEl, paused ? '本线已暂停，保留在制品，电力可供其他产线使用' : '本线已恢复生产');
        break;
      }
      case 'fac_line_brick':
      case 'fac_brick': {
        const result = c.uiLineBrickPress(lineId);
        setText(this.ioMsgEl, !result.ok ? result.error ?? '压砖机操作失败'
          : result.added ? '已接入压砖机，每 2 份尾料可压制 1 块路基砖'
            : '已拆除压砖机，原位重新安装可取回在制尾料');
        break;
      }
      case 'fac_power': {
        const w = c.uiToggleFactoryPowerMode();
        setText(
          this.ioMsgEl,
          w <= 14000
            ? '已切换为 14 kW 欠电演练：优先保水泵与电炉，按优先级自动限载'
            : '已恢复 24 kW 调试供电，各线按需分配'
        );
        break;
      }
      case 'fac_seam': {
        const mode = c.uiToggleFactorySeam();
        setText(
          this.ioMsgEl,
          mode === 'branch'
            ? '已切换至分支铁矿带'
            : '已切换至院内试样矿带'
        );
        break;
      }
      case 'fac_line_collect':
      case 'fac_collect': {
        const moved = c.uiCollectFactoryOutputs(lineId);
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
        this.selectTab('save');
        // An unedited export can be placed at the identical origin in a fresh yard.
        const devices = c.state.factory?.machines ?? [];
        if (devices.length) {
          const x = this.bodyEl.querySelector<HTMLInputElement>('[data-axis="x"]')!;
          const z = this.bodyEl.querySelector<HTMLInputElement>('[data-axis="z"]')!;
          x.valueAsNumber = Math.min(...devices.map((m) => m.gx)) + 1;
          z.valueAsNumber = Math.min(...devices.map((m) => m.gz)) + 1;
        }
        this.ioBox.value = c.uiExportBlueprint();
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
    const eco = s.ecology;
    if (eco && s.rewards.firstIrrigation) {
      const lines = this.controller.inLineTrial;
      const tip = lines ? 'Shift + L 追踪运单　·　回检修台按 F 退出' : this.controller.gardenGuidance().tip;
      const production = s.factory?.machines.length ? s.factory.diagnosis.message : '西北侧可布置洗矿线';
      const routes = s.homestead?.distribution?.routes;
      const delivered = (item: string) => routes?.reduce((n, r) => n + (r.item === item ? r.delivered : 0), 0) ?? 0;
      const stock = lines ? `累计送达　矿料 ${delivered('ore')} · 铁件 ${delivered('metal')} · 砖材 ${delivered('brick')}` : `待收蜜 ${eco.apiary.honey} · 枫汁 ${eco.maple.sapMl} mL · 行粮 ${eco.stock.ration}`;
      const title = this.controller.inRescueTrial ? '07　断料演练 · 不保存' : lines ? '07　双线联运 · 不保存' : this.controller.inTrial ? '07　临时样板院 · 不保存' : '07　林田与工坊';
      const key = [title, tip, production, stock, store.lastWarning].join('|');
      if (key === this.lastMonitorKey) return;
      this.lastMonitorKey = key;
      this.monitor.replaceChildren();
      for (const [tag, text] of [['header', title], ['div', tip], ['small', stock],
        ['div', production], ['small', store.lastWarning]]) {
        if (!text) continue;
        const row = document.createElement(tag);
        row.textContent = text;
        this.monitor.append(row);
      }
      return;
    }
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
    this.lastTick = s.header.tick;
    this.btnFacPaste.disabled = !s.factory?.unlocked;
    if (this.tab === 'garden') {
      this.garden.sync(s, this.controller.gardenGuidance().tip);
      return;
    }
    if (this.tab === 'factory') {
      this.syncFactory();
      return;
    }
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

    setText(this.dialog.querySelector('[data-ref=slot-info]')!, store.describe(this.controller.inTrial,!!this.controller.order));
    const showWarn = store.temporaryMode || store.readOnlyConflict || store.futureVersionLocked;
    this.saveWarnEl.hidden = !showWarn;
    if (showWarn) {
      setText(this.saveWarnEl, `⚠ ${store.lastWarning}`);
    }
  }

  private syncFactory(): void {
    const fac = this.controller.state.factory;
    const notice=this.bodyEl.querySelector<HTMLElement>('[data-demand]')!;
    notice.hidden=this.controller.inTrial||!this.controller.state.homestead?.stops[1].restored;
    if(!notice.hidden){
      const bag=stationSupply(this.controller.state);
      setText(notice,'旧城站台修缮 · 铁锭 '+bag.fe+'/1　路基砖 '+bag.brick+'/1　领取成品后回家打开 O 家事簿，保留原件不用调拨。');
    }
    this.btnFacEdit.disabled = !fac?.unlocked;
    if (!fac?.unlocked) {
      this.btnFacDeploy.hidden = this.btnFacBrick.hidden = false;
      setText(this.btnFacDeploy, '借用整条洗矿线');
      setText(this.btnFacTwin, '借用双线 · 含压砖机');
      setText(this.btnFacBrick, '接入压砖机 (3 kW)');
      setText(this.btnFacPower, '切换 14 kW 欠电演练');
      setText(this.btnFacSeam, '切换矿带');
      setText(this.facDiagEl, '首次通水 10 L 后即可建造，也可以先试玩已通水样板院。');
      this.facDiagEl.classList.remove('fault');
      setText(this.facMetricsEl, '院内供电 24 kW / 欠电演练 14 kW');
      setText(this.facBuffersEl, '浅钻 → 破碎 → 洗矿 → 电炉 → 总仓。尾料可压砖，用于修建蜂箱。');
      if (fac) this.lines.sync(fac, []);
      for (const btn of [this.btnFacTwin, this.btnFacDeploy, this.btnFacBrick, this.btnFacPower,
        this.btnFacSeam, this.btnFacCollect, this.btnFacBlueprint]) btn.disabled = true;
      return;
    }
    const active = fac.machines.length > 0;
    const lines = factoryLines(fac);
    this.lines.sync(fac, lines);
    const hasPress = fac.machines.some((m) => m.kind === 'brickPress');
    const hasTail = fac.machines.some((m) => m.kind === 'tailBin');
    const multiple = lines.length > 1;
    const diag = fac.diagnosis;
    const fault = !['IDLE', 'NOMINAL'].includes(diag.code);
    this.facDiagEl.classList.toggle('fault', active && fault);
    setText(this.facDiagEl, !active
      ? '浅钻 → 破碎 → 洗矿 → 电炉 → 总仓。可逐格自建或借用设备。'
      : fault ? diag.message : factoryAdvice(fac));
    const seam = fac.seamMode === 'sample'
      ? `试样矿带余 ${fac.sampleSeamRemaining}` : `分支铁矿余 ${fac.branchIronRemaining}`;
    setText(this.facMetricsEl,
      `电网 ${fac.allocatedW / 1000} / ${fac.sourceW / 1000} kW（需求 ${fac.requestedW / 1000} kW）${fac.intertie ? " · 住宅支援 " + fac.intertie.boostW + " W / 回供 " + fac.intertie.feedW + " W" : ""} · ${seam} · 设备 ${fac.machines.length} 台`);
    setText(this.facBuffersEl, active
      ? `总库存　铁锭 ${fac.buffers.fe} · 路基砖 ${fac.buffers.roadBrick}　累计产锭 ${fac.stats.smeltedIngots}`
      : '双线各配一台压砖机，可将尾料压成蜂箱的地基砖。');
    this.btnFacTwin.disabled = multiple;
    setText(this.btnFacTwin, multiple ? '已分线调度' : active ? '扩建为双线' : '借用双线 · 含压砖机');
    this.btnFacDeploy.hidden = multiple;
    this.btnFacDeploy.disabled = active;
    setText(this.btnFacDeploy, active ? '已布置设备' : '借用整条洗矿线');
    this.btnFacBrick.hidden = multiple;
    this.btnFacBrick.disabled = !hasTail && !hasPress;
    setText(this.btnFacBrick, hasPress ? '拆除压砖机' : '接入压砖机 (3 kW)');
    this.btnFacPower.disabled = !active;
    setText(this.btnFacPower, fac.sourceW <= 14000 ? '恢复 24 kW 调试供电' : '切换 14 kW 欠电演练');
    this.btnFacSeam.disabled = !active;
    setText(this.btnFacSeam, fac.seamMode === 'sample' ? '切换分支矿带' : '切回试样矿带');
    this.btnFacCollect.disabled = !fac.buffers.fe && !fac.buffers.roadBrick;
    this.btnFacBlueprint.disabled = !active;
  }
}
