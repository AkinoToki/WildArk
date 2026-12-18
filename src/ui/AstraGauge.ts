import type { PlayerController } from '../player/PlayerController';
import type { AstraEncounter } from '../combat/AstraEncounter';
import { breakDuration } from '../combat/AstraDuel';
import { formatBest, type FieldRecords } from '../core/FieldRecords';
import './astra.css';

const moves = {
  pulse: '星矢', volley: '星矢齐射', well: '微型引力井',
  horizon: '事件视界', rain: '奇点星陨', helix: '双螺旋斩波',
};
const horizonHints = {
  thermal: '1　点燃草地，持续削减稳态',
  cryo: '2　蓄力造冰，躲到冰块后方挡波',
  kinetic: '3　把晶簇击入黑洞，触发过载',
  bio: '4　背向黑洞点涂地面，锚定藤索',
};
const phases = ['', 'I', 'II', 'III'];

function text(el: HTMLElement, value: string) {
  if (el.textContent !== value) el.textContent = value;
}

// Loaded once alongside the encounter. The overworld crystal stays interactive
// before this module, its stylesheet and the character finish loading.
export class AstraGauge {
  private readonly bar = document.createElement('div');
  private readonly phase: HTMLElement;
  private readonly label: HTMLElement;
  private readonly health: HTMLElement;
  private readonly fill: HTMLElement;
  private readonly poise: HTMLElement;
  private readonly poiseFill: HTMLElement;
  private readonly guide: HTMLElement;

  private readonly report = document.createElement('section');
  private readonly result: AstraReport;
  private displayed?: Report;

  constructor(private readonly hud: HTMLElement, records: FieldRecords) {
    this.result = new AstraReport(records);
    this.report.className = 'wa-astra-report';
    this.report.setAttribute('role','status');
    this.report.hidden = true;
    this.report.innerHTML = `
      <header><b>ASTRA</b><span></span><strong></strong></header>
      <p></p>
      <footer><span><kbd>N</kbd> 再战 · 保留探索进度</span><span><kbd>B</kbd> <b></b></span></footer>`;
    this.bar.className = 'wa-astra-bar';
    this.bar.innerHTML = `
      <div class="wa-astra-panel">
        <svg viewBox="0 0 40 40" width="34" height="34" aria-hidden="true">
          <path fill="none" stroke="#7db8ff" stroke-width="1.5" d="M20 1 39 20 20 39 1 20Z"/>
          <path fill="white" d="M20 3 23 17 35 20 23 23 20 37 17 23 5 20 17 17Z"/>
        </svg>
        <div>
          <div class="wa-astra-info"><b>ASTRA</b><em></em><span></span><strong></strong></div>
          <div class="wa-astra-track"><i></i></div>
          <div class="wa-astra-poise"><small></small><div><i></i></div></div>
        </div>
      </div>
      <div class="wa-astra-guide"></div>`;
    this.phase = this.bar.querySelector('em')!;
    this.label = this.bar.querySelector('span')!;
    this.health = this.bar.querySelector('strong')!;
    this.fill = this.bar.querySelector('.wa-astra-track i')!;
    this.poise = this.bar.querySelector('small')!;
    this.poiseFill = this.bar.querySelector('.wa-astra-poise i')!;
    this.guide = this.bar.querySelector('.wa-astra-guide')!;
    this.bar.hidden = true;
    hud.append(this.bar,this.report);
  }

