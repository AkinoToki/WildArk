import './vista.css';

const shots = [
  {name:'风过高原', position:[-8,1.45,-40], target:[-43,15,-52], fov:59},
  {name:'寒湖映天', position:[-14,.96,4.6], target:[-28,8,-18], fov:59},
  {name:'远山云海', position:[20,22,-10], target:[-17,35,-31], fov:54},
] as const;

/** The title stays mounted and owns the camera throughout a viewing session. */
export class Vista {
  active = false;
  index = 0;

  get shot() { return shots[this.index]; }

  constructor(root: HTMLElement) {
    const title = root.querySelector<HTMLElement>('#wa-title')!;
    const launch = title.querySelector<HTMLButtonElement>('#wa-vista')!;
    const bar = title.querySelector('nav')!;
    const [previous, next, clean, back] = bar.querySelectorAll('button');
    const label = bar.querySelector('b')!;
    const step = (by: number) => {
      this.index = (this.index + by + shots.length) % shots.length;
      label.textContent = this.shot.name;
    };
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
      else if (this.active && e.code === 'ArrowLeft') step(-1);
      else if (this.active && e.code === 'ArrowRight') step(1);
      else return;
      e.preventDefault();
    });
  }
}
