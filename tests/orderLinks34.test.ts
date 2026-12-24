import {it,expect,vi} from 'vitest';
import {createHomeTrial,trialHome} from '../src/recovery/world/StormContract';
import {RainPanel} from '../src/recovery/world/RainPanel';
import {stepRecovery} from '../src/recovery/sim/engine';
import {cycleLink} from '../src/recovery/sim/intertie';
it('jumps to the actual shower, then rain or industry without operating a switch',()=>{
  vi.stubGlobal('document',{createElement:()=>({})});
  try {
    const state=createHomeTrial('storm'), home=trialHome(state)!;
    for (let i=0;i<5;i++) stepRecovery(state);
    const panel=new RainPanel();
    panel.toggle(home);
    const before=JSON.stringify(state);
    panel.nav.queue('locateLeak');
    panel.update(state.homestead!,home,0,true,0,undefined,state);
    expect(panel.heading).toContain('23/24');
    expect(panel.node.innerHTML).toContain('2F');
    panel.nav.queue('locateWater');
    panel.update(state.homestead!,home,0,true,0,undefined,state);
    expect(panel.heading).toContain('24/24');
    expect(JSON.stringify(state)).toBe(before);
    for(let i=0;i<2;i++)cycleLink(home,'water');
    panel.nav.queue('locateWater');
    expect(panel.nav.take(home,0)).toMatchObject({page:23,row:2});
  } finally {vi.unstubAllGlobals()}
});
