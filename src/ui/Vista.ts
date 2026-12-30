import { fovToFocalLength, HERO_FOCAL_MM } from '../cinematic/Lens';
import { ruinVistas, vistas, withVistaLens } from '../visuals/VistaCamera';
import './vista.css';

const number = (n: number) => String(n).padStart(2, '0');
const books = [vistas,ruinVistas];
const wideBooks = books.map(book=>book.map(({near,far})=>({
  near:withVistaLens(near),far:withVistaLens(far),
})));

export const vistaNavigation = `
  <nav aria-label="观景">
    <div class="wa-view">
      <div class="wa-volumes" role="group" aria-label="选择图册">
        <button>原野九景</button>
        <button>遗迹六景</button>
      </div>
      <div class="wa-view-caption">
        <button aria-label="上一景" aria-keyshortcuts="ArrowLeft">←</button>
        <div aria-live="polite" aria-atomic="true"><small></small><b></b></div>
        <button aria-label="下一景" aria-keyshortcuts="ArrowRight">→</button>
      </div>
      <p class="wa-view-place" hidden></p>
    </div>
    <div class="wa-view-actions">
      <button title="轻点画面恢复">净屏</button>
      <button aria-keyshortcuts="V">V 纯景</button>
      <button id="wa-vista-lens">${HERO_FOCAL_MM} mm</button>
      <button aria-keyshortcuts="Escape P">Esc 返回</button>
    </div>
    <div class="wa-spots">${books.map(book => book.map(({near},i) =>
      `<button aria-label="${number(i+1)} ${near.name}"><span>${number(i+1)}</span>${near.name}</button>`).join('')).join('')}</div>
  </nav>`;

/** The title stays mounted and owns the camera throughout a viewing session. */
export class Vista {
  active = false;
  index = 0;

  private near = true;
  private volume = 0;
  private wide = true;
  private get book() { return books[this.volume]; }
  private get preset() { return this.near ? this.book[this.index].near : this.book[this.index].far; }
  get shot() {
    if (!this.wide) return this.preset;
    const pair = wideBooks[this.volume][this.index];
    return this.near ? pair.near : pair.far;
  }

  constructor(root: HTMLElement) {
    const title = root.querySelector<HTMLElement>('#wa-title')!;
    const launch = title.querySelector<HTMLButtonElement>('#wa-vista')!;
    const bar = title.querySelector('nav')!;
    const [previous, next] = bar.querySelectorAll<HTMLButtonElement>('.wa-view-caption button');
    const [clean, frame, lens, back] = bar.querySelectorAll<HTMLButtonElement>('.wa-view-actions button');
    const tabs = bar.querySelectorAll<HTMLButtonElement>('.wa-volumes button');
    const all = Array.from(bar.querySelectorAll<HTMLButtonElement>('.wa-spots button'));
    const pages = [all.slice(0,vistas.length), all.slice(vistas.length)];
    const memory = books.map(() => 0);
    const label = bar.querySelector('b')!;
    const caption = bar.querySelector('small')!;
    const place = bar.querySelector('p')!;
    const render = () => {
      lens.textContent = this.wide ? '原焦段' : `${HERO_FOCAL_MM} mm`;
      lens.title = this.wide ? `恢复原机位（横屏约 ${fovToFocalLength(this.preset.fov).toFixed(1)} mm）`
        : `切换至全画幅 ${HERO_FOCAL_MM} mm`;
      label.textContent = this.shot.name;
      caption.textContent = `VISTA ${number(this.index+1)} / ${number(this.book.length)} · ${this.near ? '旅人' : '纯景'}`;
      place.hidden = this.volume === 0;
      place.textContent = this.volume ? ruinVistas[this.index].place : '';
      tabs.forEach((tab,page) => tab.setAttribute('aria-pressed',String(page===this.volume)));
      pages.forEach((stops,page) => stops.forEach((button,i) => {
        button.hidden = page !== this.volume;
        button.setAttribute('aria-current', String(!button.hidden && i===this.index));
      }));
    };
    const go = (index: number) => {
      this.index = (index + this.book.length) % this.book.length;
      render();
      const stop=pages[this.volume][this.index];
      stop.scrollIntoView?.({inline:'nearest',block:'nearest'});
      if (all.includes(document.activeElement as HTMLButtonElement)) stop.focus({preventScroll:true});
    };
    const select = (page: number) => {
      memory[this.volume] = this.index;
      this.volume = page;
      go(memory[page]);
    };
    tabs.forEach((tab,page) => tab.onclick = () => select(page));
    pages.forEach(stops => stops.forEach((button,i) => button.onclick = () => go(i)));
    const changeFrame = () => {
      this.near = !this.near;
      frame.textContent = this.near ? 'V 纯景' : 'V 旅人';
      render();
    };
    frame.onclick = changeFrame;
    lens.onclick = () => {
      this.wide = !this.wide;
      render();
    };
    const toggle = () => {
      this.wide = true;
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
