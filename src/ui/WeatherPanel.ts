import { sunReport, type Climate, type Pace } from '../recovery/sim/climate';
import { weatherNames, weatherOptions, type WeatherMode, type WeatherCycle } from '../core/Weather';
import './weather.css';

const icons: Record<WeatherMode, string> = {
  auto: 'M5 8a8 8 0 0 1 14-1l2 3m0-5v5h-5M19 16A8 8 0 0 1 5 17l-2-3m0 5v-5h5',
  rain: 'M6 14a4 4 0 1 1 1-8 6 6 0 0 1 11 2 3 3 0 1 1 0 6H6ZM8 17l-2 3m7-3-2 4m7-4-2 3',
  mist: 'M3 8h12m3 0h2M5 12h16M2 16h5m3 0h8',
  wind: 'M3 8h10a3 3 0 1 0-3-3M2 12h17a3 3 0 1 0-2-5M5 16h9a3 3 0 1 1-3 3',
  clear:
    'M16.4 12a4.4 4.4 0 1 1-8.8 0 4.4 4.4 0 1 1 8.8 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5',
};
const tips = {
  rain: '阵雨会压住草火。用熔燃加热积水，展开滑翔翼乘水汽升空。',
  wind: '顺风滑翔更快，斥力板弹得更高。草火会沿风向蔓延。',
  mist: '雾中可以循灯找路。对焦土施放生息，萤火会聚到新芽旁。',
  clear: '晴天地面逐渐干燥。用熔燃融化浮冰，借上升的水汽滑翔。',
};
const symbol = (mode: WeatherMode) =>
  `<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${icons[mode]}"/></svg>`;

export class WeatherPanel {
  private readonly button: HTMLButtonElement;
  private readonly panel: HTMLElement;
  private readonly status: HTMLElement;
  private readonly advice: HTMLElement;
  private readonly options: NodeListOf<HTMLButtonElement>;
  private last = '';
  private readonly sun: HTMLElement;
  private readonly speeds: NodeListOf<HTMLButtonElement>;

  constructor(
    app: HTMLElement,
    private readonly weather: WeatherCycle,
    private readonly onSelect: () => void,
    private readonly climate: () => Climate,
    save: () => void,
  ) {
    const bar = app.querySelector<HTMLElement>('.wa-env-bar')!;
    bar.querySelector('#wa-gi-btn')!.insertAdjacentHTML(
      'beforebegin',
      `
      <button id="wa-weather" class="wa-env-btn" aria-controls="wa-forecast" aria-expanded="false"></button>
      <div id="wa-forecast" hidden>
        <div class="wa-weather-header">昼夜循环 <span>T 固定时段</span></div>
        <div class="wa-fronts"><button data-pace="1">自动 · 6 分</button><button data-pace="6">快速 · 1 分</button><button data-pace="0">固定</button></div>
        <div class="wa-conditions wa-sun-status"></div>
        <div class="wa-weather-header">高原天气 <span>Y 切换</span></div>
        <div class="wa-fronts">${weatherOptions.map((m) => `<button data-weather="${m}">${symbol(m)}${weatherNames[m]}</button>`).join('')}</div>
        <div class="wa-conditions wa-wet-status"></div>
        <div class="wa-forecast-tip"></div>
      </div>`,
    );
    this.button = bar.querySelector('#wa-weather')!;
    this.panel = bar.querySelector('#wa-forecast')!;
    this.status = this.panel.querySelector('.wa-wet-status')!;
    this.sun = this.panel.querySelector('.wa-sun-status')!;
    this.speeds = this.panel.querySelectorAll('[data-pace]');
    this.speeds.forEach((button) =>
      button.addEventListener('click', () => {
        this.climate().pace = Number(button.dataset.pace) as Pace;
        save();
        this.update();
      }),
    );
    this.advice = this.panel.querySelector('.wa-forecast-tip')!;
    this.options = this.panel.querySelectorAll('button[data-weather]');
    this.button.addEventListener('click', () => this.open(this.panel.hidden));
    this.options.forEach((option) =>
      option.addEventListener('click', () => {
        this.weather.select(option.dataset.weather as WeatherMode);
        this.onSelect();
        this.open(false);
        this.update();
      }),
    );
    document.addEventListener('pointerdown', (e) => {
      const target = e.target as Node;
      if (!this.panel.hidden && !this.button.contains(target) && !this.panel.contains(target))
        this.open(false);
    });
    document.addEventListener('keydown', (e) => {
      if (e.code === 'Escape' || e.code === 'KeyY') this.open(false);
    });
    this.update();
  }

  private open(open: boolean) {
    this.panel.hidden = !open;
    this.button.setAttribute('aria-expanded', String(open));
    if (open) this.update();
  }

  private covered = false;
  update(covered=this.covered) {
    this.covered=covered;
    const { current, mode, state } = this.weather;
    const inside=covered && current==='rain';
    const key = mode + current + inside;
    if (key !== this.last) {
      this.last = key;
      const title = `天气 · ${mode === 'auto' ? '自动 / ' : ''}${weatherNames[current]}　Y 切换`;
      this.button.title = title;
      this.button.setAttribute('aria-label', title);
      this.button.innerHTML = symbol(current) + `<span>${inside?'避雨中':weatherNames[current]}</span><i></i>`;
      this.button.dataset.auto = String(mode === 'auto');
      this.options.forEach((o) => o.setAttribute('aria-pressed', String(o.dataset.weather === mode)));
    }
    if (this.panel.hidden) return;
    const sky = this.climate(),
      label = sunReport(sky);
    if (this.sun.textContent !== label) {
      this.sun.textContent = label;
    }
    for (const button of this.speeds) {
      const selected = String(Number(button.dataset.pace) === sky.pace);
      if (button.getAttribute('aria-pressed') !== selected) button.setAttribute('aria-pressed', selected);
    }
    const plan =
      mode === 'auto'
        ? `${this.weather.remaining} 秒后 · ${weatherNames[this.weather.next]}`
        : '已固定 · ' + weatherNames[current];
    const status = (inside?'檐下避雨　':'') + plan + '　地表湿度 ' + Math.round(state.wet * 100) + '%';
    const tip =
      state.wet > 0.25 && current !== 'rain' ? '地表还湿，凝霜冰道更宽，焦土复绿也更快。' : tips[current];
    if (status !== this.status.textContent) this.status.textContent = status;
    if (tip !== this.advice.textContent) this.advice.textContent = tip;
  }
}
