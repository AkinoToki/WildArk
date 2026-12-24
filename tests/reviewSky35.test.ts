import { expect, it } from 'vitest';
import { WeatherCycle } from '../src/core/Weather';
import { advanceClimate, phaseIndex, phases, validClimate } from '../src/recovery/sim/climate';
import { reviewSky } from '../src/review/reviewSky';

it('keeps the selected review sky from the title still through a walk in the field', () => {
  const sky = reviewSky('night', 'rain');
  expect(validClimate(sky)).toBe(true);
  expect(sky.front.state).toMatchObject({ rain: 1, wet: 1 });
  for (let tick = 0; tick < 1200; tick++) advanceClimate(sky);
  const weather = new WeatherCycle();
  weather.restore(sky.front);
  expect(phases[phaseIndex(sky)]).toBe('night');
  expect(weather.current).toBe('rain');
  expect(weather.state.rain).toBe(1);
  const reset = reviewSky('day', 'clear');
  expect(phases[phaseIndex(reset)]).toBe('day');
  expect(reset.front.state).toMatchObject({ rain: 0, wet: 0 });
});
