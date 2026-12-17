import { PHASE_CONFIGS, PHASE_ORDER, type EnergyCircuit } from '../arts/EnergyCircuit';
import type { PhaseId } from '../arts/types';
import type { PlayerHudState } from '../player/PlayerController';
import './phases.css';

// Keep the silhouettes distinct at 24px, including in monochrome.
const glyphs: Record<PhaseId, string> = {
  thermal:'M22 1C24 13 8 13 13 25Q8 23 8 16C-2 34 14 40 20 39C10 33 21 25 23 20Q23 28 28 29Q31 33 26 38C42 31 37 17 31 12Q32 18 27 20Q31 8 22 1Z',
  cryo:'M20 1L24 9L22 15L28 12L36 11L32 18L25 20L32 22L36 29L28 28L22 25L24 31L20 39L16 31L18 25L12 28L4 29L8 22L15 20L8 18L4 11L12 12L18 15L16 9ZM20 16L16 20L20 24L24 20Z',
  kinetic:'M20 2L38 23L20 14L2 23ZM20 19L36 27L32 31L20 25L8 31L4 27ZM20 30L27 34L20 39L13 34Z',
  bio:'M34 2C34 13 36 24 20 27Q20 21 27 12Q18 18 17 26C9 11 25 9 34 2ZM3 15Q17 18 16 30Q13 24 8 22L15 33Q5 32 3 15ZM17 38Q19 27 37 23Q32 37 21 34L30 28Q21 31 20 38Z',
};
const shortName = {thermal:'熔燃',cryo:'凝霜',kinetic:'动能',bio:'生息'};

type PriceList = Pick<EnergyCircuit,'getCost'>;

/** Resonance can make a charged cast cheaper than a tap. Test each tier independently. */
export function phaseReadout(id: PhaseId, sp: number, prices: PriceList) {
  const tap = prices.getCost(id,'t1'), hold = prices.getCost(id,'t2');
  return { amount:Math.floor(sp), tap, hold, quick:sp >= tap, charged:sp >= hold };
}

function text(node: Element, value: string) {
  if (node.textContent !== value) node.textContent = value;
}

export class PhaseDisplay {
  private readonly slots;
  private readonly wheel: HTMLElement;
  private previous?: PhaseId;

  constructor(root: HTMLElement, private readonly prices: PriceList, select: (id:PhaseId) => void) {
    const palette = root.querySelector('#wa-palette')!;
    this.wheel = root.querySelector('#wa-wheel')!;
    const grid = this.wheel.querySelector('.wa-wheel-grid')!;
    this.slots = PHASE_ORDER.map(id => {
      const cfg = PHASE_CONFIGS[id];
      const glyph = `<svg viewBox="0 0 40 40" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="${glyphs[id]}"/></svg>`;
      const slot = document.createElement('div');
      const button = document.createElement('button');
      slot.className = 'wa-jar';
      slot.setAttribute('role','meter');
      slot.setAttribute('aria-label',cfg.name+' SP');
      slot.setAttribute('aria-valuemax','100');
      slot.innerHTML = `<kbd>${cfg.slot}</kbd>${glyph}<span>${shortName[id]}</span><b></b><i></i>`;
      button.className = 'wa-wheel-item';
      button.innerHTML = `<header>${glyph}<div><small>${cfg.enName}</small><strong>${shortName[id]}</strong></div><b></b><kbd>${cfg.slot}</kbd></header>
        <p><i>T1</i>${cfg.t1.desc}</p><p><i>T2</i>${cfg.t2.desc}</p>`;
      for (const el of [slot,button]) el.style.setProperty('--art',cfg.colorHex);
      button.onclick = () => select(id);
      palette.append(slot);
      grid.append(button);
      return { id,slot,button, amount:slot.querySelector('b')!, value:button.querySelector('b')!,
        tiers:button.querySelectorAll('i'), last:-1 };
    });
  }

  show(open: boolean, selected: PhaseId) {
    this.wheel.classList.toggle('open',open);
    if (open) for (const {button,id} of this.slots) button.classList.toggle('active', selected === id);
  }

  update({phase,sp}: Pick<PlayerHudState,'phase'|'sp'>) {
    if (this.previous !== phase) {
      this.previous = phase;
      document.documentElement.style.setProperty('--phase-color',PHASE_CONFIGS[phase].colorHex);
      for (const {slot,id} of this.slots) slot.classList.toggle('active',id === phase);
    }
    const wheel = this.wheel.classList.contains('open');
    for (const entry of this.slots) {
      const {id,slot,button,tiers} = entry;
      const reading = phaseReadout(id,sp[id],this.prices);
      if (reading.amount !== entry.last) {
        entry.last = reading.amount;
        slot.style.setProperty('--sp',String(reading.amount / 100));
        slot.setAttribute('aria-valuenow',String(reading.amount));
        text(entry.amount,String(reading.amount));
      }
      slot.classList.toggle('dry',!reading.quick && !reading.charged);
      if (!wheel) continue;
      text(entry.value,reading.amount+' SP');
      text(tiers[0],'T1 · '+reading.tap);
      text(tiers[1],'T2 · '+reading.hold);
      tiers[0].classList.toggle('low',!reading.quick);
      tiers[1].classList.toggle('low',!reading.charged);
      const active = String(id === phase);
      if (button.getAttribute('aria-pressed') !== active) button.setAttribute('aria-pressed',active);
    }
  }
}
