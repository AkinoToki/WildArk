import type { PlayerController } from '../player/PlayerController';
import './flight.css';

/** Shares the phase palette's visibility, including during cutscenes and help. */
export class FlightHud {
  private readonly meter = document.createElement('div');
  private readonly value: HTMLElement;
  private lastPercent = -1;

  constructor(app: HTMLElement) {
    this.meter.className = 'wa-flight';
    this.meter.hidden = true;
    this.meter.setAttribute('role', 'meter');
    this.meter.setAttribute('aria-label', '御杖爬升续航');
    this.meter.setAttribute('aria-valuemin', '0');
    this.meter.setAttribute('aria-valuemax', '100');
    this.meter.innerHTML = '<span>御杖爬升</span><i></i><b></b>';
    this.value = this.meter.querySelector('b')!;
    app.querySelector('#wa-palette')!.append(this.meter);
  }

  update(player: PlayerController): void {
    const hidden = player.hp <= 0 || player.locomotion !== 'riding' || !player.flight.limited;
    if (this.meter.hidden !== hidden) this.meter.hidden = hidden;
    if (hidden) return;
    const percent = Math.ceil(player.flight.charge * 100);
    if (percent === this.lastPercent) return;
    this.lastPercent = percent;
    this.meter.setAttribute('aria-valuenow', String(percent));
    this.meter.style.setProperty('--drive', String(percent / 100));
    this.value.textContent = percent ? percent + '%' : 'R 离杖 · Space 滑翔补能';
  }
}
