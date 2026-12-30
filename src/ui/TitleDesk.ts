import { nextStep } from '../recovery/sim/journey';
import type { RecoveryController } from '../recovery/world/RecoveryController';
import { readPages } from '../east/Letters';
import { experimentCount, formatBest, type FieldRecords } from '../core/FieldRecords';
import { DeploymentProgress } from '../core/DeploymentProgress';
import './title.css';

export type LaunchMode = 'journey' | 'continue' | 'sandbox' | 'chapter';
export type Destination = 'field' | 'lake' | 'astra' | 'east' | 'recovery' | 'mine';

const entries = [
  ['field','deploy','自由沙盒','SANDBOX','M1 19 9 5l5 9 3-5 6 10H1Zm6-10 3 3 2-2'],
  ['lake','lake','寒湖复航','FROST LAKE','M3 16q3-3 6 0t6 0 6 0M3 20q3-3 6 0t6 0 6 0M8 13l2-6h4l2 6M8 7l4-4 4 4H8ZM2 5l3 1m14 0 3-1'],
  ['east','east','东线旧城','EAST LINE','M3 21V8l7-4v17m0-9 6-3v12m0-7 5 2v5M1 21h22M6 11v2m0 2v2'],
  ['astra','astra','首领挑战','ASTRA','M11 3l2 7 8 2-8 2-2 8-2-8-7-2 7-2zM19 1v6m-3-3h6'],
  ['recovery','recovery','07 检修院','RECOVERY','M3 20V9l6 4V9l6 4V3h4l2 17H3ZM7 16h2m3 0h2'],
  ['mine','mine','04 深井采掘场','QUARRY','M2 3h20M6 3v18m12-18v18M6 5l12 7-12 7m12-14L6 12l12 7M2 21h20'],
] as const;

export function launchHint(site:Destination, lit:boolean) {
  const hints:Record<Destination,string> = {
    field:'初次推荐 · 去寒湖冻住浮环中的水',
    lake:'三处机关 · 冰面与木箱都能托住浮环',
    east:lit ? '旧城暖窗已点灯 · 回访领取双份补给' : '给旧城留一盏灯 · 交付 4 份谷物',
    astra:'挑战 Astra · 胜利后可切换干员',
    recovery:'建家、经营、抢修 · F 打开检修台',
    mine:'下井探索 · 完成两道联锁恢复供电',
  };
  return hints[site];
}

function icon(path: string) {
  return `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="${path}"/></svg>`;
}

// The silhouette and letter spacing stay the same on file:// and on the web.
const wordmark = `<svg viewBox="0 0 663 100" aria-hidden="true">
  <g transform="translate(14) skewX(-8)" fill="currentColor" fill-rule="evenodd">
    <path d="M0 0h29l11 58L55 0h24l14 58L105 0h28l-26 100H80L67 47l-14 53H26Z"/>
    <path d="M140 0h28v100h-28ZM180 0h28v77h47v23h-75Z"/>
    <path d="M263 0h42q53 0 53 50t-53 50h-42ZM291 24v52h14q24 0 24-26t-24-26Z"/>
    <path d="M346 100 391 0h30l34 100h-30l-5-17h-36l-7 17Zm47-39h21l-9-30Z"/>
    <path d="M460 0h48q37 0 37 34 0 22-18 30l22 36h-32l-18-31h-11v31h-28ZM488 23v24h16q13 0 13-12t-13-12Z"/>
    <path transform="translate(555)" d="M0 0h28v38L60 0h34L53 46l41 54H59L34 65l-6 7v28H0Z"/>
  </g></svg>`;

export class TitleDesk {
  private readonly progress = new DeploymentProgress();
  private readonly load = document.getElementById('wa-boot')!;
  private readonly meter = this.load.querySelector('progress')!;
  private readonly panel: HTMLElement;
  private readonly buttons: HTMLButtonElement[];
  private selected = 0;
  private lit = false;
  private ready = false;
  launchMode:LaunchMode = 'journey';
  villageLaunch?:'maplevale'|'outpost07'|'quarry04'|'whitecove';
  private readonly villageMenu:HTMLSelectElement;
  wireLaunch=false;
  private readonly wireButton:HTMLButtonElement;
  private primary?: HTMLButtonElement;
  private recommended = true;
  private hint?: HTMLElement;

