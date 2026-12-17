import type { PlayerController } from '../player/PlayerController';
import { boltRecovery, wellRecovery, type AstraArts } from '../player/AstraArts';
import { playerWellDuration } from '../combat/PlayerWell';
import './astraArts.css';

function gauge(parent:HTMLElement, key:string, label:string, path:string) {
  const el = document.createElement('div');
  el.innerHTML = `<kbd>${key}</kbd><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg><b></b>`;
  el.setAttribute('aria-label',label);
  parent.append(el);
  const text = el.querySelector('b')!;
  let previous = -1;
  return (value:number, readout:string, state = '') => {
    const percent = Math.round(value*100);
    if (percent !== previous) {
      el.style.setProperty('--fill',percent+'%');
      previous = percent;
    }
    if (readout !== text.textContent) text.textContent = readout;
    if (el.className !== state) el.className = state;
  };
}

const tenths = (value:number) => (Math.ceil(value*10)/10).toFixed(1)+'s';

export class AstraArtsHud {
  private readonly root = document.createElement('div');
  private readonly hover = gauge(this.root,'Shift','空中悬浮','M12 2 15 11 12 15 9 11ZM1 10 8 14 11 20 4 16ZM23 10 16 14 13 20 20 16Z');
  private readonly star = gauge(this.root,'X','星矢','M12 0 14.5 9.5 24 12 14.5 14.5 12 24 9.5 14.5 0 12 9.5 9.5ZM19 2 20 4 22 5 20 6 19 8 18 6 16 5 18 4Z');
  private readonly well = gauge(this.root,'Z','微型引力井','M4 13A8 8 0 0 1 19 8L15 9A5 5 0 0 0 7 12ZM20 11A8 8 0 0 1 5 16L9 15A5 5 0 0 0 17 12ZM0 17 9 11 24 7 15 13Z');

  constructor(app:HTMLElement) {
    this.root.className = 'wa-astral';
    this.root.hidden = true;
    app.querySelector('#wa-palette')!.append(this.root);
  }

  update(player:PlayerController, arts:AstraArts, hidden:boolean) {
    hidden ||= !arts.available || player.locomotion === 'riding';
    if (this.root.hidden !== hidden) this.root.hidden = hidden;
    if (hidden) return;
    const left = player.hoverRemaining;
    this.hover(left,left < 1 ? Math.ceil(left*100)+'%' : '悬浮',player.hovering ? 'live' : left ? '' : 'spent');
    this.star(1-arts.boltWait/boltRecovery,'星矢',arts.boltWait ? 'spent' : '');
    if (arts.placing) this.well(1,arts.placementValid ? '松开投放' : '无落点',arts.placementValid ? 'live' : 'invalid');
    else if (arts.overload) this.well(1,'过载','burst');
    else if (arts.well.active) this.well(arts.well.remaining/playerWellDuration,'引力 '+tenths(arts.well.remaining),'live');
    else this.well(1-arts.wellWait/wellRecovery,arts.wellWait ? tenths(arts.wellWait) : '引力井',arts.wellWait ? 'spent' : '');
  }
}
