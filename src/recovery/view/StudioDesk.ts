import {
  courtyard,
  courtyardNames,
  courtyardCost,
  type Courtyard,
  type CourtyardKind,
} from '../sim/courtyard';
import { findCourtyard, probeCourtyard, buildCourtyard } from '../world/Courtyard';
import * as T from 'three';
import { describe, flat, reach, shortages, type HomesteadState, type Location } from '../sim/homestead';
import {
  arrange,
  buildStudio,
  dismantle,
  enclosed,
  furniture,
  furnishedError,
  itemLimit,
  needPlan,
  plans,
  preset,
  studioCost,
  studioLimit,
  study,
  templates,
  validLayout,
  type Furnishing,
  type FurnitureKind,
  type StudioDesign,
  type StudioHouse,
  type StudioKind,
} from '../sim/studio';
import { kitRooms, furnishKitRoom } from '../sim/kitRoom';
import { type HomesteadScene, snap } from '../world/HomesteadScene';
import { coversVisitor, inHome, homeLevel } from '../world/HomePassage';
import { studioPathZ } from '../world/StudioExterior';
import { StudioStage } from './StudioStage';
import { alternatives, DraftHistory, makeDraft, parseDraft, type Draft } from './StudioDraft';
import './studio.css';

type Mode = 'design' | 'site' | 'room' | 'walk';
const colors = ['湖松青', '红陶', '靛蓝', '金麦'];
const names = ['南', '东', '北', '西'];
const quarter = Math.PI / 2;
const btn = (key: string, label: string, state?: boolean, disabled = false) =>
  `<button type="button" data-st="${key}" ${state === undefined ? '' : `aria-pressed="${state}"`} ${disabled ? 'disabled' : ''}>${label}</button>`;
const range = (key: string, label: string, v: number, min: number, max: number, unit = ' m') =>
  `<label class="st-range">${label}<input aria-label="${label}" type="range" data-tune="${key}" value="${v}" min="${min}" max="${max}"><output>${v}${unit}</output></label>`;
const studioName = (s: StudioHouse) =>
  s.id >= 1000
    ? (s.design.kitPlan ? 'L 形居室 ' : '拼装房 ') + (s.id % 100) + (s.id >= 1100 ? ' · 二层' : ' · 一层')
    : templates[s.design.kind] + ' ' + s.id;