  update(encounter: AstraEncounter, player: PlayerController, retry: boolean, asAstra: boolean, time: number) {
    const state = encounter.unit?.state;
    const inside = encounter.inRange(player.position);
    const summary = this.result.update(encounter.unit,encounter.phase,player.hp,
      retry && (inside || player.hp <= 0),asAstra,time);
    if (summary && summary !== this.displayed) {
      this.report.classList.toggle('loss', !summary.won);
      text(this.report.querySelector('header span')!,summary.headline);
      text(this.report.querySelector('strong')!,summary.value);
      text(this.report.querySelector('p')!,summary.note);
      const swap = this.report.querySelector<HTMLElement>('footer b')!;
      swap.parentElement!.hidden = !summary.swap;
      text(swap,summary.swap ?? '');
    }
    if (summary !== this.displayed) this.report.hidden = !summary;
    this.displayed = summary;
    const show = player.hp > 0 && player.locomotion !== 'defeated' && !!state && !state.destroyed && inside;
    this.hud.classList.toggle('wa-astra-active', show || !!summary);
    this.bar.hidden = !show;
    if (show && state) {
      const { phase, poise, broken, wellKind, overloading } = encounter;
      const stunned = broken > 0;
      const interrupt = overloading ? '奇点过载' : stunned ? '伤害 ×1.6' :
        state.isFrozen ? '冻结' : state.isStasis ? '定影' : state.isBound ? '束缚' : '';
      const well = wellKind === 'major' ? '事件视界' : wellKind === 'minor' ? (phase === 3 ? '星陨' : '引力井') : '';
      const move = encounter.telegraphedMove;
      const action = move ? moves[move] : encounter.sweeping ? moves.helix : state.resistsControl ? '控制抗性' : '首领挑战';
      text(this.phase, phases[phase]);
      this.bar.classList.toggle('warning', !interrupt && !!move);
      text(this.label, interrupt || well || action);
      const counter = player.activePhase === 'kinetic' ? '近战将晶簇击入黑洞' : '按 3 切换动能 · 近战将晶簇击入黑洞';
      const hint = wellKind === 'major' || move === 'horizon' ? horizonHints[player.activePhase] :
        encounter.sweeping || move === 'helix' ? '迎刃翻滚，或解除锁定后跳过' :
        well ? counter : move === 'rain' ? '远离脚下星阵' : move === 'volley' ? '侧闪或用斥力弹板反击' : '';
      text(this.guide, interrupt ? '' : hint);
      const hp = Math.ceil(Math.max(0,state.hp)) + ' / ' + state.maxHp;
      if (hp !== this.health.textContent) {
        this.health.textContent = hp;
        this.fill.style.transform = 'scaleX(' + Math.max(0,state.hp) / state.maxHp + ')';
      }
      // During a break the lower gauge shows the time left to exploit it.
      this.bar.classList.toggle('broken', stunned);
      const remaining = Math.ceil(broken * 10) / 10;
      const level = Math.ceil(poise);
      const caption = stunned ? '破稳 ' + remaining.toFixed(1) + 's' : '稳态 ' + level;
      if (caption !== this.poise.textContent) {
        this.poise.textContent = caption;
        this.poiseFill.style.transform = 'scaleX(' + (stunned ? remaining / breakDuration : level / 100) + ')';
      }
    }
    return !!summary;
  }
}

interface Opponent {
  state: { hp:number; maxHp:number; destroyed:boolean };
  removedSilently?: boolean;
}
interface Report {
  won: boolean;
  headline: string;
  value: string;
  note: string;
  swap?: string;
}

const advice = {
  1: '锁定后等星矢贴近，再按 A 或 D 配合 Space 侧闪',
  2: '用动能近战把晶簇击入黑洞，触发奇点过载',
  3: '跑出星阵，迎着斩波翻滚，等她落地再反击',
};

function resultTime(records: FieldRecords, unit: Opponent) {
  const run = records.finishFor(unit);
  if (!run) return { headline:'挑战完成', value:'未计时', note:'全程留在场内可记录用时' };
  const { ms, previousMs } = run;
  const value = formatBest(ms);
  if (previousMs === null) return { headline:'挑战完成', value, note:'首次计时成功' };
  const gap = Math.abs(ms - previousMs);
  const diff = gap < 100 ? gap + ' 毫秒' : (gap / 1000).toFixed(1) + ' 秒';
  const best = formatBest(previousMs);
  if (ms < previousMs) return { headline:'刷新纪录', value, note:`上次最佳 ${best}　快了 ${diff}` };
  return { headline:'挑战完成', value, note:gap ? `历史最佳 ${best}　还差 ${diff}` : '追平个人最佳' };
}

/** Snapshot only the first terminal frame. A projectile or hazard landing later
 * must not turn a defeat into a draw, or a victory into another encounter. */
export class AstraReport {
  private foe?: Opponent;
  private settled = false;
  private result?: Report;
  private until = 0;
  private operator = false;
  private locked = true;

  constructor(private readonly records: FieldRecords) {}

  update(unit: Opponent | undefined, phase: 1|2|3, hp: number, retry: boolean, asAstra: boolean, time: number) {
    if (unit !== this.foe) {
      this.foe = unit;
      this.settled = false;
      this.result = undefined;
      this.locked = !this.records.astraUnlocked;
    }
    if (!unit) return;
    if (!this.settled && (hp <= 0 || unit.state.destroyed)) {
      this.settled = true;
      const defeated = unit.state.destroyed && !unit.removedSilently && unit.state.hp <= 0;
      if (hp <= 0) {
        const remaining = Math.ceil(100 * unit.state.hp / unit.state.maxHp);
        this.result = {
          won:false, headline: defeated ? '同归于尽' : '挑战中断',
          value: `阶段 ${phases[phase]}　` + (defeated ? '未计胜' : '首领剩余 ' + remaining + '%'),
          note:advice[phase],
        };
      } else if (defeated) {
        this.operator = asAstra;
        this.until = time + 8;
        const result = resultTime(this.records,unit);
        if (this.locked && this.records.astraUnlocked) result.note = 'Astra 已解锁　' + result.note;
        this.result = {
          won:true, ...result,
          swap:this.records.astraUnlocked ? (asAstra ? '切回 PRISM' : '操控 Astra') : undefined,
        };
      }
    }

    if (!retry || (this.result?.won && (time >= this.until || asAstra !== this.operator || hp <= 0))) {
      this.result = undefined;
    }
    return this.result;
  }
}