  private get hintText() {
    if (this.recommended && this.primary && document.getElementById('wa-sample-back'))return '阶段试玩 · 可随时返回正式档';
    if (this.recommended && this.primary) return this.primary.id === 'wa-continue-btn'
      ? '续接正式档 · 从 07 检修院出发' : '初次推荐 · 先去寒湖，通桥后选路线';
    return this.selected === 0 ? '自由探索 · 与旅程共用正式存档' : launchHint(entries[this.selected][0],this.lit);
  }
  get quarryPreview() { return entries[this.selected][0]==='mine'; }
  get preview() {
    const selected = entries[this.selected][0];
    return selected === 'recovery' || selected === 'mine' ? 'east' : selected;
  }

  constructor(root: HTMLElement, records: FieldRecords, start: (id:Destination) => void) {
    const title = root.querySelector<HTMLElement>('#wa-title')!;
    const { beacons, discoveries, bestMs } = records.snapshot;
    title.insertAdjacentHTML('afterbegin',`
      <div class="wa-station">
        <svg width="42" viewBox="0 0 38 32" aria-hidden="true">
          <path fill="currentColor" d="M0 30 14 4l4 7L8 30zm11 0L26 2l12 28h-8l-5-13-7 13z"/>
          <path fill="#ffdf00" d="M21 30l4-7 3 7z"/>
        </svg>
        <span>PRTS <i></i> V2 · M3</span><b class="wa-version">R47</b>
      </div>
      <section class="wa-title-panel" aria-label="选择模式">
        <h1 class="wa-logo" aria-label="WildArk">${wordmark}</h1>
        <div class="wa-kicker">泰拉高原 <i>/</i> 旧城遗址</div>
        <div class="wa-destinations">
          <div class="wa-site-hint" aria-live="polite"></div>
          <div class="wa-main-launch"></div>
          <button class="wa-deploy-btn" id="wa-deploy-btn" disabled>
            ${icon(entries[0][4])}自由沙盒<span>SANDBOX</span>${icon('M2 12h19m-7-7 7 7-7 7')}
          </button>
          <section class="wa-missions" aria-label="章节与演练">
            <header>
              <select id="wa-village-select" aria-label="聚落踏勘" disabled>
                <option value="" disabled selected>聚落踏勘</option>
                <option value="maplevale">03　枫蜜农庄</option>
                <option value="outpost07">02　工程营房</option>
                <option value="quarry04">05　矿工营地</option>
                <option value="whitecove">07　白汀湾</option>
              </select>
              <button type="button" id="wa-wire-btn" disabled title="从协议核心向东，为河岸灌溉泵供电">
                ${icon('M13 2 4 14h7l-1 8 10-13h-8z')}07 拉电线
              </button>
            </header>
            <div>${entries.slice(1).map(([,id,label,,path],i) =>
              `<button class="wa-deploy-btn" id="wa-${id}-btn" aria-label="${label}" title="${label}" disabled>
              ${icon(path)}${['寒湖','旧城','首领','07 院','04 井'][i]}</button>`).join('')}</div>
          </section>
        </div>
      </section>
      <aside class="wa-records" aria-label="PRTS 战地纪录">
        <header>长期纪录 <span>FIELD LOG</span></header>
        <div data-mode="field">${icon('M7 3h10m-7 0v7l-6 9 1 2h14l1-2-6-9V3M8 14h8')}
          实验发现 <b>${discoveries}<small> / ${experimentCount}</small></b></div>
        <div data-mode="lake">${icon('M5 20h14m-12 0 4-12h2l4 12M9 15h6M8 4a5 5 0 0 0 0 6m8-6a5 5 0 0 1 0 6M5 2a8 8 0 0 0 0 10M19 2a8 8 0 0 1 0 10')}
          区域信标 <b id="wa-beacon-log" data-previous="${beacons}">${beacons}<small> / 3</small></b></div>
        <div data-mode="east">${icon('M4 21V7l8-4v18m0-10 8-3v13M1 21h22')}
          东线手记 <b id="wa-east-record">${readPages().size}<small> / 4</small></b></div>
        <div data-mode="astra">${icon('M9 2h6M12 9v5l3 1m2-8 2-2M4 14a8 8 0 1 1 16 0 8 8 0 0 1-16 0')}
          Astra 最快 <b>${formatBest(bestMs)}</b></div>
        <div data-mode="recovery">${icon('M12 2C11 6 5 10 5 15a7 7 0 0 0 14 0c0-5-6-9-7-13Z')}
          复苏计划 <b id="wa-recovery-record">首泵通水</b></div>
        <div data-mode="mine">${icon('M3 5h18L17 11h-3v8h-4v-8H7Z')}
          初见台 <b>−12 m</b></div>
      </aside>
      <footer class="wa-desk">
        <span>明日方舟非官方同人作品　·　免费非营利</span>
        <button id="wa-study-open" aria-haspopup="dialog">试玩记录</button>
        <button id="wa-save-info" aria-haspopup="dialog">存档说明</button>
        <button id="wa-credits" aria-haspopup="dialog">开源致谢与许可</button>
        <button id="wa-vista" aria-keyshortcuts="P">${icon('M2 8V3h6m8 0h6v5M2 16v5h6m8 0h6v-5M5 16l5-7 4 5 2-2 3 4')}观景 <kbd>P</kbd></button>
        <button data-fullscreen aria-keyshortcuts="F">全屏 F</button>
      </footer>`);
    this.hint = title.querySelector<HTMLElement>('.wa-site-hint')!;
    this.panel = title.querySelector('.wa-title-panel')!;
    this.buttons = Array.from(this.panel.querySelectorAll<HTMLButtonElement>('.wa-deploy-btn'));
    this.villageMenu=title.querySelector<HTMLSelectElement>('#wa-village-select')!;
    this.villageMenu.onchange=()=>{
      const {value}=this.villageMenu;
      if(value==='maplevale'||value==='outpost07'||value==='quarry04'||value==='whitecove'){
        this.villageLaunch=value;
        this.launchMode='chapter';
        start('field');
      }
    };
    this.wireButton=title.querySelector<HTMLButtonElement>('#wa-wire-btn')!;
    this.wireButton.onclick=()=>{
      this.launchMode='chapter';
      this.wireLaunch=true;
      start('recovery');
    };
    this.recommend = this.bindDestinations(root,title,start);
    this.mountCredits(root);
    this.createContinue = hasSave => {
      const panel = document.createElement('section');
      panel.className = 'wa-continue';
      panel.innerHTML = '<small></small><strong></strong>';
      title.querySelector('.wa-records')!.before(panel);
      const main = document.createElement('button');
      main.className = 'wa-deploy-btn';
      main.id = hasSave ? 'wa-continue-btn' : 'wa-journey-btn';
      main.disabled = !this.ready;
      main.innerHTML = icon(hasSave ? 'M4 4h11l5 5v11H4ZM8 4v6h8V6M8 20v-6h8v6' : 'M3 21 12 2l9 19-9-5zM12 16V9') +
        (hasSave ? '继续游戏<span>RESUME</span>' : '开始旅程<span>PROLOGUE</span>') + icon('M2 12h19m-7-7 7 7-7 7');
      this.primary = main;
      title.querySelector('.wa-main-launch')!.append(main);
      main.onfocus = () => this.recommend();
      main.onpointerenter = e => {
        if (e.pointerType !== 'mouse' || main.disabled) return;
        if (this.buttons.includes(document.activeElement as HTMLButtonElement)) main.focus();
        else this.recommend();
      };
      main.onclick = () => {
        this.launchMode = hasSave ? 'continue' : 'journey';
        start(hasSave ? 'recovery' : 'field');
      };
      this.recommend();
      return panel;
    };
  }

