import { vistas } from '../visuals/VistaCamera';
import './vista.css';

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
    const [previous, next, clean, frame, back] = bar.querySelectorAll('button');
    const label = bar.querySelector('b')!;
    const step = (by: number) => {
      this.index = (this.index + by + vistas.length) % vistas.length;
      label.textContent = this.shot.name;
    };
    const changeFrame = () => {
      this.near = !this.near;
      frame.textContent = this.near ? 'V 纯景' : 'V 旅人';
    };
    frame.onclick = changeFrame;
    const toggle = () => {
      this.active = title.classList.toggle('viewing');
      title.classList.remove('clean');
      step(0);
      (this.active ? next : launch).focus({preventScroll:true});
    };
    launch.onclick = back.onclick = toggle;
    previous.onclick = () => step(-1);
    next.onclick = () => step(1);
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
      else if (this.active && e.code === 'ArrowLeft') step(-1);
      else if (this.active && e.code === 'ArrowRight') step(1);
      else return;
      e.preventDefault();
      e.stopPropagation();
    });
  }
}
