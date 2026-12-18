import { vistas } from '../visuals/VistaCamera';
import './vista.css';

const number = (n: number) => String(n).padStart(2, '0');

export const vistaNavigation = `
  <nav aria-label="观景">
    <div class="wa-view">
      <button aria-label="上一景" aria-keyshortcuts="ArrowLeft">←</button>
      <div aria-live="polite" aria-atomic="true"><small></small><b></b></div>
      <button aria-label="下一景" aria-keyshortcuts="ArrowRight">→</button>
    </div>
    <div class="wa-view-actions">
      <button title="轻点画面恢复">净屏</button>
      <button aria-keyshortcuts="V">V 纯景</button>
      <button aria-keyshortcuts="Escape P">Esc 返回</button>
    </div>
    <div class="wa-spots">${vistas.map(({near},i) =>
      `<button><span>${number(i+1)}</span>${near.name}</button>`).join('')}</div>
  </nav>`;

/** The title stays mounted and owns the camera throughout a viewing session. */
export class Vista {
  active = false;
  index = 0;

  private near = true;
  get shot() { return this.near ? vistas[this.index].near : vistas[this.index].far; }

  constructor(root: HTMLElement) {
    const title = root.querySelector<HTMLElement>('#wa-title')!;
    const launch = title.querySelector<HTMLButtonElement>('#wa-vista')!;
    const bar = title.querySelector('nav')!;
    const [previous, next, clean, frame, back, ...stops] = bar.querySelectorAll('button');
    const label = bar.querySelector('b')!;
    const caption = bar.querySelector('small')!;
    const render = () => {
      label.textContent = this.shot.name;
      caption.textContent = `VISTA ${number(this.index+1)} / ${number(vistas.length)} · ${this.near ? '旅人' : '纯景'}`;
      stops.forEach((button,i) => button.setAttribute('aria-current', String(i === this.index)));
    };
    const go = (index: number) => {
      this.index = (index + vistas.length) % vistas.length;
      render();
      stops[this.index].scrollIntoView?.({inline:'nearest',block:'nearest'});
      if (stops.includes(document.activeElement as HTMLButtonElement)) stops[this.index].focus();
    };
    stops.forEach((button,i) => button.onclick = () => go(i));
    const changeFrame = () => {
      this.near = !this.near;
      frame.textContent = this.near ? 'V 纯景' : 'V 旅人';
      render();
    };
    frame.onclick = changeFrame;
    const toggle = () => {
      this.active = title.classList.toggle('viewing');
      title.classList.remove('clean');
      render();
      (this.active ? next : launch).focus({preventScroll:true});
    };
    launch.onclick = back.onclick = toggle;
    previous.onclick = () => go(this.index - 1);
    next.onclick = () => go(this.index + 1);
    clean.onclick = () => title.classList.add('clean');
    title.addEventListener('click', e => {
      if (e.target === title) title.classList.remove('clean');
    });

    // Listen before the weather and FX menus process Esc, so it closes only
    // the topmost menu. Leave native select navigation and browser shortcuts alone.
    document.addEventListener('keydown', e => {
      if (title.classList.contains('hidden') || e.defaultPrevented || e.isComposing ||
          e.altKey || e.ctrlKey || e.metaKey || e.repeat || root.querySelector('.wa-env-bar [aria-expanded="true"]') ||
          (e.target as HTMLElement).matches?.('input,select,textarea,[contenteditable]')) return;
      if (this.active) title.classList.remove('clean');
      if (e.code === 'KeyP' || (this.active && e.code === 'Escape')) toggle();
      else if (this.active && e.code === 'KeyV') changeFrame();
      else if (this.active && e.code === 'ArrowLeft') go(this.index - 1);
      else if (this.active && e.code === 'ArrowRight') go(this.index + 1);
      else return;
      e.preventDefault();
      e.stopPropagation();
    });
  }
}