  private readonly createContinue: (hasSave:boolean) => HTMLElement;
  private readonly recommend: () => void;

  bindProgress(controller: Pick<RecoveryController,'state'|'store'|'loadWarning'>) {
    const {state,store,loadWarning} = controller;
    this.lit = !!state.homestead?.stops[1]?.restored;
    const summary = this.createContinue(store.hasProgress);
    const e=state.expedition;
    const counter=document.getElementById('wa-beacon-log');
    if(counter)counter.innerHTML=String(Number(counter.dataset.previous)+Number(!!e?.beacon))+'<small> / 4</small>';
    const progress = nextStep(state);
    summary.querySelector('small')!.textContent = store.hasProgress ? store.saveLabel : '初次外勤 · 正式存档';
    summary.querySelector('strong')!.textContent = loadWarning || (store.hasProgress ? progress : '探索、建造与复苏进度自动保存在本机');
    summary.classList.toggle('wa-save-warning',!!loadWarning);

    const modal = document.createElement('dialog');
    modal.className='wa-glass wa-save-info';
    modal.setAttribute('aria-labelledby','wa-save-heading');
    modal.innerHTML=`<header><h2 id="wa-save-heading">R47 · 存档与恢复</h2><button autofocus aria-label="关闭">×</button></header>
      <p></p>
      <dl><dt>本局野外</dt><dd>Backspace 或刷新会重置散件、战斗和角色位置。倒地按 N 可保留本局进度复归。</dd>
      <dt>长期纪录</dt><dd>实验发现、点亮过的信标、手记和挑战纪录保存在本机。</dd>
      <dt>正式存档</dt><dd>寒湖机关、栈桥、高原信标、谐振核心、东线探索与建筑、库存、产线及复苏进度自动保存。继续游戏从 07 检修院安全出发。护车中途离开会保留整备选择，下次到候车牌重新发车。可在检修台导出 JSON 备份。</dd>
      <dt>临时委托</dt><dd>试玩与正式档分开。雨夜按 Home 手动暂存，下次到检修台续接。其他样板不保存。刷新会丢失未暂存的改动。</dd></dl>`;
    modal.querySelector('p')!.textContent = [store.saveLabel,store.hasProgress ? progress : '',loadWarning].filter(Boolean).join('　');
    document.getElementById('app')!.append(modal);
    document.getElementById('wa-save-info')!.onclick = () => modal.showModal();
    modal.querySelector('button')!.onclick = () => modal.close();
    modal.onkeydown = e => e.stopPropagation();
  }

