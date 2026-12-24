import { WeatherCycle, type WeatherKind } from '../core/Weather';
import { newClimate, selectPhase, type Phase } from '../recovery/sim/climate';

// The renderer reads the simulation sky every frame. At the title screen
// no simulation ticks elapse, so settle wetness before taking the first shot.
export function reviewSky(phase: Phase, weather: WeatherKind) {
  const sky = newClimate();
  selectPhase(sky, phase);
  const front = new WeatherCycle();
  front.select(weather);
  front.update(8);
  sky.front = front.snapshot();
  return sky;
}
