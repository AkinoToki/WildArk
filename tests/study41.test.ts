import { it,expect } from 'vitest';
import { Study } from '../src/story/Study';
import type { InputSnapshot } from '../src/core/InputManager';
it('logs only opt-in game actions and first milestones during foreground play',()=>{
 const log=new Study();
 const snap={lmbReleased:true,moveX:1,interactPressed:true,text:'secret'} as unknown as InputSnapshot;
 log.frame(10,'world');log.mark('bridge');log.sample(snap);expect(log.report()).toBeUndefined();
 log.start();log.frame(.02,'world');log.sample(snap);log.frame(.08,'world');log.sample(snap);
 log.frame(5,'journal');log.sample(snap);log.frame(1,'journal');log.frame(.4,'terminal');log.stop();
 log.frame(10,'world');log.mark('arrival');
 expect(log.report()).toEqual({format:'wildark-study-1',ms:6500,firstMs:{move:20,cast:20},
   actions:{lmbReleased:2,interactPressed:2},panelMs:{world:100,journal:6000,terminal:400},
   visits:{world:1,journal:1,terminal:1},frames:2,worldMs:100,over50ms:1,fps:20});
 log.discard();expect(log.report()).toBeUndefined();
});
