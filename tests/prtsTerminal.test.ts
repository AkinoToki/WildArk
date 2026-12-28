import {afterEach,describe,expect,it,vi} from 'vitest';
import {PrtsTerminal, terminalLocks,terminalShortcut} from '../src/ui/PrtsTerminal';
import type { InputSnapshot } from '../src/core/InputManager';

const field={asGuide:false,asAstra:false,guide:true,astra:true,trial:false};
afterEach(()=>vi.unstubAllGlobals());

function setup() {
  const make = (terminal='') => ({
    dataset:{terminal},disabled:false, onclick(){}, setAttribute(){}, blur(){},
    click(){if(!this.disabled)this.onclick();}, querySelector:()=>({textContent:''}),
  });
  const buttons = new Map<string,ReturnType<typeof make>>();
  const panel = {
    open:false,innerHTML:'',setAttribute(){},showModal(){this.open=true;},close(){this.open=false;},
    querySelectorAll(){
      for(const [,key] of this.innerHTML.matchAll(/data-terminal="(\w+)"/g))buttons.set(key,make(key));
      return [...buttons.values()];
    },
    querySelector(selector:string){return buttons.get(selector.split('"')[1])??make();},
  };
  const launch=make();
  const root={append(){},querySelector:vi.fn().mockReturnValue({prepend(){}})};
  const doc={createElement:(name:string)=>name==='dialog'?panel:launch,querySelector:vi.fn(),addEventListener(){}};
  vi.stubGlobal('document',doc);
  const hooks={
    canOpen:()=>true, read:()=>field, onToggle:vi.fn(),onStory:vi.fn(),onStudy:vi.fn(),
    onRoutes:vi.fn(),onArchive:vi.fn(),onHome:vi.fn(),
  };
  const terminal=new PrtsTerminal(root as unknown as HTMLElement,hooks);
  return {terminal,hooks,launch,doc,root,activate:(action:string)=>buttons.get(action)!.click()};
}

describe('PRTS field terminal',()=>{
  it('keeps Tab for phases and distinguishes freight, network and routes',()=>{
    expect(terminalShortcut('Tab',false)).toBeUndefined();
    expect(terminalShortcut('KeyL',false)).toBe('freight');
    expect(terminalShortcut('KeyL',true)).toBe('network');
    expect(terminalShortcut('KeyJ',false)).toBe('routes');
  });
  it('does not bypass operator recruitment, trial restrictions or guide handover',()=>{
    expect(terminalLocks({...field,guide:false,astra:false,trial:true})).toMatchObject({
      guide:expect.any(String),astra:expect.any(String),story:expect.any(String),home:expect.any(String),
    });
    expect(terminalLocks({...field,asGuide:true}).astra).toMatch(/交接/);
    expect(terminalLocks(field).story).toBeUndefined();
  });
  it('does not steal an existing modal and closes before handing off to another panel',()=>{
    const {doc,terminal,hooks,launch,activate}=setup();
    doc.querySelector.mockReturnValueOnce(true);
    launch.click();
    expect(terminal.isOpen).toBe(false);
    hooks.onStory.mockImplementation(()=>{
      expect(terminal.isOpen).toBe(false);
      expect(terminal.handoff).toBe(true);
    });
    launch.click();
    expect(terminal.isOpen).toBe(true);
    activate('story');
    expect(hooks.onStory).toHaveBeenCalledOnce();
    expect(hooks.onToggle).toHaveBeenLastCalledWith(false,true);
    expect(terminal.handoff).toBe(false);
    launch.click();
    activate('study');
    expect(hooks.onStudy).toHaveBeenCalledOnce();
  });
  it.each([false,true])('keeps the cursor free during a deferred desk transition, opened=%s',async opened=>{
    const {terminal,hooks,launch,activate,root}=setup();
    launch.click();
    activate('build');
    expect(hooks.onToggle).toHaveBeenLastCalledWith(false,true);
    terminal.apply({} as InputSnapshot);
    expect(terminal.handoff).toBe(true);
    root.querySelector.mockReturnValueOnce(opened ? {} : null);
    await Promise.resolve();
    expect(terminal.handoff).toBe(false);
    expect(hooks.onToggle).toHaveBeenLastCalledWith(false,opened);
  });
  it.each([
    ['build','buildPressed'],['pack','inventoryPressed'],['atlas','atlasPressed'],
    ['guide','guidePressed'],['astra','operatorPressed'],['network','networkPressed'],
    ['freight','freightPressed'],['hints','toggleHintsPressed'],
  ])('forwards %s through the original input exactly once',(action,property)=>{
    const {terminal,launch,activate}=setup();
    launch.click();
    activate(action);
    const first={} as InputSnapshot,second={} as InputSnapshot;
    terminal.apply(first);
    terminal.apply(second);
    expect(first).toEqual({[property]:true});
    expect(second).toEqual({});
  });
});
