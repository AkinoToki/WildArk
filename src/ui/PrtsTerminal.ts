import type { InputSnapshot } from '../core/InputManager';
import './terminal.css';

interface Situation {
  asGuide: boolean;
  asAstra: boolean;
  guide: boolean;
  astra: boolean;
  trial: boolean;
  story?: string;
}

interface TerminalHooks {
  canOpen(): boolean;
  read(): Situation;
  onToggle(open:boolean, handoff:boolean): void;
  onStory(): void;
  onStudy(): void;
  onRoutes(): void;
  onArchive(): void;
  onHome(): void;
}

/** Leave movement, operator availability and building restrictions in the world loop. */
const presses = {
  atlas:'atlasPressed', pack:'inventoryPressed', build:'buildPressed',
  freight:'freightPressed', network:'networkPressed',
  guide:'guidePressed', astra:'operatorPressed', hints:'toggleHintsPressed',
} as const satisfies Record<string,keyof InputSnapshot>;
type Press = keyof typeof presses;
const desks = new Set<Press>(['build','atlas','pack','freight','network']);
type Action = Press | 'story' | 'routes' | 'archive' | 'home' | 'graphics' | 'study' | 'close';

const operations = [
  ['routes','路线与任务','追踪外勤目标','J','M3 19h12a3 3 0 0 0 0-6H9a3 3 0 0 1 0-6h8m-4-4 4 4-4 4M3 16v6'],
  ['archive','实验档案','四相连锁与线索','','M4 4h11l5 5v12H4ZM14 4v6h6M8 13h8m-8 4h5'],
  ['atlas','踏勘地图','营地与旧城来信','O','M2 5l7-2 6 3 7-2v15l-7 2-6-3-7 2ZM9 3v15m6-12v15'],
  ['pack','行囊与装备','随身物资','K','M4 21V9a5 5 0 0 1 5-5h6a5 5 0 0 1 5 5v12ZM9 4V2h6v2M8 21v-8h8v8M9 9h6'],
  ['build','建造与装修','营造台与住宅工坊','I','M2 11 12 3l10 8M5 9v12h14V9m-9 12v-7h4v7'],
  ['home','家事簿','住宅与邻里','','M12 6C10 4 5 3 2 4v15q5-1 10 2 5-3 10-2V4q-6-1-10 2v15M5 9l4 1m-4 3 4 1'],
  ['freight','货运调度','物资与跨区运输','L','M3 5h11v11H3Zm11 3h4l3 4v4h-7M6 16a2 2 0 1 0 2 0m8 0a2 2 0 1 0 2 0'],
  ['network','工程网络','仓储与物流规划','⇧ L','M3 3h7v7H3Zm11 11h7v7h-7ZM6 10v8h8M10 6h8v8'],
] as const;
const keys:Record<string,Action> = {
  KeyJ:'routes', KeyO:'atlas', KeyK:'pack', KeyI:'build', KeyL:'freight', KeyB:'astra',
  KeyU:'guide', KeyG:'graphics', KeyH:'hints', Escape:'close',
};

export function terminalShortcut(code:string,shift:boolean): Action | undefined {
  return shift && code === 'KeyL' ? 'network' : keys[code];
}
export function terminalLocks(s:Situation): Partial<Record<Action,string>> {
  return {
    guide: s.guide ? undefined : '与管理员交谈后解锁',
    astra: !s.astra ? '击败 Z-05 的 Astra 后解锁' : s.asGuide ? '先结束管理员交接' : undefined,
    home: s.trial ? '退出演练后可用' : undefined,
    story: s.trial ? '退出演练后可用' : undefined,
  };
}

const markup = `
  <header><b>PRTS</b><h2 id="wa-terminal-label">外勤终端</h2><span>FIELD CONTROL</span>
    <button data-terminal="close">返回世界 <kbd>Esc</kbd></button></header>
  <div class="wa-term-body">
    <aside>
      <button data-terminal="story" autofocus>
        <small>主线　 /　STORY</small><b>末班车还没到</b><span></span><i aria-hidden="true">→</i>
      </button>
      <h3>小队 <span>OPERATORS</span></h3>
      <strong></strong>
      <button data-terminal="guide"><b></b><kbd>U</kbd><span></span></button>
      <button data-terminal="astra"><b></b><kbd>B</kbd><span></span></button>
    </aside>
    <div class="wa-term-grid">${operations.map(([action,label,hint,key,path])=>`
      <button data-terminal="${action}"><svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="${path}"/></svg><b>${label}</b>${key?`<kbd>${key}</kbd>`:''}<span>${hint}</span></button>`).join('')}
    </div>
  </div>
  <footer><span>世界已暂停</span><button data-terminal="study">试玩记录</button>
    <button data-terminal="hints">操作提示 <kbd>H</kbd></button>
    <button data-terminal="graphics">画面与操作 <kbd>G</kbd></button></footer>`;

