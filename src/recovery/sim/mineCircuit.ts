import type { SandboxEntityState } from '../../arts/types';
import type { RecoverySnapshot } from './types';

type Sensor = Pick<SandboxEntityState,'isJammed'|'jamTimer'|'temperature'|'destroyed'>;
type Flags = Pick<RecoverySnapshot,'sample04'|'brake04'|'drain04'|'power04'>;
export const brakeSeconds=1.5;
export const basinCapacity=36; // cubic metres between the upper float and low level cutout
export function mineCount(s:Flags) {
  return Number(s.sample04===true)+Number(s.brake04===true)+Number(s.drain04===true);
}
export function canResetMine(s:Flags) {return mineCount(s)>=2;}
export function minePowered(s:Flags) {return s.power04===true && canResetMine(s);}

export function resetMinePower(s:RecoverySnapshot) {
  if(!canResetMine(s) || s.power04) return false;
  s.power04=true;
  s.header.revision++;
  return true;
}

// Only these local, fixed mechanical receivers need decay. The global physics
// loop already owns the timers of the surface windmill and combatants.
function relax(s:Sensor,dt:number) {
  if(s.isJammed){
    s.jamTimer=Math.max(0,s.jamTimer-dt);
    if(!s.jamTimer)s.isJammed=false;
  }
  s.temperature-=Math.sign(s.temperature)*Math.min(Math.abs(s.temperature),3.25*dt);
}
function stopped(s:Sensor) {return !s.destroyed && (s.isJammed || s.temperature<=-30);}
const approach=(a:number,b:number,d:number)=>a+Math.sign(b-a)*Math.min(Math.abs(b-a),d);

/** Post-Rapier observer. Inputs are the existing chemistry states of four
 * colliders. No proximity/interaction/animation can set a station result. */
export class MineCircuit {
  readonly rpm=[42,54];
  readonly phase=[0,0];
  hold=0;
  water=basinCapacity;
  inletFlow=12;
  outletFlow=0;
  pumpAngle=0;
  inletAngle=0;
  bridge=0;
  constructor(readonly drums:[Sensor,Sensor], readonly inlet:Sensor,readonly outlet:Sensor) {}
  restore(s:Flags) {
    for(const r of [...this.drums,this.inlet,this.outlet]){
      r.isJammed=false;r.jamTimer=0;r.temperature=0;
    }
    this.rpm[0]=s.brake04?0:42;
    this.rpm[1]=s.brake04?0:54;
    this.hold=s.brake04?brakeSeconds:0;
    this.phase.fill(0);
    this.outlet.temperature=s.drain04?0:-60;
    this.water=s.drain04?0:basinCapacity;
    this.inletFlow=s.drain04?0:12; this.outletFlow=0;
    this.pumpAngle=this.inletAngle=0;
    this.bridge=canResetMine(s)?1:0;
  }
  get percent(){
    // Do not display either end stop before the corresponding float trips.
    if(this.water===0)return 0;
    if(this.water===basinCapacity)return 100;
    return Math.max(1,Math.min(99,Math.round(this.water*100/basinCapacity)));
  }
  get open(){return this.bridge>=1;}
  get thawed(){return !this.outlet.destroyed && this.outlet.temperature>=0;}
  get plugged(){return stopped(this.inlet);}
  tick(s:RecoverySnapshot,seconds:number){
    const dt=Math.min(.05,seconds);
    if(!(dt>0))return;
    let receipt:'brake'|'drain'|'both'|undefined;
    if(!s.brake04) {
      for(let j=0;j<2;j++){
        const r=this.drums[j];
        relax(r,dt);
        const braking=stopped(r);
        this.rpm[j]=approach(this.rpm[j],braking?0:42+j*12,dt*(braking?86:46));
        this.phase[j]+=this.rpm[j]*dt*Math.PI/30;
      }
      this.hold=this.rpm[0]===0 && this.rpm[1]===0 ? this.hold+dt:0;
      if(this.hold>=brakeSeconds-1e-7) {
        this.hold=brakeSeconds;s.brake04=true;
        s.header.revision++;
        receipt='brake';
      }
    }
    if(!s.drain04) {
      relax(this.inlet,dt);
      // Ice in the outfall persists until heated. A new frost hit can seal it
      // again. With the feeder open, even a clear pump cannot keep up.
      if(this.outlet.isJammed){
        this.outlet.jamTimer=Math.max(0,this.outlet.jamTimer-dt);
        if(!this.outlet.jamTimer)this.outlet.isJammed=false;
      }
      this.inletFlow=this.plugged?0:12;
      this.outletFlow=this.thawed && !this.outlet.isJammed ? 9:0;
      this.water=Math.max(0,Math.min(basinCapacity,this.water+dt*(this.inletFlow-this.outletFlow)));
      this.inletAngle+=this.inletFlow*.16*dt;
      this.pumpAngle+=this.outletFlow*.6*dt;
      if(this.water<=1e-7){
        this.water=this.inletFlow=this.outletFlow=0;
        s.drain04=true;
        s.header.revision++;
        receipt=receipt?'both':'drain';
      }
    }
    this.bridge=canResetMine(s)?Math.min(1,this.bridge+dt/1.6):0;
    return receipt;
  }
}
