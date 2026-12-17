import { afterEach, describe, expect, it, vi } from 'vitest';
import { Color } from 'three';
import { OperatorSwitch } from '../src/player/OperatorSwitch';
import { FieldRecords } from '../src/core/FieldRecords';
import { InputManager } from '../src/core/InputManager';

function storage(bestMs?: number) {
  let item = JSON.stringify({bestMs});
  vi.stubGlobal('localStorage',{ getItem:()=>item, setItem:(_key:string,v:string)=>{item = v;} });
}
afterEach(() => vi.unstubAllGlobals());

describe('playable Astra', () => {
  it('accepts an existing clear and persists a new victory even if the clock was invalidated', () => {
    storage(12345);
    expect(new FieldRecords().astraUnlocked).toBe(true);
    storage();
    const book = new FieldRecords();
    const boss = {state:{hp:900,destroyed:false}};
    book.fight(.25,boss,true,false,false);
    book.observeAstra(boss,true);
    expect(book.astraUnlocked).toBe(false);
    book.fight(.25,boss,false,false,false);
    boss.state = {hp:0,destroyed:true};
    expect(book.observeAstra(boss,true)).toBe(true);
    expect(book.observeAstra(boss,true)).toBe(false);
    expect(new FieldRecords().astraUnlocked).toBe(true);
    expect(new FieldRecords().snapshot.bestMs).toBeNull();
  });

  it('rejects a silent retirement, a corpse, a reset and a double KO', () => {
    storage(-1);
    const book = new FieldRecords();
    for (const cause of ['removed','reset','dead','tie','stillAlive']) {
      const boss = {state:{hp:100,destroyed:false}, removedSilently:cause==='removed'};
      if (cause!=='dead') book.observeAstra(boss,true);
      if (cause==='reset') book.observeAstra(undefined,true);
      boss.state = {hp:cause==='stillAlive' ? 20 : 0,destroyed:true};
      book.observeAstra(boss,cause!=='tie');
      book.observeAstra(boss,true);
      expect(book.astraUnlocked,cause).toBe(false);
    }
    expect(new FieldRecords().astraUnlocked).toBe(false);
  });

  it('does not apply a delayed choice after cancellation or death and advances only the active rig', async () => {
    const hero = {activate:vi.fn(),deactivate:vi.fn(),update:vi.fn()};
    const rabbit = {update:vi.fn()}, sun = new Color();
    const actor = {hp:5,locomotion:'grounded' as const};
    const build = vi.fn(async ()=>hero);
    const roster = new OperatorSwitch(build);
    const first = roster.toggle();
    expect(roster.pending).toBe(true);
    roster.toggle();
    await first;
    roster.commit(actor);
    expect(hero.activate).not.toHaveBeenCalled();
    roster.update(.1,sun,rabbit);
    expect(rabbit.update).toHaveBeenCalledOnce();
    roster.toggle();
    expect(roster.commit({...actor,hp:0})).toBeUndefined();
    expect(roster.commit(actor)).toBeUndefined();
    roster.toggle();
    expect(roster.commit(actor)).toBe('astra');
    roster.update(.05,sun,rabbit);
    expect(hero.update).toHaveBeenCalledWith(.05,sun);
    expect(rabbit.update).toHaveBeenCalledOnce();
    roster.cancel();
    expect(roster.asAstra).toBe(true);
    roster.toggle();
    expect(roster.commit(actor)).toBe('rabbit');
    expect(hero.deactivate).toHaveBeenCalledOnce();
    expect(build).toHaveBeenCalledOnce();
  });

  it('recovers from a failed playable model load and never activates during defeat preview', async () => {
    const swap = new OperatorSwitch(vi.fn(async()=>({activate:vi.fn(),deactivate:vi.fn(),update:vi.fn()}))
      .mockRejectedValueOnce(new Error('missing')));
    const actor = {hp:3,locomotion:'grounded' as const};
    await swap.toggle();
    expect(swap.commit(actor)).toBe('failed');
    expect(swap.asAstra).toBe(false);
    await swap.toggle();
    swap.commit({hp:3,locomotion:'defeated'});
    expect(swap.asAstra).toBe(false);
    swap.toggle();
    expect(swap.commit(actor)).toBe('astra');
  });

  it('handles B once per keypress without consuming browser shortcuts', () => {
    vi.stubGlobal('window',new EventTarget());
    vi.stubGlobal('document',new EventTarget());
    const input = new InputManager(new EventTarget() as HTMLElement);
    for (const params of [{repeat:true},{altKey:true},{metaKey:true},{ctrlKey:true},{}]) {
      window.dispatchEvent(Object.assign(new Event('keydown'),{code:'KeyB'},params));
      expect(input.sample(.02).operatorPressed).toBe(!Object.keys(params).length);
      expect(input.sample(.02).operatorPressed).toBe(false);
    }
  });
});
