import { ECOLOGY_CONFIG, checkEcologyAction, type EcologyAction } from '../sim/ecology';
import { countInInventory } from '../sim/inventory';
import type { RecoverySnapshot } from '../sim/types';
import type { GARDEN_POINTS } from '../world/GardenYard';

type Station = keyof typeof GARDEN_POINTS;
const STATIONS: [Station, string, string, [EcologyAction, string][]][] = [
  ['field', '花带与谷田', '一季耗水 1.2 L，缺水暂停生长。残茬与木屑都能肥田。', [
    ['plant', '播种'], ['water', '引水 1 L'], ['harvest', '收割留种'],
    ['compost', '残茬堆肥'], ['compostWood', '木屑覆土'], ['refillWater', '补水箱 3 L'],
  ]],
  ['maple', '糖枫林', '成树可持续采汁。伐木会留下枫种，补种后 18 秒长成。', [
    ['tapMaple', '接管'], ['collectSap', '收枫汁'], ['fellMaple', '伐木'], ['replantMaple', '补种'],
  ]],
  ['hive', '林缘蜂巢', '花期野蜂自然酿蜜。用洗矿线的 2 铁锭和 1 块路基砖搭蜂箱，能提高授粉效率。', [
    ['collectHoney', '取蜜'], ['buildApiary', '建砖基蜂箱'],
  ]],
  ['kitchen', '野外厨房', '每份需要 2 谷物、200 mL 枫汁和 1 蜂蜜。食用后 90 秒内地面冲刺提速 15%。', [
    ['cook', '烹制枫蜜行粮'], ['eat', '食用'],
  ]],
];
const FIELD = { empty: '待播种', growing: '生长', bloom: '开花', mature: '可收割' };
const MAPLE = { mature: '成树', felled: '待复种', growing: '枫苗' };

interface Card {
  element: HTMLElement;
  stock: HTMLElement;
  progress: HTMLProgressElement;
}

export class GardenPanel {
  public readonly element = document.createElement('section');
  private readonly hint = document.createElement('div');
  private readonly cards = new Map<Station, Card>();
  private readonly actions = new Map<HTMLButtonElement, EcologyAction>();

  constructor(perform: (action: EcologyAction) => void) {
    this.element.className = 'wa-grove';
    this.element.dataset.panel = 'garden';
    this.hint.className = 'wa-grove-guide';
    this.element.append(this.hint);
    for (const [station, title, description, buttons] of STATIONS) {
      const element = document.createElement('section');
      element.className = 'wa-rec-card';
      element.dataset.station = station;
      const heading = document.createElement('h3');
      heading.textContent = `0${this.cards.size + 1}　${title}`;
      const progress = document.createElement('progress');
      progress.setAttribute('aria-label', title);
      progress.value = 0;
      const stock = document.createElement('div');
      stock.className = 'wa-grove-stock';
      const notes = document.createElement('p');
      notes.textContent = description;
      const controls = document.createElement('div');
      controls.className = 'wa-rec-actions';
      for (const [action, label] of buttons) {
        const button = document.createElement('button');
        button.type = 'button';
        button.dataset.eco = action;
        button.textContent = label;
        button.addEventListener('click', () => perform(action));
        this.actions.set(button, action);
        controls.append(button);
      }
      this.cards.set(station, { element, progress, stock });
      element.append(heading, progress, stock, notes, controls);
      this.element.append(element);
    }
  }

  public focus(station?: string): void {
    for (const [id, card] of this.cards) {
      card.element.classList.toggle('at-station', station === id);
      card.element.style.order = station === id ? '-1' : '';
    }
  }

  private display(station: Station, text: string, ratio: number): void {
    const { stock, progress } = this.cards.get(station)!;
    if (stock.textContent !== text) stock.textContent = text;
    if (progress.value !== ratio) progress.value = ratio;
  }

  public sync(state: RecoverySnapshot, guidance: string): void {
    const eco = state.ecology;
    const hint = eco
      ? `${guidance}　·　苗床 ${(state.seedbed.waterMl / 1000).toFixed(1)} L　水箱 ${(state.tank.waterMl / 1000).toFixed(1)} L`
      : '第一畦苗床还在等水。矿洞里的铁和铜能修好水泵，首次通水 10 L 即可播种。';
    if (this.hint.textContent !== hint) this.hint.textContent = hint;
    for (const [button, action] of this.actions) {
      const { ok, message } = checkEcologyAction(state, action);
      if (button.disabled === ok) button.disabled = !ok;
      const reason = ok ? '' : message;
      if (button.title !== reason) button.title = reason;
    }
    if (!eco) {
      for (const station of this.cards.keys()) this.display(station, '等待首泵通水', 0);
      return;
    }
    const { field, maple, apiary, stock, buffTicks } = eco;
    const { apiary: bees, kitchen } = ECOLOGY_CONFIG;
    const dry = !field.moistureMl && (field.stage === 'growing' || field.stage === 'bloom');
    const seeds = countInInventory(state.bag, 'flowerSeedBag') ? '花种袋' : '种子 ' + stock.seed;
    this.display('field',
      `${dry ? '缺水' : FIELD[field.stage]} · ${field.moistureMl} mL · ${seeds} · 残茬 ${stock.residue}${field.compostTicks ? ' · 已肥田' : ''}`,
      field.growthTicks / ECOLOGY_CONFIG.field.growthTicks);
    this.display('maple',
      `${MAPLE[maple.stage]} · ${maple.tapped ? '桶内 ' + maple.sapMl + ' mL' : '未接管'} · 木料 ${stock.wood} · 枫种 ${stock.mapleSeed}`,
      maple.stage === 'growing' ? maple.growthTicks / ECOLOGY_CONFIG.maple.growthTicks
        : maple.sapMl / ECOLOGY_CONFIG.maple.sapCapMl);
    this.display('hive',
      `${apiary.built ? '砖基蜂箱' : '野蜂'} · 待取蜜 ${apiary.honey} · 铁锭 ${countInInventory(state.bag, 'fe')} · 砖 ${countInInventory(state.bag, 'roadBrick')}`,
      apiary.forageTicks / (apiary.built ? bees.apiaryHoneyTicks : bees.wildHoneyTicks));
    const stored = state.homestead?.locker?.grain ?? 0;
    this.display('kitchen',
      `谷物 ${stock.grain}${stored?' + 柜'+stored+'（自动补足）':''} · 枫汁 ${stock.sapMl} mL · 蜜 ${stock.honey} · 行粮 ${stock.ration}`,
      buffTicks ? buffTicks / kitchen.buffTicks :
        Math.min(1, (stock.grain + stored) / kitchen.grain, stock.sapMl / kitchen.sapMl, stock.honey / kitchen.honey));
  }
}
