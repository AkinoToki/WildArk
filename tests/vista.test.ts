import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Vista } from '../src/ui/Vista';

const key = (code: string, options = {}) => {
  const event = Object.assign(new Event('keydown', { cancelable: true }), { code }, options);
  document.dispatchEvent(event);
  return event.defaultPrevented;
};

function title() {
  const classes = new Set<string>();
  const button = () => ({ focus: vi.fn(), onclick: () => {} });
  const launch = button(), previous = button(), next = button(), clean = button(), back = button(), frame = { ...button(), textContent: "V 纯景" };
  const label = {textContent:''};
  const caption = {textContent:''};
  const stops = Array.from({length:9}, () => ({...button(), setAttribute:vi.fn()}));
  const nav = {
    querySelectorAll: () => [previous,next,clean,frame,back,...stops],
    querySelector: (selector:string) => selector === 'b' ? label : caption,
  };
  const title = Object.assign(new EventTarget(), {
    classList: {
      contains: (name: string) => classes.has(name),
      toggle: (name: string) => classes.has(name) ? !classes.delete(name) : !!classes.add(name),
      add: (name: string) => classes.add(name),
      remove: (name: string) => classes.delete(name),
    },
    querySelector: (selector: string) => selector === 'nav' ? nav : launch,
  });
  const root = {
    menuOpen: false,
    querySelector(selector: string) { return selector === '#wa-title' ? title : this.menuOpen; },
  };
  const vista = new Vista(root as unknown as HTMLElement);
  return { vista, stops, caption, root, title, classes, launch, next, previous, label, back, clean, frame };
}

beforeEach(() => { vi.stubGlobal('document', new EventTarget()); });
afterEach(() => { vi.unstubAllGlobals(); });

describe('title viewing controls', () => {
  it('cycles the highland and east presets in both directions and restores title shortcuts on exit', () => {
    const {vista, launch, next, previous, label, back} = title();
    expect(key('ArrowRight')).toBe(false);
    expect(key('KeyP')).toBe(true);
    expect(vista.active).toBe(true);
    expect(label.textContent).toBe('风过高原');
    expect(key('ArrowLeft')).toBe(true);
    expect(label.textContent).toBe('空中水庭');
    previous.onclick();
    expect(label.textContent).toBe('白汀湾');
    previous.onclick();
    expect(label.textContent).toBe('光隙船坞');
    for (const name of ['逐云台地','倒悬街谷','树庭事务所','远山云海']) {
      previous.onclick();
      expect(label.textContent).toBe(name);
    }
    previous.onclick();
    expect(label.textContent).toBe('寒湖映天');
    for (let i=0;i<7;i++) next.onclick();
    key('ArrowRight');
    expect(vista.index).toBe(0);
    back.onclick();
    expect(launch.focus).toHaveBeenCalledTimes(1);
    expect(vista.active).toBe(false);
    launch.onclick();
    expect(key('Escape')).toBe(true);
    expect(vista.active).toBe(false);
  });

  it('keeps direct selection, arrows and the displayed camera in sync', () => {
    const {vista, stops, caption, label, frame, launch} = title();
    launch.onclick();
    stops[2].onclick();
    expect(vista.index).toBe(2);
    expect(caption.textContent).toBe('VISTA 03 / 09 · 旅人');
    frame.onclick();
    stops[1].onclick();
    expect(caption.textContent).toBe('VISTA 02 / 09 · 纯景');
    expect(label.textContent).toBe('寒湖映天');
    expect('traveller' in vista.shot).toBe(false);
    key('ArrowLeft');
    stops.forEach((stop,i) =>
      expect(stop.setAttribute).toHaveBeenLastCalledWith('aria-current', String(i===0)));
    expect(label.textContent).toBe(vista.shot.name);
  });

  it('pairs labels with nine distinct, stable camera poses', () => {
    const {vista, label} = title();
    key('KeyP');
    const first = vista.shot;
    const views = new Set<string>();
    for (let i=0; i<9; i++) {
      const {name,position,target,fov} = vista.shot;
      expect(name).toBe(label.textContent);
      if(name==='空中水庭')expect(target[1]).toBeLessThan(position[1]);
      else expect(target[1]).toBeGreaterThan(position[1]);
      expect(fov).toBeLessThan(70);
      views.add(position.join(','));
      key('ArrowRight');
    }
    expect(views.size).toBe(9);
    expect(vista.shot).toBe(first);
  });

  it('toggles framing without changing locations, leaving V to roll outside viewing', () => {
    const {vista, frame, classes} = title();
    expect(key('KeyV')).toBe(false);
    key('KeyP');
    const first = vista.shot;
    expect('traveller' in first).toBe(true);
    expect(key('KeyV')).toBe(true);
    expect('traveller' in vista.shot).toBe(false);
    expect(vista.shot.name).toBe(first.name);
    expect(frame.textContent).toBe('V 旅人');
    frame.onclick();
    expect(vista.shot).toBe(first);
    expect(frame.textContent).toBe('V 纯景');
    classes.add('hidden');
    expect(key('KeyV')).toBe(false);
  });

  it('restores a clean frame on tap or exit without leaving scenic mode on tap', () => {
    const {vista, title:overlay, clean, classes} = title();
    key('KeyP');
    clean.onclick();
    expect(classes.has('clean')).toBe(true);
    overlay.dispatchEvent(new Event('click'));
    expect(classes.has('clean')).toBe(false);
    expect(vista.active).toBe(true);
    clean.onclick();
    key('KeyP');
    expect(classes.size).toBe(0);
  });

  it('yields to open menus, time, weather, browser shortcuts and gameplay', () => {
    const {vista, root, classes} = title();
    expect(key('KeyP',{ctrlKey:true})).toBe(false);
    expect(key('KeyP',{repeat:true})).toBe(false);
    key('KeyP');
    for (const code of ['KeyT','KeyY','KeyM']) expect(key(code)).toBe(false);
    root.menuOpen = true;
    for (const code of ['ArrowRight','Escape','KeyP']) expect(key(code)).toBe(false);
    expect(vista.active).toBe(true);
    expect(vista.index).toBe(0);
    root.menuOpen = false;
    key('Escape');
    classes.add('hidden');
    expect(key('KeyP')).toBe(false);
    expect(vista.active).toBe(false);
  });
});
