import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FieldRecords } from '../src/core/FieldRecords';
import { TitleDesk } from '../src/ui/TitleDesk';

function setup(withMine = false) {
  const doc = Object.assign(new EventTarget(), {
    body: {}, activeElement: {} as object,
    getElementById: () => ({querySelector: () => ({}), remove() {}, append() {}, dataset:{previous:'0'}}),
    createElement: () => ({
      querySelector: () => ({querySelector: () => ({})}), setAttribute() {}, classList:{toggle() {}},
      disabled:true, onclick() {}, click() { if (!this.disabled) this.onclick(); },
    }),
  });
  doc.activeElement = doc.body;
  vi.stubGlobal('document',doc);
  vi.stubGlobal('window',globalThis);
  const buttons = ['field','lake','east','astra','recovery',...(withMine ? ['mine']:[])].map(() => ({
    disabled:true, current:'', onfocus() {}, onclick() {}, onpointerleave() {},
    onpointerenter(_e:{pointerType:string}) {},
    setAttribute(key:string,value:string) { if (key === 'aria-current') this.current = value; },
    focus() { if (!this.disabled) { doc.activeElement = this; this.onfocus(); } },
    click() { if (!this.disabled) this.onclick(); },
  }));
  const rows = buttons.map(() => ({classList:{toggle:vi.fn()}}));
  const classes = new Set<string>();
  const title = {
    classList:{contains:(id:string) => classes.has(id)}, insertAdjacentHTML() {}, querySelectorAll: () => rows,
    querySelector: () => ({querySelectorAll: () => buttons, before() {}, append() {}}),
  };
  const root = {
    append() {}, modal:false,
    querySelector(id:string) {
      if (id === '#wa-title') return title;
      return id === '#wa-credits' ? {} : this.modal;
    },
  };
  const start = vi.fn();
  const desk = new TitleDesk(root as unknown as HTMLElement,new FieldRecords(),start);
  function press(code:string) {
    const event = Object.assign(new Event('keydown',{cancelable:true}),{code});
    doc.dispatchEvent(event);
    return event.defaultPrevented;
  }
  return {desk,buttons,rows,press,start,doc,root,classes};
}

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('live destination previews', () => {
  it('ignores crossing the menu quickly, touch hover and movement while loading', () => {
    const {desk,buttons,rows,start} = setup();
    const [,lake,east,astra] = buttons;
    lake.onpointerenter({pointerType:'mouse'});
    vi.advanceTimersByTime(250);
    desk.complete();
    astra.onpointerenter({pointerType:'touch'});
    lake.onpointerenter({pointerType:'mouse'});
    lake.onpointerleave();
    vi.advanceTimersByTime(250);
    expect(desk.preview).toBe('field');
    east.onpointerenter({pointerType:'mouse'});
    vi.advanceTimersByTime(250);
    expect(desk.preview).toBe('east');
    expect(rows[2].classList.toggle).toHaveBeenLastCalledWith('current',true);
    astra.onpointerenter({pointerType:'mouse'});
    vi.advanceTimersByTime(250);
    expect(desk.preview).toBe('astra');
    expect(buttons.map(b=>b.current)).toEqual(['false','false','false','true','false']);
    expect(rows[3].classList.toggle).toHaveBeenLastCalledWith('current',true);
    expect(start).not.toHaveBeenCalled();
    lake.onpointerenter({pointerType:'mouse'});
    lake.click();
    expect(start).toHaveBeenCalledExactlyOnceWith('lake');
  });

  it('reaches the mine by keyboard and wraps back to the original five destinations', () => {
    const {desk,buttons,press,start,doc}=setup(true);
    desk.complete();
    press('ArrowUp');
    expect(doc.activeElement).toBe(buttons[5]);
    expect(desk.preview).toBe('east');
    buttons[5].click();
    expect(start).toHaveBeenCalledExactlyOnceWith('mine');
    press('ArrowUp');
    expect(doc.activeElement).toBe(buttons[4]);
  });

  it('shares the east preview with the yard but deploys to the yard', () => {
    const {desk,buttons,press,rows,start,doc} = setup();
    desk.complete();
    press('ArrowUp');
    expect(doc.activeElement).toBe(buttons[4]);
    expect(rows[4].classList.toggle).toHaveBeenLastCalledWith('current',true);
    expect(desk.preview).toBe('east');
    buttons[4].click();
    expect(start).toHaveBeenCalledExactlyOnceWith('recovery');
  });

  it('syncs focus when changing input and leaves Tab, other modes and dialogs alone', () => {
    const {desk,buttons,press,doc,root,classes,start} = setup();
    press('Enter');
    expect(start).not.toHaveBeenCalled();
    desk.complete();
    expect(press('Tab')).toBe(false);
    expect(press('ArrowUp')).toBe(true);
    expect(press('ArrowUp')).toBe(true);
    expect(desk.preview).toBe('astra');
    press('ArrowDown');
    press('ArrowDown');
    expect(doc.activeElement).toBe(buttons[0]);
    buttons[1].onpointerenter({pointerType:'mouse'});
    vi.advanceTimersByTime(250);
    expect(doc.activeElement).toBe(buttons[1]);
    doc.activeElement = doc.body;
    root.modal = true;
    expect(press('ArrowUp')).toBe(false);
    root.modal = false;
    classes.add('viewing');
    expect(press('ArrowUp')).toBe(false);
    classes.clear();
    press('Enter');
    expect(start).toHaveBeenCalledExactlyOnceWith('lake');
    classes.add('hidden');
    expect(press('ArrowDown')).toBe(false);
  });
});


describe('journey, resume and free play',() => {
  it.each([false,true])('keeps the default launch separate from sandbox and all six original shortcuts, hasSave=%s', hasProgress => {
    const {desk,buttons,press,start,doc}=setup(true);
    desk.bindProgress({state:{rewards:{}},store:{hasProgress}} as Parameters<TitleDesk['bindProgress']>[0]);
    press('Enter');
    expect(start).not.toHaveBeenCalled();
    desk.complete();
    press('Enter');
    expect(start).toHaveBeenCalledExactlyOnceWith(hasProgress ? 'recovery' : 'field');
    expect(desk.launchMode).toBe(hasProgress ? 'continue' : 'journey');
    press('ArrowDown');
    expect(doc.activeElement).toBe(buttons[0]);
    buttons[0].click();
    expect(start).toHaveBeenLastCalledWith('field');
    expect(desk.launchMode).toBe('sandbox');
    buttons[2].click();
    expect(start).toHaveBeenLastCalledWith('east');
    expect(desk.launchMode).toBe('chapter');
  });
});
