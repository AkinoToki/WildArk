import type { InputSnapshot } from '../core/InputManager';

type Panel = 'title'|'world'|'desk'|'workshop'|'settings'|'journal'|'terminal'|'story'|'study'|'mine'|'reset';
type Event = 'start'|'move'|'cast'|'guide'|'reaction'|'relay1'|'relay2'|'relay3'|'bridge'|'radio'|'window'|'depart'|'arrival'|'retreat';
const buttons = ['jumpPressed','rollPressed','interactPressed','lmbReleased','buildPressed','inventoryPressed',
  'atlasPressed','lockOnPressed','ridePressed','guidePressed','operatorPressed','resetPressed','toggleHintsPressed'] as const;
function blank(){
  return {format:'wildark-study-1',ms:0,firstMs:{} as Partial<Record<Event,number>>,
    actions:{} as Record<string,number>,panelMs:{} as Record<string,number>,visits:{} as Record<string,number>,
    frames:0,worldMs:0,over50ms:0};
}

/** No storage or transport. Only count known game actions after input arbitration. */
export class Study {
  recording=false;
  private data?: ReturnType<typeof blank>;
  private last?:Panel;
  start(){ this.data=blank(); this.last=undefined; this.recording=true; }
  stop(){ this.recording=false; }
  discard(){ this.stop(); this.data=undefined; }
  report(){
    const d=this.data;
    return d && JSON.parse(JSON.stringify({...d,fps:d.worldMs ? Math.round(1000*d.frames/d.worldMs) : null},
      (_,v)=>typeof v==='number'?Math.round(v):v)) as ReturnType<typeof blank> & {fps:number|null};
  }
  mark(event:Event){
    if(this.recording && this.data) this.data.firstMs[event]??=this.data.ms;
  }
  frame(dt:number,panel:Panel){
    const d=this.data;
    if(!this.recording || !d || dt<=0 || !Number.isFinite(dt)) return;
    const ms=dt*1000;
    d.ms+=ms;
    d.panelMs[panel]=(d.panelMs[panel]??0)+ms;
    if(panel!==this.last) d.visits[panel]=(d.visits[panel]??0)+1;
    this.last=panel;
    if(panel==='world'){d.frames++; d.worldMs+=ms; if(ms>50) d.over50ms++;}
  }
  sample(s:InputSnapshot){
    if(!this.recording || !this.data || this.last!=='world')return;
    const counts=this.data.actions;
    for(const key of buttons) if(s[key]) counts[key]=(counts[key]??0)+1;
    if(s.selectSlot || s.cyclePhasePressed) counts.phase=(counts.phase??0)+1;
    if(s.moveX||s.moveZ)this.mark('move');
    if(s.lmbReleased)this.mark('cast');
  }
}