  private bindDestinations(root: HTMLElement, title: HTMLElement, start: (id:Destination) => void) {
    const rows = title.querySelectorAll<HTMLElement>('[data-mode]');
    let pending = 0;
    const select = (index: number, recommended = false) => {
      clearTimeout(pending);
      this.selected = index;
      this.recommended = recommended;
      this.hint!.textContent = this.hintText;
      this.primary?.setAttribute('aria-current',String(recommended));
      this.buttons.forEach((b,i) => {
        b.setAttribute('aria-current',String(!recommended && index===i));
        rows[i].classList.toggle('current',index===i);
      });
    };
    select(0);
    this.buttons.forEach((button,index) => {
      button.onpointerenter = e => {
        if (e.pointerType === 'mouse' && !button.disabled) {
          clearTimeout(pending);
          pending = window.setTimeout(() => {
            // Enter must always activate the highlighted mode after switching input devices.
            if (document.activeElement !== button && (document.activeElement === this.primary || this.buttons.includes(document.activeElement as HTMLButtonElement)))
              button.focus({preventScroll:true});
            else select(index);
          },125);
        }
      };
      button.onpointerleave = () => clearTimeout(pending);
      button.onfocus = () => select(index);
      // A click or a tap deploys the requested mode even during hover delay.
      button.onclick = () => {
        clearTimeout(pending);
        this.launchMode = index === 0 ? 'sandbox' : 'chapter';
        start(entries[index][0]);
      };
    });
    document.addEventListener('keydown', e => {
      if (title.classList.contains('hidden')) return;
      // Keep Tab in the browser while the game would otherwise open the wheel.
      if (e.code === 'Tab') { e.stopPropagation(); return; }
      if (title.classList.contains('viewing') || e.isComposing || e.altKey || e.ctrlKey || e.metaKey ||
          e.defaultPrevented || root.querySelector('dialog[open], #wa-weather[aria-expanded=true]')) return;
      const button = document.activeElement;
      const choices = this.primary ? [this.primary,...this.buttons] : this.buttons;
      const index = choices.indexOf(button as HTMLButtonElement);
      const active = this.recommended && this.primary ? 0 : this.selected + Number(!!this.primary);
      if (index < 0 && button !== document.body) return;
      if (index < 0 && e.code === 'Enter' && !e.repeat) {
        e.preventDefault();
        e.stopPropagation();
        choices[active].click();
        return;
      }
      const dir = e.code === 'ArrowDown' ? 1 : e.code === 'ArrowUp' ? -1 : 0;
      if (!dir) return;
      e.preventDefault();
      e.stopPropagation();
      choices[(active + dir + choices.length) % choices.length].focus();
    });
    return () => select(0,true);
  }

