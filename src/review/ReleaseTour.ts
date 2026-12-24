import { titleFrame, titleShots, type Frame } from '../visuals/VistaCamera';
import { createRecoveryWorld } from '../recovery/sim/engine';
import { resetMinePower } from '../recovery/sim/mineCircuit';

// The title camera normally pans with the clock. Use a value copy so a
// release capture always uses the exact starting eye, even on a hot load.
export const releaseTour = {
  highland: { ...titleFrame },
  lakeside: { ...titleShots.lake },
  yard07: {position:[53.98,1.96,8.3],target:[52.5,.88,5.8],fov:52,traveller:[52.02,7.24,-.32],surfaceY:.02},
  oldTown: {position:[101.8,2.06,29.21],target:[114,3.58,22.9],fov:58,traveller:[105.36,26.08,-1.22],surfaceY:.04},
  board04: {position:[100.68,-19.85,-10.86],target:[105.36,-20.1,-9.12],fov:60,traveller:[103.14,-8.48,-1.85],surfaceY:-22},
} as const satisfies Record<string,Frame>;

// Both photographs have the same fittings and two completed sensors.
// The isolated visual state must not enter either live save slot.
export function tourPower(live:boolean) {
  const state=createRecoveryWorld({seed:202607});
  state.pump.installedKits=state.pump.requiredKits;
  state.pump.valveOpen=state.pump.pipeConnected=true;
  state.pump.powerOn=state.battery.switchOn=live;
  state.brake04=state.drain04=true;
  if(live)resetMinePower(state);
  return state;
}
