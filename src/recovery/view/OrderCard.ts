import { stormStatus } from '../world/StormContract';
import type { RecoveryController } from '../world/RecoveryController';

const checkpointKey = 'wildark.trial.storm.v1';
export function checkpoint() {
  try {
    return localStorage.getItem(checkpointKey) ?? undefined;
  } catch {
    return;
  }
}
export class OrderCard {
  readonly node = document.createElement('aside');
  private message = '';
  private last = -1;
  constructor(
    private controller: RecoveryController,
    private exit: () => void,
  ) {
    this.node.hidden = true;
    this.node.className = 'wa-order';
    this.node.innerHTML = `<header><span>07　/　临时样板院</span><b></b></header>
 <h3></h3>
 <section><div>01　修复二层淋浴</div><div>02　恢复洗矿供水</div><div>03　洗矿并压制路基砖</div></section>
 <p></p><small></small>
 <footer><button data-job="pump">重启泵站</button><button data-job="save">暂存现场</button><button data-job="drawing">领取图纸</button><button data-job="exit">退出试玩</button></footer>`;
    this.node.addEventListener('click', (e) =>
      this.act((e.target as HTMLElement).closest('button')?.dataset.job),
    );
    window.addEventListener('keydown', (e) => {
      if (
        e.repeat ||
        this.node.hidden ||
        document.querySelector('dialog[open]') ||
        e.ctrlKey ||
        e.altKey ||
        e.metaKey
      )
        return;
      const action = (
        { BracketLeft: 'pump', BracketRight: 'exit', Home: 'save', End: 'drawing' } as Record<string, string>
      )[e.code];
      if (action) {
        e.preventDefault();
        this.act(action);
      }
    });
  }
  private act(action?: string) {
    const c = this.controller;
    if (!c.inHomeTrial || this.node.hidden) return;
    if (action === 'exit') {
      this.node.hidden = true;
      this.exit();
      return;
    }
    if (!c.order) return;
    if (action === 'pump' && !c.order.complete) c.order.restorePumps();
    if (action === 'save') {
      try {
        const data = c.store.exportJson(c.state);
        localStorage.setItem(checkpointKey, data);
        this.message = '现场已独立暂存 · 检修台可续接';
      } catch {
        this.message = '暂存失败 · 正式存档不受影响';
      }
    }
    if (action === 'drawing') {
      const raw = c.order.blueprint();
      if (!raw) return;
      const a = document.createElement('a');
      a.download = 'WildArk-Songfeng.json';
      a.href = URL.createObjectURL(new Blob([raw], { type: 'application/json' }));
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 10000);
      this.message = '建筑工坊 → 建筑图纸 → 粘贴预览';
    }
    this.last = -1;
  }
  reset() {
    this.last = -1;
    this.message = '';
    this.node.hidden = true;
  }
  update(visible: boolean) {
    const c = this.controller,
      o = c.order,
      n = this.node;
    n.hidden = !visible || !c.inHomeTrial;
    if (n.hidden || this.last === c.state.header.tick) return;
    this.last = c.state.header.tick;
    const status = o && stormStatus(c.state);
    const done = !!o?.complete;
    const set = (sel: string, text: string) => {
      const el = n.querySelector(sel)!;
      if (el.textContent !== text) el.textContent = text;
    };
    set('h3', o ? (done ? '雨夜抢修 · 已交付' : '雨夜抢修') : '松风小屋 · 双宅联调');
    n.querySelector('section')!.hidden = !o;
    const flags = status ? [status.fixed, status.supplied, status.batches > 0 && status.brick] : [];
    n.querySelectorAll('section div').forEach((el, i) => el.toggleAttribute('data-ok', done || !!flags[i]));
    set('b', o ? (done ? 3 : flags.filter(Boolean).length) + ' / 3' : '自由体验');
    set(
      'p',
      done
        ? '洗矿场已复工。带走松风小屋的建筑图纸吧。'
        : (status?.tip ?? '门口 F 进屋，Shift F 管理住宅。区域互联可给南侧住宅送水供电。'),
    );
    set(
      'small',
      this.message ||
        (status
          ? status.source + '　' + (status.rain + status.pump) + ' mL · 洗矿 ' + status.batches + ' 批'
          : '原进度已暂停 · 退出后恢复'),
    );
    const btn = (name: string) => n.querySelector<HTMLButtonElement>('[data-job="' + name + '"]')!;
    btn('save').hidden = !o;
    btn('drawing').hidden = !done;
    btn('pump').hidden = !o || done || !!status?.supplied;
    btn('pump').title='左方括号键 · 恢复工业供水';
    btn('exit').title='右方括号键 · 返回原进度';
    btn('save').title = 'Home 键 · 仅手动暂存，退出时其余改动丢弃';
    btn('drawing').title = 'End 键 · 保存建筑图纸';
  }
}