export class PrtsTerminal {
  private readonly panel = document.createElement('dialog');
  private readonly trigger = document.createElement('button');
  private pending?: Press;
  handoff = false;

  constructor(private readonly app:HTMLElement, private readonly hooks:TerminalHooks) {
    const { panel, trigger } = this;
    panel.id = 'wa-terminal';
    panel.setAttribute('aria-labelledby','wa-terminal-label');
    panel.innerHTML = markup;
    app.append(panel);
    trigger.id = 'wa-terminal-open';
    trigger.type = 'button';
    trigger.className = 'wa-env-btn';
    trigger.setAttribute('aria-haspopup','dialog');
    trigger.setAttribute('aria-keyshortcuts','Enter');
    trigger.setAttribute('aria-expanded','false');
    trigger.title = 'PRTS 外勤终端 [Enter]';
    trigger.innerHTML = '终端 <kbd>↵</kbd>';
    app.querySelector('.wa-env-bar')!.prepend(trigger);
    trigger.onclick = () => this.open();
    panel.querySelectorAll<HTMLButtonElement>('[data-terminal]').forEach(b=>{
      b.onclick = () => this.activate(b.dataset.terminal as Action);
    });
    panel.oncancel = e => { e.preventDefault(); this.activate('close'); };
    panel.onkeydown = e => {
      e.stopPropagation(); // Tab belongs to the dialog, never to the phase wheel.
      if (e.isComposing || e.altKey || e.ctrlKey || e.metaKey) return;
      const action = terminalShortcut(e.code,e.shiftKey);
      if (!action) return;
      e.preventDefault();
      if (!e.repeat) this.button(action).click();
    };
    document.addEventListener('keydown',e=>{
      if (e.code !== 'Enter' || e.defaultPrevented || e.repeat || e.altKey || e.ctrlKey || e.metaKey ||
          e.isComposing || (e.target !== document.body && !(e.target instanceof HTMLCanvasElement))) return;
      if (this.open()) { e.preventDefault(); e.stopPropagation(); }
    });
  }

  get isOpen() { return this.panel.open; }
  private button(action:Action) {
    return this.panel.querySelector<HTMLButtonElement>(`[data-terminal="${action}"]`)!;
  }
  private open() {
    if (!this.hooks.canOpen() || this.pending || document.querySelector('dialog[open],.wa-wheel.open,#wa-weather[aria-expanded=true]'))
      return false;
    const state = this.hooks.read();
    const locks = terminalLocks(state);
    const detail = (action:Action,text:string) => {
      const button = this.button(action);
      button.disabled = !!locks[action];
      button.querySelector('span')!.textContent = locks[action] ?? text;
    };
    detail('story', state.story && state.story !== '末班车还没到' ? state.story : '打开主线记录');
    detail('home','住宅与邻里');
    detail('guide', state.asGuide ? '切回上一位干员' : '交接操控');
    detail('astra', state.asAstra ? '返回四相施术' : '交接操控');
    this.button('guide').querySelector('b')!.textContent = state.asGuide ? '结束交接' : '管理员';
    this.button('astra').querySelector('b')!.textContent = state.asAstra && !state.asGuide ? '阿米娅' : 'Astra';
    this.panel.querySelector('strong')!.textContent = '当前  /  ' + (state.asGuide ? '管理员' : state.asAstra ? 'Astra' : '阿米娅');
    this.trigger.setAttribute('aria-expanded','true');
    this.hooks.onToggle(true,false);
    this.panel.showModal();
    return true;
  }
  private activate(action:Action) {
    if (!this.isOpen || this.button(action).disabled) return;
    this.panel.close();
    this.trigger.blur();
    this.trigger.setAttribute('aria-expanded','false');
    this.handoff = action !== 'close' && (!(action in presses) || desks.has(action as Press));
    try {
      this.hooks.onToggle(false,this.handoff);
      switch(action) {
        case 'close': return;
        case 'story': return this.hooks.onStory();
        case 'study': return this.hooks.onStudy();
        case 'routes': return this.hooks.onRoutes();
        case 'archive': return this.hooks.onArchive();
        case 'home': return this.hooks.onHome();
        case 'graphics': return this.app.querySelector<HTMLButtonElement>('#wa-fx')!.click();
        default: this.pending = action;
      }
    } finally {
      this.handoff = false;
    }
  }

  /** Delivered once to the same handlers as the corresponding physical key. */
  apply(snap:InputSnapshot) {
    if (!this.pending) return;
    const action = this.pending;
    this.pending = undefined;
    snap[presses[action]] = true;
    if (!desks.has(action)) return;
    // During this frame the existing desk handler either opens a modal or rejects
    // the command (combat, airborne building). Only the latter resumes camera input.
    this.handoff = true;
    queueMicrotask(() => {
      this.handoff = false;
      if (!this.app.querySelector('dialog[open]')) this.hooks.onToggle(false,false);
    });
  }
}
