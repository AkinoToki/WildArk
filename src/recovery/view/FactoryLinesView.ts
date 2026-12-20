import { FACTORY_CONFIG, type FactoryLine, type FactoryState, type MachineKind } from '../sim/factory';
import { machinePortId } from '../sim/industrialPorts';

const STAGES: [MachineKind, string][] = [
  ['drill', '浅钻'], ['mill', '破碎'], ['wash', '洗矿'], ['furnace', '电炉'], ['outBin', '总仓'],
];

function setText(node: Element, text: string): void {
  if (node.textContent !== text) node.textContent = text;
}

/** A line keeps the same controls during every simulation tick, including a power cut. */
class LineCard {
  public readonly element = document.createElement('section');
  private readonly name = document.createElement('h3');
  private readonly load = document.createElement('span');
  private readonly status = document.createElement('div');
  private readonly stock = document.createElement('div');
  private readonly output = document.createElement('div');
  private readonly pause = document.createElement('button');
  private readonly press = document.createElement('button');
  private readonly collect = document.createElement('button');
  private readonly supply = document.createElement('button');
  private readonly dispatch = document.createElement('button');
  private readonly stages = new Map<MachineKind, HTMLElement>();

  constructor(id: string) {
    this.element.className = 'wa-rec-card wa-line-card';
    this.element.dataset.lineId = id;
    const head = document.createElement('header');
    head.append(this.name, this.load);
    const flow = document.createElement('div');
    flow.className = 'wa-line-path';
    for (const [kind, title] of STAGES) {
      const block = document.createElement('span');
      block.textContent = title;
      flow.append(block);
      this.stages.set(kind, block);
    }
    this.status.className = 'wa-rec-status-line wa-line-status';
    this.status.dataset.ref = 'line-diag';
    this.stock.className = 'wa-rec-status-line';
    this.stock.dataset.ref = 'line-stock';
    this.output.className = 'wa-rec-status-line';
    this.output.dataset.ref = 'line-output';
    const actions = document.createElement('div');
    actions.className = 'wa-rec-actions';
    for (const [key, button] of Object.entries({ pause: this.pause, brick: this.press, collect: this.collect, supply: this.supply, dispatch: this.dispatch })) {
      button.type = 'button';
      button.dataset.action = 'fac_line_' + key;
      button.dataset.lineId = id;
      actions.append(button);
    }
    this.collect.textContent = '领取本线';
    this.supply.textContent = '运入矿料 ↗';
    this.dispatch.textContent = '配送成品 ↗';
    this.element.append(head, flow, this.status, this.stock, this.output, actions);
  }

  public sync(factory: FactoryState, line: FactoryLine, multiple: boolean): void {
    const { paused, diagnosis, buffers, allocatedW, requestedW, waterBufferMl } = line;
    const devices = factory.machines.filter((m) => line.machineIds.includes(m.id));
    for (const [button, kind] of [[this.supply, 'mill'], [this.dispatch, 'outBin']] as const) {
      const port = devices.find(m => m.kind === kind);
      button.hidden = !port;
      if (port && button.dataset.port !== machinePortId(port)) button.dataset.port = machinePortId(port);
    }
    const binCount = devices.filter((m) => m.kind === 'tailBin').length;
    const press = devices.some((m) => m.kind === 'brickPress');
    const wash = devices.find((m) => m.kind === 'wash');
    setText(this.name, line.name);
    setText(this.load,
      (wash ? 'Z' + (wash.gz + 1) + '　' : '') + `${allocatedW / 1000} / ${requestedW / 1000} kW`);
    for (const [kind, block] of this.stages) {
      const machine = devices.find((m) => m.kind === kind);
      const status = machine?.status ?? 'MISSING';
      if (block.dataset.status !== status) block.dataset.status = status;
      const progress = machine?.inProgress ? machine.ticksDone / FACTORY_CONFIG.machines[kind].cycleTicks : 0;
      block.style.setProperty('--completion', Math.round(progress * 100) + '%');
      const title = machine ? `X${machine.gx + 1} Z${machine.gz + 1} · ${machine.detail}` : '未接入';
      if (block.title !== title) block.title = title;
    }
    this.element.classList.toggle('is-paused', paused);
    this.status.classList.toggle('fault', !paused && !['IDLE', 'NOMINAL'].includes(diagnosis.code));
    setText(this.status, diagnosis.message);
    setText(this.stock, `原矿 ${buffers.feOre} · 铁砂 ${buffers.feSand} · 精矿 ${buffers.feConc} · 水 ${(waterBufferMl / 1000).toFixed(1)} L`);
    setText(this.output, `尾料 ${buffers.tailings}/${binCount * factory.tailBinCap}　铁锭 ${buffers.fe}　路基砖 ${buffers.roadBrick}`);
    setText(this.pause, paused ? '恢复本线' : '暂停本线');
    this.press.hidden = !multiple || (!press && !binCount);
    setText(this.press, press ? '拆压砖机' : '接压砖机');
    const empty = !buffers.fe && !buffers.roadBrick;
    if (this.collect.disabled !== empty) this.collect.disabled = empty;
  }
}

export class FactoryLinesView {
  public readonly element = document.createElement('div');
  private readonly cards = new Map<string, LineCard>();

  constructor() {
    this.element.className = 'wa-line-list';
  }

  public sync(factory: FactoryState, lines: FactoryLine[]): void {
    for (const [id, card] of this.cards) {
      if (lines.some((line) => line.id === id)) continue;
      card.element.remove();
      this.cards.delete(id);
    }
    for (const [index, line] of lines.entries()) {
      let card = this.cards.get(line.id);
      if (!card) {
        card = new LineCard(line.id);
        this.cards.set(line.id, card);
      }
      const at = this.element.children[index];
      if (at !== card.element) this.element.insertBefore(card.element, at ?? null);
      card.sync(factory, line, lines.length > 1);
    }
  }
}