  private mountCredits(root: HTMLElement) {
    const credits = document.createElement('dialog');
    credits.className = 'wa-glass wa-notices';
    credits.setAttribute('aria-labelledby','wa-credits-label');
    credits.innerHTML = `
      <header><div><small>WILDARK &nbsp; / &nbsp; CREDITS</small><h2 id="wa-credits-label">开源致谢与许可</h2></div>
        <button type="button" aria-label="关闭致谢" autofocus>×</button></header>
      <p>WildArk 是免费、非营利的《明日方舟》同人实验项目。原作相关名称与形象归原权利方所有。</p>
      <p>Three.js 与 MeshoptDecoder 采用 MIT 许可，Rapier 物理引擎采用 Apache 2.0 许可。</p>
      <p>高原云海的光照思路参考了 Inigo Quilez 的《Rainforest》。场景材质和特效遮罩由项目脚本本地生成。</p>
      <details><summary>查看第三方许可原文</summary><pre tabindex="0"></pre></details>`;
    root.append(credits);
    const detail = credits.querySelector('details')!;
    const text = detail.querySelector('pre')!;
    detail.ontoggle = async () => {
      if (detail.open && !text.dataset.ready) {
        try { text.textContent = (await import('../core/Notices')).notices; text.dataset.ready = 'true'; }
        catch { text.textContent = '许可文件未能载入，请重新打开后重试。'; }
      }
    };
    root.querySelector<HTMLButtonElement>('#wa-credits')!.onclick = () => credits.showModal();
    credits.querySelector('button')!.onclick = () => credits.close();
    credits.onkeydown = e => e.stopPropagation();
    credits.onclose = () => { detail.open = false; };
  }

  transfer(event: ProgressEvent) {
    this.progress.transfer(event.loaded,event.total);
    this.render();
  }

  terrainReady() {
    this.progress.readyTerrain();
    this.render();
  }

  fallback() {
    this.progress.useFallback();
    this.render();
  }

  firstPaint() {
    if (this.load.isConnected) this.panel.append(this.load);
  }

  complete() {
    this.ready = true;
    this.load.remove();
    this.buttons.forEach(b => b.disabled = false);
    this.villageMenu.disabled=false;
    this.wireButton.disabled=false;
    if (this.primary) this.primary.disabled = false;
  }

  private render() {
    const { label, percent } = this.progress.status;
    this.load.querySelector('span')!.textContent = label;
    this.load.querySelector('b')!.textContent = percent === undefined ? '' : `${percent}%`;
    if (percent === undefined) this.meter.removeAttribute('value');
    else this.meter.value = percent;
  }
}
