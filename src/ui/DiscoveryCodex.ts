import { experiments } from '../core/Experiments';
import './codex.css';
import { mountRoutes } from './RouteDesk';
import type { Tracking, RouteState } from './FieldRoute';
import type { Vector3 } from 'three';

/** Only the featured reactions count here. The HUD also tracks other finds. */
export function readCodex(discovered: ReadonlySet<string>) {
  const rows = experiments.map(([id,title,clue,result]) => {
    const done = discovered.has(id);
    return { id, title, done, text: done ? result : clue };
  });
  return { rows, count: rows.filter(row => row.done).length };
}

export class DiscoveryCodex {
  private readonly trigger = document.createElement('button');
  private readonly panel = document.createElement('dialog');
  private readonly renderRoutes: ReturnType<typeof mountRoutes>;
  onTrack?: (id:Tracking)=>void;
  tracking:Tracking = 'auto';

  onToggle?: (open: boolean) => void;

  constructor(app: HTMLElement, private readonly discovered: ReadonlySet<string>,
    private readonly readRoute: () => {state:RouteState;feet:Vector3}) {
    const status = app.querySelector('#wa-core-status')!;
    const count = app.querySelector('#wa-combos')!;
    const { trigger, panel } = this;
    trigger.type = 'button';
    trigger.className = 'wa-codex-tab';
    trigger.title = '外勤路线与实验手册 [J]';
    trigger.setAttribute('aria-haspopup','dialog');
    trigger.setAttribute('aria-label','外勤路线与实验手册');
    trigger.setAttribute('aria-expanded','false');
    trigger.setAttribute('aria-keyshortcuts','J');
    trigger.innerHTML = '<kbd>J</kbd>';
    // Preserve the live nodes written by PrtsHud, including the core upgrade.
    status.before(trigger);
    trigger.append(status,count);

    panel.className = 'wa-codex';
    panel.setAttribute('aria-labelledby','wa-codex-title');
    panel.innerHTML = `
      <section>
        <header>
          <div class="wa-codex-brand">PRTS <i></i> FIELD LAB</div>
          <button type="button" title="收起实验手册 [J / Esc]">返回 <kbd>J</kbd></button>
          <h2 id="wa-codex-title">实验手册</h2>
          <div class="wa-codex-count">精选实验 <b></b> / ${experiments.length}</div>
          <div class="wa-codex-meter" aria-hidden="true"></div>
        </header>
        <ol tabindex="0" aria-label="实验线索与发现"></ol>
      </section>`;
    this.renderRoutes = mountRoutes(panel, id => { this.tracking=id; this.onTrack?.(id); this.close(); });
    app.append(panel);
    for (const node of [trigger,panel]) {
      for (const type of ['pointerdown','pointerup','mousedown','mouseup','click']) {
        node.addEventListener(type,event => event.stopPropagation());
      }
    }
    trigger.addEventListener('click',() => this.toggle());
    panel.querySelector('button')!.addEventListener('click',() => this.close());
    panel.addEventListener('click',event => { if (event.target === panel) this.close(); });
    // Keep native focus navigation while the game normally reserves Tab for the phase wheel.
    panel.addEventListener('keydown',event => { if (event.code === 'Tab') event.stopPropagation(); });
    panel.addEventListener('cancel',event => {
      event.preventDefault();
      this.close();
    });
  }

  get open() { return this.panel.open; }

  toggle(routes=false): void {
    if (this.open) return this.close();
    const {rows,count} = readCodex(this.discovered);
    this.panel.querySelector('.wa-codex-count b')!.textContent = String(count).padStart(2,'0');
    this.panel.querySelector('.wa-codex-meter')!.innerHTML =
      rows.map(row => row.done ? '<i class="done"></i>' : '<i></i>').join('');
    this.panel.querySelector('ol')!.innerHTML = rows.map(({title,done,text},index) => `
      <li class="${done ? 'done' : ''}">
        <span>${String(index+1).padStart(2,'0')}</span>
        <div><b>${title}</b><p>${text}</p></div>
        <i role="img" aria-label="${done ? '已发现' : '待发现'}"></i>
      </li>`).join('');
    const {state,feet} = this.readRoute();
    this.renderRoutes(state,feet,this.tracking,routes);
    this.panel.showModal();
    this.trigger.setAttribute('aria-expanded','true');
    this.onToggle?.(true);
  }

  close(): void {
    if (!this.open) return;
    this.panel.close();
    this.trigger.blur();
    this.trigger.setAttribute('aria-expanded','false');
    this.onToggle?.(false);
  }
}