const layout = `
<div class="st-view">
  <div class="st-model"></div>
  <div class="st-label"></div>
  <div class="st-history"></div>
  <div class="st-tools"></div>
  <div class="st-overlay" hidden></div>
</div>
<section class="st-rail">
  <div class="st-tabs"></div>
  <div class="st-scroll"></div>
  <div class="st-bottom"></div>
</section>`;
export class StudioDesk {
  readonly root = document.createElement('section');
  private stage!: StudioStage;
  private view: HTMLElement;
  private mode: Mode = 'design';
  private yard?: Courtyard;
  private history = new DraftHistory();
  private original?: Draft;
  private target?: StudioHouse;
  private held?: Furnishing;
  private moving = -1;
  private level = 0;
  private variant = 0;
  private confirmId = 0;
  private choices: StudioDesign[] = [];
  private keys = new Set<string>();
  private last = 0;
  private down?: { x: number; y: number; yaw: number; pitch: number; moved: boolean; index: number };
  private pos: Location = { x: 0, y: 0, z: 0, turn: 0 };
  private centre = new T.Vector3();
  private orbit = 0;
  private distance = 1;
  private lastRect = '';
  private siteDirty = false;
  consumeSiteChange() {
    const changed = this.siteDirty;
    this.siteDirty = false;
    return changed;
  }
  private pendingTune?: Draft;
  private get draft() {
    return this.history.value;
  }
  private get d() {
    return this.draft.design;
  }
  private get h() {
    return this.data();
  }
  get placing() {
    return this.mode === 'site' && !this.root.hidden;
  }
  private get inside() {
    return this.mode === 'room' || this.mode === 'walk';
  }
  private el(selector: string) {
    return this.root.querySelector<HTMLElement>(selector)!;
  }
  constructor(
    private scene: HomesteadScene,
    private camera: T.PerspectiveCamera,
    private feet: T.Vector3,
    private hero: T.Group,
    private data: () => HomesteadState,
    private save: (msg: string) => void,
    private notify: (msg: string) => void,
    private close: () => void,
  ) {
    this.root.className = 'wa-studio';
    this.root.hidden = true;
    this.root.innerHTML = layout;
    this.view = this.el('.st-model');
    this.root.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-st]');
      if (b && !b.disabled) this.act(b.dataset.st!);
    });
    this.root.addEventListener('input', (e) => {
      const t = e.target as HTMLInputElement;
      if (!t.dataset.tune) return;
      this.pendingTune ??= this.draft;
      const key = t.dataset.tune,
        value = Number(t.value);
      const d = { ...this.pendingTune.design, [key]: value };
      this.history.value = this.revised(d, this.pendingTune);
      t.nextElementSibling!.textContent = value + (key === 'windows' ? ' 扇' : ' m');
      this.stage.show(d, undefined);
      this.caption();
      this.footer();
    });
    this.root.addEventListener('change', (e) => {
      const t = e.target as HTMLInputElement;
      if (t.dataset.tune) this.endTune();
      if (t.dataset.seed !== undefined) {
        const seed = Number(t.value);
        if (!Number.isInteger(seed) || seed < 0 || seed > 999999 || !t.value) t.value = String(this.d.seed);
        else if (seed !== this.d.seed) {
          this.history.push(this.revised({ ...this.d, seed }));
          this.stage.show(this.d, undefined);
          this.historyBar();
        }
      }
    });
    this.view.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        this.zoom(-Math.sign(e.deltaY));
      },
      { passive: false },
    );
    this.view.addEventListener('pointerdown', (e) => this.beginPointer(e));
    this.view.addEventListener('pointermove', (e) => this.movePointer(e));
    this.view.addEventListener('pointerup', (e) => this.endPointer(e));
    this.view.addEventListener('pointercancel', () => (this.down = undefined));
    this.view.addEventListener('contextmenu', (e) => e.preventDefault());
    this.root.addEventListener('pointerdown', (e) => {
      const c = (e.target as HTMLElement).closest<HTMLCanvasElement>('canvas[data-path]');
      if (!c) return;
      c.setPointerCapture(e.pointerId);
      this.pendingTune = this.draft;
      const index = Math.min(4, Math.max(0, Math.round((e.offsetX / c.clientWidth - 0.06) / 0.22)));
      const move = (ev: PointerEvent) => {
        const points = this.points();
        points[index] = snap(T.MathUtils.clamp((ev.offsetY / c.clientHeight - 0.5) * 5, -2, 2));
        this.history.value = { ...this.draft, design: { ...this.d, path: points } };
        this.drawPath();
        this.stage.show(this.d, undefined);
      };
      c.onpointermove = move;
      c.onlostpointercapture = () => {
        c.onpointermove = null;
        this.endTune();
      };
      move(e);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code), true);
    window.addEventListener('blur', () => this.keys.clear());
  }
  private revised(d: StudioDesign, base = this.draft) {
    const b = base.design;
    if (
      b.kind !== d.kind ||
      b.width !== d.width ||
      b.depth !== d.depth ||
      b.floors !== d.floors ||
      b.seed !== d.seed
    )
      return makeDraft(d);
    return { design: d, items: base.items };
  }
  private endTune() {
    if (!this.pendingTune) return;
    const now = this.draft;
    this.history.value = this.pendingTune;
    this.pendingTune = undefined;
    if (JSON.stringify(now.design) !== JSON.stringify(this.d)) this.history.push(now);
    this.paint();
  }
  open(id?: number) {
    this.root.hidden = false;
    this.stage ??= new StudioStage(this.view, this.hero);
    this.mode = 'design';
    this.level = 0;
    this.stage.resetCamera(false);
    const target = id ? this.houses().find((s) => s.id === id) : undefined;
    if (target) this.visit(target, true);
    else this.paint();
  }
  hide() {
    if (this.root.hidden) return;
    this.root.hidden = true;
    this.yard = undefined;
    this.scene.clearPreview();
    this.stage.clear();
    this.keys.clear();
    this.down = undefined;
    this.held = undefined;
    this.moving = -1;
    this.pendingTune = undefined;
    this.overlay();
    if (this.original) this.history.reset(this.original);
    this.original = undefined;
    this.target = undefined;
    this.mode = 'design';
  }
  reset() {
    this.hide();
    this.history.reset(makeDraft(preset()));
  }
  private houses() {
    return [...(this.h.studios ?? []), ...kitRooms(this.h)];
  }
  private visit(s: StudioHouse, edit = false) {
    this.yard = undefined;
    this.overlay();
    this.original ??= this.draft;
    this.target = s;
    this.mode = edit ? 'room' : 'walk';
    this.level = edit ? homeLevel(s, this.feet) : 0;
    this.history.reset({ design: s.design, items: s.items });
    this.stage.resetCamera(true);
    this.paint();
  }
  private toDesign() {
    this.overlay();
    if (this.original) this.history.reset(this.original);
    this.original = undefined;
    this.target = undefined;
    this.mode = 'design';
    this.level = 0;
    this.scene.clearPreview();
    this.paint();
  }
  private modify(d: StudioDesign) {
    this.history.push(this.revised(d));
    this.paint();
  }
  private caption() {
    const d = this.d;
    if (this.yard) {
      this.el('.st-label').innerHTML = `<strong>${courtyardNames[this.yard.kind]}</strong>
        <small>${this.placing ? '整院选址' : '院落预览'}<i></i>${this.yard.width} × ${this.yard.depth} m　${this.yard.parts.length} 栋</small>`;
      return;
    }
    this.el('.st-label').innerHTML =
      `<strong>${this.target ? studioName(this.target) : templates[d.kind]}</strong>
      <small>${this.mode === 'site' ? '选择落点' : this.inside ? (this.mode === 'walk' ? '室内漫游' : '家具布置') : enclosed(d) ? '建筑预览' : '沿线生成'}<i></i>${enclosed(d) ? d.width + ' × ' + d.depth + ' m　' + (this.inside ? this.level + 1 + 'F' : d.floors + ' 层') : '跨度 ' + d.width + ' m'}</small>`;
  }
  private historyBar() {
    this.el('.st-history').innerHTML =
      this.yard || this.mode === 'walk' || this.placing
        ? ''
        : btn('undo', '↶ 撤销', undefined, !this.history.canUndo) +
          btn('redo', '↷ 重做', undefined, !this.history.canRedo);
  }
  private yardControls(plan: Courtyard) {
    const cards = (Object.keys(courtyardNames) as CourtyardKind[])
      .map((k) => {
        const model = courtyard(k, plan.seed, plan.palette);
        return `<button data-st="yard:${k}" aria-pressed="${k === plan.kind}"><img alt="" src="${this.stage.thumb(model)}"><span>${courtyardNames[k]}</span></button>`;
      })
      .join('');
    const count = new Map<StudioKind, number>();
    for (const p of plan.parts) count.set(p.design.kind, (count.get(p.design.kind) ?? 0) + 1);
    return `<div class="st-section"><div class="st-catalogue">${cards}</div>
      <h3>${courtyardNames[plan.kind]}</h3>
      <p>${['双侧灯篱围合前庭，留出向阳的入口。', '长廊沿院边展开，雨天也能从屋前走到篱边。', '主屋与工坊各有独立室内，长廊和双侧门篱围合中庭。'][['garden', 'veranda', 'compound'].indexOf(plan.kind)]}</p>
      ${Array.from(count, ([kind, n]) => `<div class="st-row"><b>${templates[kind]}</b><small>× ${n}</small></div>`).join('')}</div>
      <div class="st-section"><div class="st-row st-colors">${colors.map((c, i) => `<button data-st="yardColor:${i}" aria-pressed="${i === plan.palette}"><i></i>${c}</button>`).join('')}</div>
      <div class="st-row">${btn('prevYard', '‹')}<b>设计种子　${plan.seed}</b>${btn('nextYard', '›')}</div>
      <p>整体旋转、选址并一次建造。建成后可分别布置、套用或拆除各栋建筑。</p></div>`;
  }
  private controls() {
    if (this.yard) return this.yardControls(this.yard);
    const d = this.d;
    const swatches = colors
      .map(
        (name, i) =>
          `<button data-st="color:${i}" title="${name}" aria-label="${name}" aria-pressed="${d.palette === i}"><i></i>${name}</button>`,
      )
      .join('');
    return `<div class="st-section st-catalogue">${(Object.keys(templates) as StudioKind[])
      .map(
        (k) =>
          `<button data-st="kind:${k}" aria-pressed="${d.kind === k}"><img alt="" src="${this.stage.thumb(preset(k))}"><span>${templates[k]}${k === 'lodge' && !this.h.plans?.includes('lodge') ? ' · 锁' : ''}</span></button>`,
      )
      .join('')}<button data-st="compare"><i aria-hidden="true"></i><span>对比 6 款</span></button></div>
    <div class="st-section">${range('width', enclosed(d) ? '面宽' : '跨度', d.width, 4, 10)}
    ${
      enclosed(d)
        ? range('depth', '进深', d.depth, 4, 8) +
          range('windows', '开窗', d.windows, 1, 3, ' 扇') +
          `<div class="st-row">${btn('floors:1', '一层', d.floors === 1)}${btn('floors:2', '二层' + (this.h.plans?.includes('upper') ? '' : ' · 锁'), d.floors === 2)}</div>
      <div class="st-row">${btn('roof:gable', '双坡', d.roof === 'gable')}${btn('roof:flat', '平顶', d.roof === 'flat')}${btn('roof:shed', '单坡' + (this.h.plans?.includes('shed') ? '' : ' · 锁'), d.roof === 'shed')}</div>`
        : range('spacing', '柱间距', d.spacing, 1, 3) +
          `<div class="st-row">${btn('straight', '直线')}${btn('line', '折线', !d.smooth && this.points().some((n) => n !== 0))}${btn('curve', '曲线', !!d.smooth)}</div>
      <canvas data-path width="560" height="176" aria-label="拖动五个路径控制点"></canvas><small>上下拖动控制点调整走向</small>`
    }
    </div>
    <div class="st-section">
    <div class="st-row st-colors">${swatches}</div>
    <div class="st-row">${enclosed(d) ? btn('awning', '门廊雨棚', d.awning) : ''}${btn('lamps', '暖光灯饰', d.lamps)}${btn('box', '范围框', this.stage.bounds)}</div>
    <div class="st-row st-seeds"><label>种子 <input data-seed type="number" aria-label="设计种子" min="0" max="999999" value="${d.seed}"></label>${btn('random', '换设计')}</div>
    </div>`;
  }
  private points() {
    return this.d.path?.slice() ?? [0, this.d.bend / 2, this.d.bend, this.d.bend / 2, 0];
  }
  private drawPath() {
    const c = this.root.querySelector<HTMLCanvasElement>('[data-path]');
    if (!c) return;
    const ctx = c.getContext('2d')!;
    const pts = this.points();
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.strokeStyle = '#95ebd5';
    ctx.lineWidth = 4;
    ctx.beginPath();
    for (let i = 0; i <= 80; i++) {
      const u = i / 80;
      const x = (0.06 + u * 0.88) * c.width;
      const z = (studioPathZ(this.d, (u - 0.5) * this.d.width) / 5 + 0.5) * c.height;
      if (i === 0) ctx.moveTo(x, z);
      else ctx.lineTo(x, z);
    }
    ctx.stroke();
    for (let i = 0; i < 5; i++) {
      ctx.beginPath();
      ctx.arc((0.06 + i * 0.22) * 560, (pts[i] / 5 + 0.5) * 176, 9, 0, Math.PI * 2);
      ctx.fillStyle = '#ffeb39';
      ctx.fill();
    }
  }
  private roomControls() {
    const count = this.draft.items.filter((i) => i.level === this.level).length;
    const floors =
      this.d.floors === 2
        ? `<div class="st-row">${btn('level:0', '一层', this.level === 0)}${btn('level:1', '二层', this.level === 1)}</div>`
        : '';
    if (this.mode === 'walk')
      return `<div class="st-section">${floors}<h3>${this.target ? '回到家中' : '室内预览'}</h3>
      <p>W A S D 或方向键移动，拖动场景环绕视角。${this.d.floors === 2 ? '预览可点楼层切换，返回世界后可沿楼梯行走。' : ''}</p>
      <div class="st-pad">${['KeyW', 'KeyA', 'KeyS', 'KeyD'].map((key, i) => `<button data-step="${key}" aria-label="${['前', '左', '后', '右'][i]}移">${'↑←↓→'[i]}</button>`).join('')}</div></div>`;
    return `<div class="st-section">${floors}<div class="st-row"><strong>配套家具</strong><small>${count} / ${itemLimit} 件</small></div>
      <div class="st-catalogue st-props">${(Object.keys(furniture) as FurnitureKind[]).map((k) => `<button data-st="item:${k}" aria-pressed="${this.held?.kind === k}"><img alt="" src="${this.stage.thumb(k)}"><span>${furniture[k].name}</span></button>`).join('')}</div>
      <div class="st-row">${btn('arrange', '自动布置')}${btn('clear', '清空本层')}</div></div>`;
  }
  private paint() {
    this.cancelHeld();
    this.keys.clear();
    this.root.dataset.studio = this.mode;
    this.caption();
    this.historyBar();
    const rail = this.el('.st-scroll');
    const pos = rail.dataset.studioPanel === this.mode ? rail.scrollTop : 0;
    rail.dataset.studioPanel = this.mode;
    this.el('.st-tabs').innerHTML = this.placing
      ? btn('back', '‹ 返回设计')
      : this.inside
        ? btn('back', this.target ? '我的建筑' : '‹ 外观') +
          btn('room', '布置', this.mode === 'room') +
          btn('walk', '漫游', this.mode === 'walk')
        : btn('single', '单栋', !this.yard) +
          btn('yards', '院落', !!this.yard) +
          btn('houses', '我的建筑') +
          (this.yard ? '' : btn('share', '图纸'));
    rail.innerHTML = this.placing
      ? `<div class="st-section"><h3>选择建造位置</h3><p>点击地面选址，方向键微调。黄色箭头指向正门。</p><div class="st-row">${btn('turn', 'R 旋转')}${btn('find', '寻找空地')}</div><div class="st-site-info"></div></div>`
      : this.inside
        ? this.roomControls()
        : this.controls();
    rail.scrollTop = pos;
    this.drawPath();
    this.el('.st-tools').innerHTML =
      btn('left', '↶ Q') +
      btn('right', 'E ↷') +
      btn('minus', '−') +
      btn('plus', '＋') +
      (this.placing ? '' : btn('top', '俯视')) +
      btn('reset', '复位');
    if (!this.placing) {
      this.stage.show(
        this.d,
        this.inside ? this.draft.items : undefined,
        this.level,
        this.mode === 'walk',
        this.yard,
      );
      this.stage.draw(true);
    } else this.refreshSite();
    this.footer();
    for (const pad of this.root.querySelectorAll<HTMLButtonElement>('[data-step]')) {
      pad.onpointerdown = (e) => {
        pad.setPointerCapture(e.pointerId);
        this.keys.add(pad.dataset.step!);
      };
      pad.onlostpointercapture = () => this.keys.delete(pad.dataset.step!);
    }
  }
  private footer() {
    const d = this.d;
    if (this.yard) {
      const cost = courtyardCost(this.yard),
        lack = shortages(this.h.cargo, cost);
      const free = studioLimit - (this.h.studios?.length ?? 0);
      const full = this.yard.parts.length > free;
      this.el('.st-bottom').innerHTML = `<small>总用料　${describe(cost)}</small>
        ${lack ? `<small>还缺　${lack}</small>` : ''}
        <div class="st-row">${btn(this.placing ? 'build' : 'site', full ? '建筑名额不足' : this.placing ? '一键建造整院' : '整院选址', true, full || !!lack || (this.placing && !!this.reason))}</div>`;
      return;
    }
    const plan = needPlan(this.h, d);
    const cost = studioCost(d),
      lack = shortages(this.h.cargo, cost);
    const full = (this.h.studios?.length ?? 0) >= studioLimit;
    const build = plan
      ? btn(
          'study',
          '解锁' + plans[plan].name + ' · ' + plans[plan].seeds + ' 种子',
          true,
          this.h.cargo.seed < plans[plan].seeds,
        )
      : btn(
          this.placing ? 'build' : 'site',
          full ? '已达建筑上限' : this.placing ? '确认建造' : '前往选址',
          true,
          full || !!lack || (this.placing && !!this.reason),
        );
    let content = `<small>${plan ? '图纸解锁后可重复使用' : lack ? '还缺 ' + lack : '用料　' + describe(cost)}</small>
      <div class="st-row">${!this.placing && enclosed(d) ? btn('room', '查看室内') : ''}${build}</div>`;
    if (this.inside) {
      content = `<small>${this.mode === 'walk' ? '拖动环绕 · 滚轮缩放' : this.held ? furniture[this.held.kind].name + '　' + (this.issue() || '点击地板放下') : '点击家具搬动 · 右键收纳 · 拖动空处环绕'}</small>
      <div class="st-row">${
        this.held
          ? btn('turn', 'R 旋转') +
            (this.moving >= 0 ? btn('store', '收纳') : '') +
            btn('cancel', '取消') +
            btn('drop', '放置', true, !!this.issue())
          : this.mode === 'walk'
            ? btn('decorate', '布置家具') +
              (this.target
                ? btn(
                    'leave',
                    (this.target.id < 1000 || this.target.design.kitPlan !== undefined) &&
                      inHome(this.target, this.feet)
                      ? '返回现场'
                      : '返回世界',
                    true,
                  )
                : btn('new', '返回设计', true))
            : this.target
              ? btn('walk', '完成布置', true)
              : btn('new', '返回外观', true)
      }</div>`;
    }
    this.el('.st-bottom').innerHTML = content;
  }
  private overlay(title = '', body = '') {
    const el = this.el('.st-overlay');
    el.hidden = !title;
    el.innerHTML = title
      ? `<div class="st-modal"><div class="st-row"><strong>${title}</strong>${btn('dismiss', '关闭 ×')}</div>${body}</div>`
      : '';
  }
  private catalogue() {
    const houses = this.houses();
    this.overlay(
      '我的建筑',
      (this.target ? btn('new', '返回建筑图鉴') : '') +
        (houses.length
          ? houses
              .map((s) => {
                const id = s.id,
                  legacy = id >= 1000;
                const near =
                  flat(this.feet, s.at) <= reach(this.h) &&
                  (inHome(s, this.feet) || Math.abs(this.feet.y - s.at.y) <= (legacy ? 4 : 2));
                return `<div class="st-home"><img src="${this.stage.thumb(s.design)}" alt=""><div><b>${studioName(s)}</b><small>${flat(this.feet, s.at).toFixed(1)} m　${legacy ? '房屋拼装' : describe(studioCost(s.design))}</small></div>
        <div class="st-row">${legacy ? '' : btn('copy:' + id, '套用')}${enclosed(s.design) ? btn('visit:' + id, '入室', true, !near) : ''}
        ${legacy ? '' : btn('remove:' + id, this.confirmId === id ? '确认拆除' : '拆除', undefined, !near)}</div></div>`;
              })
              .join('') + '<p>靠近建筑可入室或拆除。拆除返还全部用料，清除该屋布置。</p>'
          : '<p>选取一张图纸进行建造，或用房屋拼装搭出有门有顶、四周闭合的矩形或 L 形房间。</p>'),
    );
    this.stage.draw(true);
  }
  private act(action: string): void {
    const [cmd, arg] = action.split(':'),
      i = Number(arg);
    const s = () => this.houses().find((h) => h.id === i);
    const d = this.d;
    switch (cmd) {
      case 'single':
        this.yard = undefined;
        this.stage.resetCamera(false);
        break;
      case 'yards':
        this.yard ??= courtyard('garden', this.d.seed, this.d.palette);
        this.stage.resetCamera(false);
        break;
      case 'yard':
        this.yard = courtyard(arg as CourtyardKind, this.yard!.seed, this.yard!.palette);
        break;
      case 'yardColor':
        this.yard = courtyard(this.yard!.kind, this.yard!.seed, i as StudioDesign['palette']);
        break;
      case 'prevYard':
      case 'nextYard':
        this.yard = courtyard(
          this.yard!.kind,
          (this.yard!.seed + (cmd === 'prevYard' ? 999999 : 1)) % 1000000,
          this.yard!.palette,
        );
        break;
      case 'decorate':
        return this.act('room');
      case 'new':
        this.toDesign();
        return;
      case 'back':
        if (this.target) this.catalogue();
        else this.toDesign();
        return;
      case 'houses':
        this.confirmId = 0;
        this.catalogue();
        return;
      case 'dismiss':
        this.overlay();
        return;
      case 'leave':
        this.close();
        return;
      case 'visit': {
        const house = s();
        if (house) this.visit(house);
        return;
      }
      case 'copy': {
        const house = s();
        if (!house) return;
        this.yard = undefined;
        this.toDesign();
        this.history.push(structuredClone({ design: house.design, items: house.items }));
        break;
      }
      case 'remove': {
        const building = s();
        if (building && building.design.floors === 2 && inHome(building, this.feet))
          return this.notify('请先走出二层建筑再拆除');
        if (this.confirmId !== i) {
          this.confirmId = i;
          this.catalogue();
          return;
        }
        if (dismantle(this.h, i, this.feet)) {
          if (this.target?.id === i) this.toDesign();
          this.save('已拆除并退回用料');
          this.confirmId = 0;
          this.catalogue();
        } else this.notify('请靠近后再拆除');
        return;
      }
      case 'undo':
      case 'redo':
        if (this.history.travel(cmd === 'redo')) {
          if (this.obstructs(this.draft.items)) {
            this.history.travel(cmd === 'undo');
            return this.notify('请先移开室内的角色');
          }
          if (!enclosed(this.d)) this.mode = 'design';
          if (this.level >= this.d.floors) this.level = 0;
          if (this.target) this.persist();
        }
        break;
      case 'study': {
        const p = needPlan(this.h, d);
        if (p && study(this.h, p)) this.save('已解锁 · ' + plans[p].name);
        break;
      }
      case 'kind':
        this.history.push(makeDraft(preset(arg as StudioKind, d.seed)));
        break;
      case 'roof':
        return this.modify({ ...d, roof: arg as StudioDesign['roof'] });
      case 'color':
        return this.modify({ ...d, palette: i as StudioDesign['palette'] });
      case 'floors':
        return this.modify({ ...d, floors: i as 1 | 2 });
      case 'lamps':
      case 'awning':
        return this.modify({ ...d, [cmd]: !d[cmd] });
      case 'box':
        this.stage.bounds = !this.stage.bounds;
        break;
      case 'straight':
        return this.modify({ ...d, path: [0, 0, 0, 0, 0], smooth: false });
      case 'curve':
      case 'line':
        return this.modify({
          ...d,
          path: this.points().some((v) => v) ? this.points() : [0, -1, 0, 1, 0],
          smooth: cmd === 'curve',
        });
      case 'random': {
        const seed = Math.floor(Math.random() * 1000000);
        const choice = alternatives(this.h, { ...d, seed })[1 + (seed % 5)];
        return this.modify(choice);
      }
      case 'compare':
        this.choices = alternatives(this.h, d);
        this.overlay(
          '同尺寸方案',
          `<div class="st-catalogue st-compare">${this.choices
            .map(
              (v, index) =>
                `<button data-st="variant:${index}"><img src="${this.stage.thumb(v)}" alt=""><span>${index === 0 ? '当前设计' : colors[v.palette]} · ${v.seed}</span></button>`,
            )
            .join('')}</div>`,
        );
        this.stage.draw(true);
        return;
      case 'variant':
        this.overlay();
        return this.modify(this.choices[i]);
      case 'share': {
        this.overlay(
          '建筑图纸',
          `<p>复制图纸到其他存档，或粘贴已有图纸预览。解锁和物资仍按当前世界结算。</p><textarea aria-label="建筑图纸内容" spellcheck="false" maxlength="16000"></textarea>
          <div class="st-row">${btn('select', '全选图纸')}${btn('import', '载入预览', true)}</div>`,
        );
        this.root.querySelector('textarea')!.value = JSON.stringify({
          format: 'wildark.home.1',
          ...this.draft,
        });
        return;
      }
      case 'select':
        this.root.querySelector('textarea')!.select();
        return;
      case 'import': {
        const draft = parseDraft(this.root.querySelector('textarea')!.value);
        if (!draft) return this.notify('图纸无效，请检查参数和家具位置');
        this.history.push(draft);
        this.overlay();
        break;
      }
      case 'room':
      case 'walk':
        this.mode = cmd;
        break;
      case 'level':
        this.level = i;
        break;
      case 'item':
        this.selectItem(arg as FurnitureKind);
        return;
      case 'store':
        if (this.moving >= 0) this.removeItem(this.moving);
        return;
      case 'drop':
        this.drop();
        return;
      case 'cancel':
        this.cancelHeld();
        this.footer();
        return;
      case 'arrange':
      case 'clear': {
        const rest = this.draft.items.filter((f) => f.level !== this.level);
        if (cmd === 'arrange') rest.push(...arrange(d, this.level, d.seed + ++this.variant));
        this.changeItems(rest);
        return;
      }
      case 'left':
      case 'right':
        if (this.placing) {
          this.orbit += (cmd === 'right' ? 1 : -1) * quarter;
          this.frame(true);
        } else {
          this.stage.yaw += (cmd === 'right' ? 1 : -1) * quarter;
          this.stage.draw(true);
        }
        return;
      case 'reset':
        if (this.placing) {
          this.orbit = 0;
          this.distance = 1;
          this.frame(true);
        } else {
          this.stage.resetCamera();
          this.stage.draw(true);
        }
        return;
      case 'top':
        this.stage.pitch = this.stage.pitch > 1.48 ? 0.58 : 1.57;
        this.stage.draw(true);
        return;
      case 'plus':
      case 'minus':
        this.zoom(cmd === 'plus' ? 1 : -1);
        return;
      case 'turn':
        if (this.placing) {
          this.pos.turn = (this.pos.turn + 1) % 4;
          this.refreshSite();
        } else if (this.held) {
          this.held.turn = (this.held.turn + 1) % 4;
          this.ghost();
        }
        return;
      case 'find':
        this.findSite();
        this.refreshSite();
        return;
      case 'site':
        this.mode = 'site';
        this.stage.clear();
        this.orbit = 0;
        this.distance = 1;
        this.findSite();
        break;
      case 'build': {
        this.refreshSite();
        if (this.reason) return this.notify(this.reason);
        if (this.yard) {
          const yard = this.yard;
          const error = buildCourtyard(this.scene, this.h, this.feet, yard, this.pos);
          if (error) return this.notify(error);
          this.scene.clearPreview();
          this.save(courtyardNames[yard.kind] + ' 已建成 · ' + yard.parts.length + ' 栋');
          this.yard = undefined;
          this.toDesign();
          this.catalogue();
          return;
        }
        const error = buildStudio(this.h, d, this.pos, this.feet, this.draft.items);
        if (error) return this.notify(error);
        this.scene.clearPreview();
        const house = this.h.studios!.at(-1)!;
        this.save(templates[d.kind] + ' 已建成');
        if (enclosed(d)) this.visit(house);
        else this.toDesign();
        return;
      }
    }
    this.paint();
  }
  private persist() {
    const t = this.target;
    if (!t) return;
    const items = this.draft.items;
    if (!validLayout(t.design, items)) return;
    if (t.id >= 1000) {
      if (!furnishKitRoom(this.h, t.id, items)) return;
    } else t.items = structuredClone(items);
    this.save('已更新室内布置');
  }
  private obstructs(items: Furnishing[]) {
    return (
      !!this.target &&
      (this.target.id < 1000 || this.target.design.kitPlan !== undefined) &&
      coversVisitor(this.target, items, this.feet)
    );
  }
  private changeItems(items: Furnishing[]) {
    if (this.obstructs(items)) return this.notify('请给室内的角色留出站位');
    if (!validLayout(this.d, items)) return;
    this.history.push({ ...this.draft, items });
    this.persist();
    this.paint();
  }
  private removeItem(index: number) {
    this.changeItems(this.draft.items.filter((_, idx) => idx !== index));
  }
  private issue() {
    if (!this.held) return '';
    return (
      furnishedError(this.d, this.draft.items, this.held, this.moving) ||
      (this.obstructs([this.held]) ? '这里是角色的站位' : '')
    );
  }
  private selectItem(kind: FurnitureKind) {
    this.cancelHeld();
    this.held = { kind, turn: 0, x: 0, z: 0, level: this.level };
    // A suggested free location also allows a keyboard-only placement.
    for (let z = 0; z <= this.d.depth * 2 && this.issue(); z++)
      for (let x = 0; x <= this.d.width * 2 && this.issue(); x++) {
        this.held.x = (x % 2 ? 1 : -1) * Math.ceil(x / 2) * 0.5;
        this.held.z = (z % 2 ? 1 : -1) * Math.ceil(z / 2) * 0.5;
      }
    this.ghost();
  }
  private ghost() {
    if (!this.held) return;
    this.stage.preview(this.held, !!this.issue(), this.moving);
    this.root
      .querySelectorAll<HTMLElement>('[data-st^="item:"]')
      .forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.st === 'item:' + this.held!.kind)));
    this.footer();
  }
  private cancelHeld() {
    this.moving = -1;
    this.held = undefined;
    this.stage.clearGhost();
    this.root
      .querySelectorAll<HTMLElement>('[data-st^="item:"]')
      .forEach((b) => b.setAttribute('aria-pressed', 'false'));
  }
  private drop() {
    if (!this.held) return;
    if (this.issue()) return this.notify(this.issue());
    const items = this.draft.items.slice();
    if (this.moving >= 0) items[this.moving] = this.held;
    else items.push(this.held);
    this.changeItems(items);
  }
  private beginPointer(e: PointerEvent) {
    if (e.button === 2) {
      if (this.mode === 'room') {
        if (this.held) {
          this.cancelHeld();
          this.footer();
        } else {
          const index = this.stage.pick(e);
          if (index >= 0) this.removeItem(index);
        }
      }
      return;
    }
    if (e.button !== 0) return;
    this.view.setPointerCapture(e.pointerId);
    this.down = {
      x: e.clientX,
      y: e.clientY,
      yaw: this.stage.yaw,
      pitch: this.stage.pitch,
      moved: false,
      index: this.mode === 'room' && !this.held ? this.stage.pick(e) : -1,
    };
  }
  private movePointer(e: PointerEvent) {
    if (this.placing) return;
    const g = this.down;
    if (g) {
      const dx = e.clientX - g.x,
        dy = e.clientY - g.y;
      if (Math.hypot(dx, dy) < 4 && !g.moved) return;
      if (!g.moved && g.index >= 0) {
        this.moving = g.index;
        this.held = { ...this.draft.items[g.index] };
      }
      g.moved = true;
      if (!this.held) {
        this.stage.yaw = g.yaw - dx * 0.009;
        this.stage.pitch = T.MathUtils.clamp(g.pitch + dy * 0.006, 0.14, 1.57);
        this.stage.draw(true);
        return;
      }
    }
    if (this.held) {
      const hit = this.stage.point(e);
      if (hit && (this.held.x !== snap(hit.x) || this.held.z !== snap(hit.z))) {
        this.held.x = snap(hit.x);
        this.held.z = snap(hit.z);
        this.ghost();
      }
    }
  }
  private endPointer(e: PointerEvent) {
    const g = this.down;
    if (!g || e.button !== 0) return;
    this.down = undefined;
    if (this.placing) {
      const ray = new T.Raycaster();
      ray.setFromCamera(
        new T.Vector2((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2),
        this.camera,
      );
      const p = ray.ray.intersectPlane(new T.Plane(new T.Vector3(0, 1, 0), -this.pos.y), new T.Vector3());
      if (p) {
        this.pos.x = p.x;
        this.pos.z = p.z;
        this.refreshSite();
      }
    } else if (this.mode === 'room') {
      if (this.held) {
        this.movePointer(e);
        this.drop();
      } else if (g.index >= 0) {
        this.moving = g.index;
        this.held = { ...this.draft.items[g.index] };
        this.ghost();
      }
    }
  }
  private zoom(step: number) {
    if (this.placing) {
      this.distance = T.MathUtils.clamp(this.distance - step * 0.1, 0.68, 1.6);
      this.frame(true);
    } else {
      this.stage.zoom = T.MathUtils.clamp(this.stage.zoom + step * 0.1, 0.45, 2.4);
      this.stage.draw(true);
    }
  }
  private reason = '';
  private probe(x: number, z: number, turn: number) {
    return this.yard
      ? probeCourtyard(this.scene, this.h, this.feet, this.yard, x, z, turn)
      : this.scene.probeStudio(this.h, this.feet, this.d, x, z, turn);
  }
  private findSite() {
    if (this.yard) {
      this.pos = findCourtyard(this.scene, this.h, this.feet, this.yard).at;
      this.centre.copy(this.pos);
      this.centre.y += 1.2;
      this.orbit = this.pos.turn * quarter;
      this.frame(true);
      return;
    }
    const { x, z } = this.feet;
    const candidates: number[][] = [];
    for (const [dx, dz, t] of [
      [-8.5, 2.25, 1],
      [-8.25, 4.25, 0],
      [-7.25, 2.25, 0],
      [-9, 4, 1],
    ])
      candidates.push([x + dx, z + dz, t]);
    for (let r = 4; r <= reach(this.h); r += 0.75)
      for (let j = 0; j < 32; j++) {
        const a = (j * Math.PI) / 16;
        const turn = Math.round(a / quarter) % 4;
        candidates.push([x - Math.sin(a) * r, z - Math.cos(a) * r, turn]);
      }
    this.pos = { x, y: this.feet.y, z: z - 6, turn: 0 };
    outer: for (const [px, pz, t] of candidates)
      for (const turn of [t, (t + 1) % 4, (t + 2) % 4, (t + 3) % 4]) {
        const check = this.probe(px, pz, turn);
        if (!check.reason) {
          this.pos = check.at;
          break outer;
        }
      }
    this.centre.copy(this.pos).lerp(this.feet, 0.32);
    this.centre.y = this.pos.y + 1;
    this.orbit = this.pos.turn * quarter;
    this.frame(true);
  }
  private refreshSite() {
    const { at, reason } = this.probe(this.pos.x, this.pos.z, this.pos.turn);
    this.pos = at;
    this.reason = reason;
    this.scene.previewStudio(this.d, at, !!reason, this.yard);
    this.siteDirty = true;
    this.el('.st-site-info').innerHTML =
      `<small>朝${names[at.turn]}　距你 ${flat(this.feet, at).toFixed(1)} m</small><p>${reason || '地基可用'}</p>${reason ? '换个方向、缩小尺寸或走到开阔处再试。' : ''}`;
    this.footer();
  }
  frame(force = false) {
    if (this.root.hidden) return;
    const now = performance.now(),
      dt = (now - this.last) / 1000;
    this.last = now;
    if (!this.placing) {
      if (this.mode === 'walk') {
        const key = (a: string, b: string) => Number(this.keys.has(a) || this.keys.has(b));
        this.stage.step(
          key('KeyD', 'ArrowRight') - key('KeyA', 'ArrowLeft'),
          key('KeyS', 'ArrowDown') - key('KeyW', 'ArrowUp'),
          dt,
        );
      }
      this.stage.draw();
      return;
    }
    const r = this.view.getBoundingClientRect(),
      w = innerWidth,
      h = innerHeight;
    const size = [r.width, r.height, w, h].join(':');
    if (!force && this.lastRect === size) return;
    this.lastRect = size;
    this.siteDirty = true;
    const v = new T.Vector3(0, 16, 10)
      .multiplyScalar(
        this.distance *
          (this.yard ? Math.max(1.08, this.yard.depth / 10) : this.d.floors === 2 ? 1.2 : 1) *
          Math.max(1, h / Math.max(1, r.width), (h / Math.max(1, r.height)) * 0.85),
      )
      .applyAxisAngle(T.Object3D.DEFAULT_UP, this.orbit);
    this.camera.position.copy(this.centre).add(v);
    this.camera.lookAt(this.centre);
    this.camera.setViewOffset(w, h, (w - r.width) / 2 - r.x, (h - r.height) / 2 - r.y, w, h);
    this.camera.updateMatrixWorld();
  }
  key(e: KeyboardEvent) {
    const code = e.code;
    if (code === 'Escape') {
      e.preventDefault();
      if (!this.el('.st-overlay').hidden) this.overlay();
      else if (this.held) {
        this.cancelHeld();
        this.footer();
      } else if (this.placing || (this.inside && !this.target)) this.toDesign();
      else this.close();
      return;
    }
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    if (code === 'Tab') return;
    if ((e.ctrlKey || e.metaKey) && code === 'KeyZ') {
      e.preventDefault();
      if (!this.yard && (this.mode === 'design' || this.mode === 'room') && this.el('.st-overlay').hidden)
        this.act(e.shiftKey ? 'redo' : 'undo');
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if ((code === 'Space' || code === 'Enter') && e.target instanceof HTMLButtonElement) return;
    e.preventDefault();
    if (e.repeat && !code.startsWith('Arrow')) return;
    if (!this.el('.st-overlay').hidden) return;
    if (code === 'KeyI') return this.close();
    if (code === 'KeyQ' || code === 'KeyE') return this.act(code === 'KeyQ' ? 'left' : 'right');
    if (this.mode === 'walk') {
      if (code === 'KeyF' && this.target) return this.close();
      this.keys.add(code);
      return;
    }
    if (code === 'KeyR') return this.act('turn');
    if (code === 'Delete' || code === 'KeyX') return this.act('store');
    if (code === 'Enter' || code === 'Space') {
      if (this.placing) return this.act('build');
      if (this.held) return this.drop();
    }
    if (code.startsWith('Arrow') && (this.placing || this.held)) {
      const p = this.placing ? this.pos : this.held!;
      const v = new T.Vector3(
        Number(code === 'ArrowRight') - Number(code === 'ArrowLeft'),
        0,
        Number(code === 'ArrowDown') - Number(code === 'ArrowUp'),
      ).applyAxisAngle(T.Object3D.DEFAULT_UP, this.placing ? this.orbit : this.stage.yaw);
      const step = e.shiftKey ? 1 : 0.25;
      p.x = snap(p.x + v.x * step);
      p.z = snap(p.z + v.z * step);
      if (this.placing) this.refreshSite();
      else this.ghost();
    }
  }
}
