/** Independent of the time of day. All channels range from zero to one.
 * Wind is additional gust strength over the usual highland breeze. */
export interface WeatherState {
  rain: number;
  wet: number;
  mist: number;
  wind: number;
}

export const DRY: Readonly<WeatherState> = Object.freeze({ rain: 0, wet: 0, mist: 0, wind: 0 });
export const weatherNames = {
  auto: '自动',
  rain: '阵雨',
  mist: '薄雾',
  wind: '强风',
  clear: '晴朗',
} as const;
export type WeatherMode = keyof typeof weatherNames;
export type WeatherKind = Exclude<WeatherMode, 'auto'>;
export const weatherOptions = Object.keys(weatherNames) as WeatherMode[];

const fronts = [
  { kind: 'clear', duration: 36, rain: 0, mist: 0, wind: 0 },
  { kind: 'wind', duration: 24, rain: 0, mist: 0.08, wind: 1 },
  { kind: 'rain', duration: 36, rain: 1, mist: 0.35, wind: 0.48 },
  { kind: 'mist', duration: 28, rain: 0, mist: 1, wind: 0.07 },
] as const;
const period = fronts.reduce((sum, f) => sum + f.duration, 0);
const BLEND = 4.6;

export class WeatherCycle {
  readonly state: WeatherState = { ...DRY };
  private readonly from = { ...DRY };
  private index = 0;
  private age = 0;
  private blend = BLEND;
  private selected: WeatherMode = 'auto';

  snapshot() {
    return {
      index: this.index,
      age: this.age,
      blend: this.blend,
      selected: this.selected,
      from: { ...this.from },
      state: { ...this.state },
    };
  }
  restore(saved: FrontState) {
    this.index = saved.index;
    this.age = saved.age;
    this.blend = saved.blend;
    this.selected = saved.selected;
    Object.assign(this.state, saved.state);
    Object.assign(this.from, saved.from);
  }

  get mode() {
    return this.selected;
  }
  get current(): WeatherKind {
    return fronts[this.index].kind;
  }
  get next(): WeatherKind {
    return fronts[(this.index + 1) % fronts.length].kind;
  }
  get remaining() {
    return Math.ceil(fronts[this.index].duration - this.age);
  }

  private begin(index: number) {
    Object.assign(this.from, this.state);
    this.index = index;
    this.age = this.blend = 0;
  }

  select(mode: WeatherMode) {
    if (mode === this.selected) return;
    this.selected = mode;
    // Resuming auto lets the current front finish instead of jumping to clear weather.
    if (mode !== 'auto') this.begin(fronts.findIndex((f) => f.kind === mode));
  }

  cycle() {
    this.select(weatherOptions[(weatherOptions.indexOf(this.mode) + 1) % weatherOptions.length]);
  }

  update(elapsed: number) {
    // Never replay hours of weather after a background tab resumes. Pass one
    // full cycle first so retained surface moisture also reaches its steady loop.
    let dt = elapsed > 2 * period ? period + (elapsed % period) : elapsed;
    while (dt > 0) {
      const f = fronts[this.index],
        s = this.state;
      const step = this.mode === 'auto' ? Math.min(dt, f.duration - this.age) : dt;
      this.blend = Math.min(BLEND, this.blend + step);
      const t = this.blend / BLEND,
        w = t * t * (3 - 2 * t);
      s.rain = this.from.rain * (1 - w) + f.rain * w;
      s.mist = this.from.mist * (1 - w) + f.mist * w;
      s.wind = this.from.wind * (1 - w) + f.wind * w;
      // After a shower the road stays wet through the fog. Manual clear
      // speeds drying so comparisons with the original scene are easy.
      const drySeconds = this.mode === 'clear' ? 8 : this.current === 'wind' ? 14 : 36;
      s.wet = f.rain ? Math.min(1, s.wet + step / 8) : Math.max(0, s.wet - step / drySeconds);
      if (this.mode === 'auto') {
        this.age += step;
        if (this.age >= f.duration - 1e-8) this.begin((this.index + 1) % fronts.length);
      }
      dt -= step;
    }
  }
}

export type FrontState = ReturnType<WeatherCycle['snapshot']>;
export function validFront(f: FrontState) {
  const unit = (s: WeatherState) =>
    s && [s.rain, s.wet, s.mist, s.wind].every((n) => Number.isFinite(n) && n >= 0 && n <= 1);
  return (
    !!f &&
    Number.isInteger(f.index) &&
    f.index >= 0 &&
    f.index < fronts.length &&
    (f.selected === 'auto' || f.selected === fronts[f.index].kind) &&
    Number.isFinite(f.age) &&
    f.age >= 0 &&
    f.age < fronts[f.index].duration &&
    Number.isFinite(f.blend) &&
    f.blend >= 0 &&
    f.blend <= BLEND &&
    !!unit(f.from) &&
    !!unit(f.state)
  );
}
