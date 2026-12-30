import { firstHome, buildingBill } from '../sim/firstHome';
import { remapCare } from '../sim/furnitureCare';
import { remapWater } from '../sim/homeWater';
import { available, craft, craftBill, craftLimit, craftShortage, isProject, projectKeys, projects, requires } from '../sim/crafts';
import { setCandidates, grouping, roomSet, moveSet, sameSet, setIssue, snapSet } from '../sim/furnitureSets';
import { refitHangings } from '../sim/hangings';
import { DetailDesk } from './DetailDesk';
import { living } from '../sim/living';
import { furnitureDegrees, setFurnitureDegrees } from '../sim/furniturePose';
import { dressFloor } from '../sim/decor';
import { decorControls } from './DecorControls';
import {
  paintRoom,
  zoneAt,
  roomsOn,
  assignPurpose,
  purposes,
  uses,
  missingPieces,
  type Purpose,
} from '../sim/roomStyles';
import { applianceAction, toggleAppliance } from '../world/HomeFurniture';
import { roomPicker } from './RoomPicker';
import { PlanEditor, finishChoices, stairPreview } from './PlanEditor';
import { planObstruction } from './StudioPlans';
import { fitPlanStairs, planIssue } from '../sim/studio';
import { stairLimits, validStairPlacement, hasStairs } from '../sim/studioStairs';
import { routeError } from '../sim/roomRoutes';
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
  itemLimit,
  needPlan,
  plans,
  preset,
  studioCost,
  studioLimit,
  study,
  templates,
  validDesign,
  validLayout,
  type Furnishing,
  type FurnitureKind,
  type StudioDesign,
  type StudioHouse,
  type StudioKind,
} from '../sim/studio';
import { liveKitRooms as kitRooms, furnishLiveKitRoom as furnishKitRoom } from '../sim/kitRoom';
import { type HomesteadScene, snap } from '../world/HomesteadScene';
import { localFeet, coversVisitor, inHome, homeLevel } from '../world/HomePassage';
import { studioPathZ } from '../world/StudioExterior';
import { StudioStage } from './StudioStage';
import { alternatives, DraftHistory, makeDraft, type Draft } from './StudioDraft';
import { BlueprintSheet, blueprintPanel } from './BlueprintSheet';
import './studio.css';

type Mode = 'fine' | 'design' | 'site' | 'room' | 'walk';
const colors = ['湖松青', '红陶', '靛蓝', '金麦'];
const names = ['南', '东', '北', '西'];
const quarter = Math.PI / 2;
const btn = (key: string, label: string, state?: boolean, disabled = false) =>
  `<button type="button" data-st="${key}" ${state === undefined ? '' : `aria-pressed="${state}"`} ${disabled ? 'disabled' : ''}>${label}</button>`;
const range = (key: string, label: string, v: number, min: number, max: number, unit = ' m') =>
  `<label class="st-range">${label}<input aria-label="${label}" type="range" data-tune="${key}" value="${v}" min="${min}" max="${max}"><output>${v}${unit}</output></label>`;
const studioName = (s: StudioHouse) =>
  s.id >= 1000
    ? (s.design.kitPlan?.cut ? 'L 形居室 ' : '拼装房 ') +
      (s.id % 100) +
      (s.id >= 1100 ? ' · 二层' : ' · 一层')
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
  private editor?: PlanEditor;
  private mode: Mode = 'design';
  private yard?: Courtyard;
  private history = new DraftHistory();
  private sheet?: BlueprintSheet;
  private original?: Draft;
  private target?: StudioHouse;
  private held?: Furnishing;
  private moving = -1;
  private pack: Furnishing[] = [];
  private magnet = true;
  private alignment = '';
  private level = 0;
  private zone = -1;
  private detail = new DetailDesk(
    (draft) => {
      if ((!draft.design.kitPlan && !validDesign(draft.design)) || !validLayout(draft.design, draft.items))
        return this.notify('请检查家具位置');
      this.history.push(draft);
      this.persist();
      this.paint();
    },
    () => this.paint(),
    (s) => this.notify(s),
  );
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
    return this.mode === 'room' || this.mode === 'walk' || this.mode === 'fine';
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
      const pick = (e.target as Element).closest<SVGGElement>('[data-region]');
      if (pick) return this.act('zone:' + pick.dataset.region);
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-st]');
      if (b && !b.disabled) return this.act(b.dataset.st!);
      const svg = (e.target as Element).closest<SVGSVGElement>('[data-surface]');
      if (svg && this.mode === 'fine') {
        const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM()!.inverse());
        this.detail.map(this.draft, this.level, { x: p.x, z: p.y });
      }
    });
    this.root.addEventListener('input', (e) => {
      const t = e.target as HTMLInputElement;
      // Keep the slider alive during pointer capture and keyboard repeats.
      if (t.hasAttribute('data-angle') && this.held) {
        setFurnitureDegrees(this.held, t.valueAsNumber);
        t.nextElementSibling!.textContent = furnitureDegrees(this.held) + '°';
        const issue = this.issue();
        this.stage.preview(this.members(), !!issue, this.grabbed());
        this.el('.st-bottom small').textContent = this.itemHint(issue);
        this.root.querySelector<HTMLButtonElement>('.st-bottom [data-st="drop"]')!.disabled = !!issue;
        return;
      }
      if (!t.dataset.tune) return;
      this.pendingTune ??= this.draft;
      const key = t.dataset.tune,
        value = Number(t.value);
      const d = { ...this.pendingTune.design, [key]: value };
      this.history.value = this.revised(d, this.pendingTune);
      t.nextElementSibling!.textContent = value + (key === 'windows' ? ' 扇' : ' m');
      this.stage.show(this.d, undefined);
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
    if (b.hangings?.length) d = refitHangings(b, d);
    if (!validStairPlacement(d)) {
      d = { ...d };
      delete d.stairInset;
      delete d.stairForward;
      if (!hasStairs(d)) delete d.stairMirror;
    }
    if (
      b.stairMirror !== d.stairMirror ||
      b.stairForward !== d.stairForward ||
      b.stairInset !== d.stairInset ||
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
  starter(compact:boolean) {
    if(this.target || this.placing)return;
    this.yard=undefined;
    this.level=0;
    this.mode='design';
    this.history.push(firstHome(compact));
    this.stage.resetCamera(false);
    this.paint();
    this.notify('预演中 · 查看室内可调整家具。确认建造才扣料，撤销可恢复上一方案');
  }
  open(id?: number) {
    this.root.hidden = false;
    this.stage ??= new StudioStage(this.view, this.hero);
    this.zone = -1;
    this.mode = 'design';
    this.level = 0;
    this.stage.resetCamera(false);
    const target = id ? this.houses().find((s) => s.id === id) : undefined;
    if (target) this.visit(target, true);
    else this.paint();
  }
  hide() {
    if (this.root.hidden) return;
    this.editor?.close();
    this.editor = undefined;
    this.root.hidden = true;
    this.yard = undefined;
    this.scene.clearPreview();
    this.stage.clear();
    this.keys.clear();
    this.down = undefined;
    this.held = undefined;
    this.pack = [];
    this.alignment = '';
    this.moving = -1;
    this.pendingTune = undefined;
    this.overlay();
    if (this.original) this.history.reset(this.original);
    this.original = undefined;
    this.target = undefined;
    this.zone = -1;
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
    if (edit && !this.scene.here(s.at)) return this.notify('请先抵达住宅所在区域');
    this.yard = undefined;
    this.overlay();
    this.original ??= this.draft;
    this.target = s;
    this.zone = -1;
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
    this.zone = -1;
    this.mode = 'design';
    this.level = 0;
    this.scene.clearPreview();
    this.paint();
  }
  private modify(d: StudioDesign) {
    const draft = this.revised(d);
    const issue = planIssue(draft.design);
    if (issue) return this.notify(issue);
    this.history.push(draft);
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
  private stairControls() {
    const d = this.d;
    if (!hasStairs(d)) return '';
    const limits = stairLimits(d);
    const shift = (key: 'stairInset' | 'stairForward', label: string, max: number) => {
      const v = d[key] ?? 0;
      return (
        '<div class="st-row"><b>' +
        label +
        '</b>' +
        btn(key + ':-1', '−', undefined, !v) +
        '<output>' +
        v +
        ' m</output>' +
        btn(key + ':1', '＋', undefined, v >= max) +
        '</div>'
      );
    };
    return (
      '<div class="st-row"><b>楼梯</b>' +
      btn('mirror:1', '靠左', !!d.stairMirror) +
      btn('mirror:0', '靠右', !d.stairMirror) +
      '</div>' +
      stairPreview(d) +
      shift('stairInset', '离侧墙', limits.inset) +
      shift('stairForward', '离后墙', limits.forward) +
      '<p>黄色标记为入户与起步点。每次移动 25 cm。调整楼梯将重新布置家具，可撤销。</p>'
    );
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
    const shortage=buildingBill(this.h,d,this.feet).filter(c=>c.gap)
      .map(c=>c.name+' 缺 '+c.gap+' · '+c.source).join('<br>');
    return `<div class="st-section"><b>第一间家　/　免接管线</b>
      <div class="st-row">${btn('first:1','轻居 · 省木')}${btn('first:0','炉边 · 带柜')}</div>
      <small>${shortage||'床、餐桌与座椅随屋配齐 · 可替换家具，确认建造才扣料'}</small></div>
      <div class="st-section st-catalogue">${(Object.keys(templates) as StudioKind[])
      .map(
        (k) =>
          `<button data-st="kind:${k}" aria-pressed="${d.kind === k}"><img alt="" src="${this.stage.thumb(preset(k))}"><span>${templates[k]}${k === 'lodge' && !this.h.plans?.includes('lodge') ? ' · 锁' : ''}</span></button>`,
      )
      .join('')}<button data-st="compare"><i aria-hidden="true"></i><span>对比 6 款</span></button></div>
    <div class="st-section">
    ${enclosed(d) ? '<div class="st-row">' + btn('plan', d.outline ? '编辑自由户型' : '户型 · 隔断') + btn('decorate', '室内装修') + '</div>' : ''}
    ${d.outline || d.dividers?.length ? '<small>已绘制户型 · 清除隔断并恢复矩形后可改尺寸</small>' : range('width', enclosed(d) ? '面宽' : '跨度', d.width, 4, 10)}
    ${
      enclosed(d)
        ? (d.outline || d.dividers?.length ? '' : range('depth', '进深', d.depth, 4, 8)) +
          range('windows', '开窗', d.windows, 1, 3, ' 扇') +
          `<div class="st-row">${btn('floors:1', '一层', d.floors === 1)}${btn('floors:2', '二层' + (this.h.plans?.includes('upper') ? '' : ' · 锁'), d.floors === 2)}</div>
      ${this.stairControls()}` +
          (d.outline
            ? '<small>自由轮廓 · 平顶</small>'
            : `<div class="st-row">${btn('roof:gable', '双坡', d.roof === 'gable')}${btn('roof:flat', '平顶', d.roof === 'flat')}${btn('roof:shed', '单坡' + (this.h.plans?.includes('shed') ? '' : ' · 锁'), d.roof === 'shed')}</div>`)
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
    if (this.mode === 'fine')
      return `<div class="st-section">${floors}<div class="st-row"><b>试光</b>${['晴昼','黄昏','星夜'].map((name,i)=>btn('sky:'+i,name,this.stage.sky===i)).join('')}</div>${this.detail.controls(this.draft, this.level)}</div>`;
    if (this.mode === 'walk')
      return `<div class="st-section">${floors}<h3>${this.target ? '回到家中' : '室内预览'}</h3>
      <p>W A S D 或方向键移动，拖动场景环绕视角。${this.d.floors === 2 ? '预览可点楼层切换，返回世界后可沿楼梯行走。' : ''}</p>
      <div class="st-pad">${['KeyW', 'KeyA', 'KeyS', 'KeyD'].map((key, i) => `<button data-step="${key}" aria-label="${['前', '左', '后', '右'][i]}移">${'↑←↓→'[i]}</button>`).join('')}</div></div>`;
    const zones = this.d.kitPlan ? [] : roomsOn(this.d, this.level);
    if (this.zone >= zones.length) this.zone = -1;
    const style = this.d.roomStyles?.find((s) => s.level === this.level && s.room === this.zone);
    const missing = style?.purpose ? missingPieces(this.draft.items, zones, style) : [];
    const profile = this.zone >= 0 ? living(this.draft, this.level, this.zone, zones) : undefined;
    const stats = profile?.purpose
      ? `<div class="st-life">
    ${[
      ['配套', profile.support, profile.total],
      ['照明', profile.illumination, 3],
      ['舒适', profile.comfort, 3],
    ]
      .map(
        ([name, n, max]) =>
          `<div>${name} <b>${n} / ${max}</b><i style="--fill:${(Number(n) * 100) / Number(max)}%"></i></div>`,
      )
      .join('')}
    <small>${profile.ready ? (profile.purpose === 'sleep' ? '舒适卧室 · 床边每秒恢复 2 生命与四相各 25 技力' : ['study', 'lounge', 'dining'].includes(profile.purpose) ? '舒适座席 · 坐下每秒恢复四相各 5 技力' : '生活配套齐全') : '配齐家具，打开灯具，再添地毯、绿植或装饰。'}</small></div>`
      : '';
    const functionPanel =
      this.zone < 0
        ? ''
        : `<div class="st-uses">${uses.map((k) => btn('use:' + k, purposes[k].name, style?.purpose === k)).join('')}</div>
    ${style?.purpose ? `<div class="st-row"><b>${purposes[style.purpose].name}</b>${btn('use:none', '取消用途')}</div><small>${missing.length ? '建议补齐 · ' + missing.map((k) => furniture[k].name).join('、') : '配套家具已齐'}</small>` : '<small>选择用途可查看本区的配套家具建议。</small>'}`;
    const appliances = this.draft.items
      .map((f, index) =>
        f.level === this.level && applianceAction(f)
          ? btn('toggle:' + index, applianceAction(f) + ' · ' + (index + 1))
          : '',
      )
      .join('');
    const decor = this.d.kitPlan
      ? ''
      : `<div class="st-row">${btn('plan', this.target ? '改造门窗 · 隔断' : '户型 · 隔断')}<b>${this.zone < 0 ? '全屋饰面' : '局部饰面'}</b></div>
    ${roomPicker(this.d, zones, this.zone, this.level)}${functionPanel}${stats}
    ${finishChoices({ ...this.d, ...style }, this.level)}
    <div class="st-row st-scenes"><b>全屋光照</b>${['自然', '暖暮', '月色'].map((name, i) => btn('lighting:' + i, name, (this.d.lighting ?? 0) === i)).join('')}</div>${decorControls(this.d, this.level)}`;
    return `<div class="st-section">${floors}<div class="st-row">${btn('make','家具制作图鉴')}<small>巡林系列　${projectKeys.filter(k=>!requires(this.h,k)).length} / 3 已解锁</small></div>${decor}${appliances ? '<div class="st-switches">' + appliances + '</div>' : ''}<div class="st-row">${btn('magnet', this.magnet ? '吸附 · 开' : '吸附 · 关', this.magnet)}${btn('link', '自选组合', false, count < 2)}</div>
    <div class="st-row"><b>组合摆放</b><small>R 整组旋转</small></div>
    <div class="st-uses">${uses.map((k) => btn('set:' + k, purposes[k].name, style?.purpose === k)).join('')}</div>
    <small>点选套组预览，按住 Alt 暂停吸附。方向键微调。</small>
    <div class="st-row"><strong>配套家具</strong><small>${count} / ${itemLimit} 件</small></div>
      <div class="st-catalogue st-props">${(Object.keys(furniture) as FurnitureKind[]).map((k) => `<button data-st="item:${k}" aria-pressed="${this.held?.kind === k}"><img alt="" src="${this.stage.thumb(k)}"><span>${furniture[k].name}${isProject(k)?(requires(this.h,k)?' · 锁': ' ×'+Math.max(0,this.stock(k))):''}</span></button>`).join('')}</div>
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
          btn('fine', '细装', this.mode === 'fine') +
          btn('walk', '漫游', this.mode === 'walk')
        : btn('single', '单栋', !this.yard) +
          btn('yards', '院落', !!this.yard) +
          btn('houses', '我的建筑') +
          (this.yard ? '' : btn('share', '图纸分享'));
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
  private footer(issue = this.issue()) {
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
      content = `<small>${this.mode === 'walk' ? '拖动环绕 · 滚轮缩放' : this.held ? this.itemHint(issue) : '点击家具搬动 · 右键收纳 · 拖动空处环绕'}</small>
      ${this.held && !this.pack.length ? `<label class="st-range">朝向<input type="range" data-angle aria-label="家具朝向" min="0" max="359" step="1" value="${furnitureDegrees(this.held)}"><output>${furnitureDegrees(this.held)}°</output></label>` : ''}
      <div class="st-row">${
        this.held
          ? btn('turn', 'R +90°') +
            (this.pack.length && this.moving >= 0 ? btn('unlink', '解组') : '') +
            (this.moving >= 0 ? btn('store', '收纳') : '') +
            btn('cancel', '取消') +
            btn('drop', '放置', true, !!issue)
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
    if (this.mode === 'fine')
      content = `<small>编辑即生效 · 可撤销</small><div class="st-row">${btn('room', '返回布置')}${btn('walk', '室内漫游', true)}</div>`;
    this.el('.st-bottom').innerHTML = content;
  }
  private overlay(title = '', body = '') {
    const el = this.el('.st-overlay');
    this.sheet = undefined;
    this.el('.st-rail').inert = false;
    el.hidden = !title;
    el.innerHTML = title
      ? `<div class="st-modal"><div class="st-row"><strong>${title}</strong>${btn('dismiss', '关闭 ×')}</div>${body}</div>`
      : '';
  }
  private stock(key: typeof projectKeys[number]) {
    return available(this.h, key, this.draft.items, this.target?.id);
  }
  private workshop(filter='all') {
    const h=this.h;
    const madeCount=projectKeys.filter(k=>h.crafted?.[k]).length;
    const tabs=[['all','手作图纸'],['ready','可制作'],['locked','待解锁'],['basic','基础家具']];
    const nav='<div class="st-index">'+tabs.map(([k,name])=>btn('make:'+k,name,filter===k)).join('')+'</div>';
    const basic = (Object.keys(furniture) as FurnitureKind[]).filter(k=>!isProject(k));
    const title='家具制作图鉴　/　巡林收藏 '+madeCount+' · '+projectKeys.length;
    if(filter==='basic'){
      const cards=basic.map(k=>{
        const f=furniture[k];
        return `<button data-st="placeCraft:${k}"><img src="${this.stage.thumb(k)}" alt=""><b>${f.name}</b><small>${f.w} × ${f.d} m</small></button>`;
      }).join('');
      return this.overlay(title,nav+'<p>基础家具 · 已开放　选择后直接布置，无需材料</p><div class="st-basic">'+cards+'</div>');
    }
    const cards=projectKeys.map((key,i)=>{
      const {cost,use}=projects[key],prior=requires(h,key),f=furniture[key];
      const bill=craftBill(h,key),lack=describe(bill.missing),stored=describe(bill.stored);
      const made=h.crafted?.[key]??0,n=this.stock(key);
      const reason=prior?'需先制作'+furniture[prior].name:made>=craftLimit?'已达上限':lack?'还缺 '+lack:'';
      if ((filter==='locked'&&!prior)||(filter==='ready'&&reason))return '';
      return `<div class="st-project"><img alt="" src="${this.stage.thumb(key)}"><div>
        <b>0${i+1}　${f.name}</b>　${prior?'未解锁':made?'已收集':'新图纸'}
        <small>${f.w} × ${f.d} m　·　${use}</small>
        <small>用料　${describe(cost)}</small>
        <em>${reason||(stored?'自动取柜　'+stored:'随身材料充足')}</em>
        </div><div>${btn('craft:'+key,'制作 1 件',!reason,!!reason)}
        ${btn('placeCraft:'+key,'布置',false,n<=0)}
        <small>${n<0?'待补 '+(-n):'可用 '+n} / 已制 ${made}</small></div></div>`;
    }).join('');
    this.overlay(title,nav+'<div class="st-supply">背包　'+(describe(h.cargo)||'空')+'<br>储物柜　'+(describe(h.locker??{})||'空')+'</div>'+
      (cards||'<p>'+(filter==='locked'?'已解锁全部巡林图纸':'当前材料不足，请查看手作图纸')+'</p>')+
      '<p>背包优先，缺口自动从柜中补齐。首次制作解锁下一张图纸。收起后可再次布置。</p>');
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
                  this.scene.here(s.at) && flat(this.feet, s.at) <= reach(this.h) &&
                  (inHome(s, this.feet) || Math.abs(this.feet.y - s.at.y) <= (legacy ? 4 : 2));
                return `<div class="st-home"><img src="${this.stage.thumb(s.design)}" alt=""><div><b>${studioName(s)}</b><small>${flat(this.feet, this.scene.localPoint(s.at)).toFixed(1)} m　${legacy ? '房屋拼装' : describe(studioCost(s.design))}</small></div>
        <div class="st-row">${legacy ? '' : btn('copy:' + id, '套用') + btn('share:' + id, '分享')}${enclosed(s.design) ? btn('visit:' + id, '入室', true, !near) : ''}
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
      case 'first':return this.starter(i===1);
      case 'plan':
        this.cancelHeld();
        this.keys.clear();
        this.editor = new PlanEditor(
          this.root,
          this.draft,
          this.level,
          !!this.target,
          this.guest(),
          (draft, level) => {
            this.editor?.close();
            this.editor = undefined;
            if (draft) {
              if (this.obstructs(draft.items)) return this.notify('请移开角色或关闭自动布置');
              this.zone = -1;
              this.history.push(draft);
              this.mode = 'room';
              this.level = level ?? 0;
              this.persist();
            }
            this.paint();
          },
          (design) => this.remodelError(design),
        );
        return;
      case 'use': {
        if (this.zone < 0 || (arg !== 'none' && !uses.includes(arg as Purpose))) return;
        const design = assignPurpose(d, this.level, this.zone, arg === 'none' ? undefined : (arg as Purpose));
        this.history.push({ ...this.draft, design });
        this.persist();
        break;
      }
      case 'zone':
        this.zone = i;
        break;
      case 'toggle': {
        const item = this.draft.items[i];
        if (item && item.level === this.level && applianceAction(item)) {
          this.history.push({ ...this.draft, items: toggleAppliance(this.draft.items, item) });
          this.persist();
        }
        break;
      }
      case 'decor':
        this.history.push({ ...this.draft, design: dressFloor(d, this.level, arg) });
        this.persist();
        break;
      case 'sky':
        this.stage.sky=i;
        break;
      case 'lighting':
        this.history.push({ ...this.draft, design: { ...d, lighting: i as 0 | 1 | 2 } });
        this.persist();
        break;
      case 'floorStyle':
      case 'wallStyle':
        this.history.push({ ...this.draft, design: paintRoom(d, this.level, this.zone, cmd, i) });
        this.persist();
        break;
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
        if (building && !this.scene.here(building.at)) return this.notify('请先抵达住宅所在区域');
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
          const issue = (this.target && craftShortage(this.h, this.draft.items, this.target.id)) || this.remodelError(this.d) || planObstruction(this.d, this.draft.items, this.guest());
          if (issue || this.obstructs(this.draft.items)) {
            this.history.travel(cmd === 'undo');
            return this.notify(issue || '请先移开室内的角色');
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
      case 'mirror':
        return this.modify({ ...d, stairMirror: !!i });
      case 'stairInset':
      case 'stairForward': {
        const next = { ...d, [cmd]: (d[cmd] ?? 0) + i * 0.25 };
        if (validStairPlacement(next)) this.modify(next);
        return;
      }
      case 'floors': {
        if (i === d.floors) return;
        if (i === 1) {
          return this.modify({
            ...d,
            floors: 1,
            upperOutline: undefined,
            balcony: undefined,
            sideDecks: undefined,
            extraVoids: undefined,
            windowPlan: d.windowPlan?.filter((p) => !p.level),
            atrium: undefined,
            dividers: d.dividers?.filter((w) => !w.level),
            roomStyles: d.roomStyles?.filter((s) => !s.level),
          });
        }
        const upper = { ...d, floors: 2 as const };
        const next = fitPlanStairs(upper);
        if (!next) return this.notify(planIssue(upper) || '未找到安全梯位，请调整隔断或选择凹廊复式');
        return this.modify(next);
      }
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
        const source = arg ? s() : this.draft;
        if (!source || source.design.kitPlan) return;
        this.overlay('建筑图纸　/　分享与变体', blueprintPanel);
        this.el('.st-rail').inert = true;
        this.sheet = new BlueprintSheet(this.el('.st-print'), source, this.h);
        this.el('[data-st=dismiss]').focus({ preventScroll: true });
        return;
      }
      case 'select':
        this.root.querySelector('textarea')!.select();
        return;
      case 'import': {
        const draft = this.sheet?.preview();
        if (!draft) return this.notify('图纸无效，请检查参数和家具位置');
        // Sharing from a built home is read-only. Return to a separate
        // unplaced draft before pushing the preview onto its history.
        if (this.target || this.inside) this.toDesign();
        this.yard = undefined;
        this.level = 0;
        this.history.push(draft);
        this.overlay();
        this.stage.resetCamera(false);
        this.notify('已载入独立预演 · 可撤销，确认建造才扣料');
        break;
      }
      case 'fine':
        if (arg) return this.detail.act(arg, this.draft, this.level);
        this.detail.reset();
        this.detail.section = 'top';
        this.mode = 'fine';
        break;
      case 'room':
      case 'walk':
        this.mode = cmd;
        break;
      case 'level':
        this.detail.reset();
        this.zone = -1;
        this.level = i;
        break;
      case 'magnet':
        this.magnet = !this.magnet;
        if (this.held) {
          this.alignment = '';
          const b = this.el('[data-st=magnet]');
          b.textContent = this.magnet ? '吸附 · 开' : '吸附 · 关';
          b.setAttribute('aria-pressed', String(this.magnet));
          this.ghost();
          return;
        }
        break;
      case 'set':
        if (uses.includes(arg as Purpose)) this.selectSet(arg as Purpose);
        return;
      case 'link': {
        this.cancelHeld();
        this.footer();
        const list = this.draft.items
          .map((f, j) =>
            f.level !== this.level
              ? ''
              : `<label><input type="checkbox" data-piece="${j}" ${f.bundle ? 'disabled' : ''}>${furniture[f.kind].name}　${f.bundle ? '组 ' + f.bundle : '(' + f.x + ', ' + f.z + ')'}</label>`,
          )
          .join('');
        this.overlay(
          '自选组合',
          `<p>勾选本层至少两件家具。已编组的家具可在场景中点选后解组。</p><div class="st-pieces">${list}</div>${btn('join', '确认组合', true)}`,
        );
        return;
      }
      case 'join': {
        const indices = Array.from(
          this.root.querySelectorAll<HTMLInputElement>('[data-piece]:checked'),
          (v) => Number(v.dataset.piece),
        );
        if (indices.length < 2) return this.notify('至少选择两件家具');
        this.overlay();
        this.changeItems(grouping(this.draft.items, indices));
        return;
      }
      case 'unlink':
        if (this.moving >= 0) this.changeItems(grouping(this.draft.items, this.grabbed(), true));
        return;
      case 'make':
        return this.workshop(arg);
      case 'craft':
        if (isProject(arg) && craft(this.h,arg)) {
          this.save('已制作 · ' + furniture[arg].name);
          this.paint();
        }
        return this.workshop();
      case 'placeCraft':
      case 'item':
        if (cmd === 'placeCraft') {
          this.overlay();
          this.paint();
        }
        if (isProject(arg) && this.stock(arg)<=0) return this.workshop();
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
          this.alignment = '';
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
  private remodelError(d: StudioDesign) {
    return this.target ? this.scene.renovationError(this.h, this.target, d, this.feet) : '';
  }
  private persist() {
    const t = this.target;
    if (!t) return;
    const items = this.draft.items;
    if (!validLayout(this.d, items) || craftShortage(this.h, items, t.id)) return;
    if (t.id >= 1000) {
      if (!furnishKitRoom(this.h, t.id, items)) return;
    } else {
      remapWater(this.h, t, this.d);
      remapCare(t, items);
      t.design = structuredClone(this.d);
      t.items = structuredClone(items);
    }
    this.save('已更新室内布置');
  }
  private obstructs(items: Furnishing[]) {
    return (
      !!this.target &&
      (this.target.id < 1000 || this.target.design.kitPlan !== undefined) &&
      coversVisitor(this.target, items, this.feet)
    );
  }
  private guest() {
    const t = this.target;
    return t && inHome(t, this.feet)
      ? {
          ...localFeet(t, this.feet),
          level: homeLevel(t, this.feet),
          covers: (items: Furnishing[]) => this.obstructs(items),
        }
      : undefined;
  }
  private passage(items: Furnishing[], level = this.level) {
    const target = this.target;
    const visitor =
      target && inHome(target, this.feet) && homeLevel(target, this.feet) === level
        ? localFeet(target, this.feet)
        : undefined;
    return routeError(this.d, items, level, visitor);
  }
  private changeItems(items: Furnishing[]) {
    const missing = craftShortage(this.h, items, this.target?.id);
    if (missing && items.length >= this.draft.items.length) return this.notify(missing);
    if (this.obstructs(items)) return this.notify('请给室内的角色留出站位');
    if (!validLayout(this.d, items)) return this.notify('位置或通路无效，请调整布置');
    const blocked = this.passage(items);
    if (blocked && items.length >= this.draft.items.length) return this.notify(blocked);
    this.history.push({ ...this.draft, items });
    this.persist();
    this.paint();
  }
  private removeItem(index: number) {
    const items = this.draft.items;
    this.changeItems(items.filter((f, idx) => idx !== index && !sameSet(f, items[index])));
  }
  private grabbed() {
    if (this.moving < 0) return [];
    const result = [this.moving];
    if (this.pack.length)
      this.draft.items.forEach((f, j) => {
        if (j !== this.moving && sameSet(f, this.held!)) result.push(j);
      });
    return result;
  }
  private lift(index: number) {
    this.moving = index;
    this.held = { ...this.draft.items[index] };
    const other = this.draft.items.filter((f, j) => index !== j && sameSet(f, this.held!));
    this.pack = other.length ? [this.draft.items[index], ...other] : [];
  }
  private rest() {
    const moving = this.grabbed();
    return this.draft.items.filter((_, i) => !moving.includes(i));
  }
  private members() {
    return this.pack.length ? moveSet(this.pack, this.held!) : [this.held!];
  }
  private issue() {
    if (!this.held) return '';
    const group = this.members(),
      rest = this.rest();
    return (
      craftShortage(this.h, [...rest, ...group], this.target?.id) ||
      setIssue(this.d, rest, group) ||
      (this.obstructs(group) ? '这里是角色的站位' : '') ||
      this.passage([...rest, ...group])
    );
  }
  private itemHint(issue: string) {
    const label = this.pack.length ? this.pack.length + ' 件组合' : furniture[this.held!.kind].name;
    return (
      label +
      '　' +
      (issue ||
        (this.alignment ? this.alignment + ' · ' : '') +
          (this.pack.length ? 'R 转向 · 点击放置' : '点击放置 · [ ] 微调'))
    );
  }
  private selectSet(key: Purpose) {
    this.cancelHeld();
    this.pack = roomSet(key, this.level, this.draft.items);
    const zones = this.zone >= 0 ? roomsOn(this.d, this.level) : [];
    const center = zones[this.zone]?.center ?? { x: 0, z: 0 };
    this.held = { ...this.pack[0], x: snap(center.x), z: snap(center.z) };
    // Try the selected room first, without ever replacing its existing furniture.
    let attempts = 0;
    for (const pose of setCandidates(this.d, this.held, center)) {
      const members = moveSet(this.pack, pose);
      if (zones.length && members.some((f) => zoneAt(zones, f.x, f.z) !== this.zone)) continue;
      if (setIssue(this.d, this.draft.items, members) || this.obstructs(members)) continue;
      if (!this.passage([...this.draft.items, ...members])) {
        this.held = pose;
        break;
      }
      if (++attempts >= 16) break;
    }
    this.ghost();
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
    const issue = this.issue();
    this.stage.preview(this.members(), !!issue, this.grabbed());
    this.root
      .querySelectorAll<HTMLElement>('[data-st^="item:"]')
      .forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.st === 'item:' + this.held!.kind)));
    this.footer(issue);
  }
  private cancelHeld() {
    this.moving = -1;
    this.held = undefined;
    this.pack = [];
    this.alignment = '';
    this.stage.clearGhost();
    this.root
      .querySelectorAll<HTMLElement>('[data-st^="item:"]')
      .forEach((b) => b.setAttribute('aria-pressed', 'false'));
  }
  private drop() {
    if (!this.held) return;
    const issue = this.issue();
    if (issue) return this.notify(issue);
    const items = this.draft.items.slice();
    const members = this.members();
    if (this.moving >= 0) this.grabbed().forEach((idx, j) => (items[idx] = members[j]));
    else items.push(...members);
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
        this.lift(g.index);
      }
      g.moved = true;
      if (!this.held) {
        this.stage.yaw = g.yaw - dx * 0.009;
        this.stage.pitch = T.MathUtils.clamp(g.pitch + dy * 0.006, 0.14, 1.57);
        this.stage.draw(true);
        return;
      }
    }
    // A picked item can be rotated in place without following the cursor to the slider.
    if (this.held && (g || this.moving < 0 || e.type === 'pointerup')) {
      const hit = this.stage.point(e);
      if (hit) {
        const point =
          this.magnet && !e.altKey
            ? snapSet(this.d, this.rest(), this.pack.length ? this.pack : [this.held], this.held, hit)
            : { x: snap(hit.x), z: snap(hit.z), hint: '' };
        if (this.held.x !== point.x || this.held.z !== point.z || this.alignment !== point.hint) {
          this.held.x = point.x;
          this.held.z = point.z;
          this.alignment = point.hint;
          this.ghost();
        }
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
    } else if (this.mode === 'fine' && !g.moved && this.detail.section === 'top') {
      const hit = this.stage.surfaceHit(e);
      if (hit) this.detail.place(this.draft, hit, hit.index);
      else this.notify('请点击家具台面或侧栏网格');
    } else if (this.mode === 'room') {
      if (this.held) {
        this.movePointer(e);
        this.drop();
      } else if (g.index >= 0) {
        this.lift(g.index);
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
    if (this.root.hidden || this.editor) return;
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
    if (this.editor) return this.editor.key(e);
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
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
      if (
        !e.target.hasAttribute('data-angle') ||
        !['KeyR', 'BracketLeft', 'BracketRight', 'Enter'].includes(code)
      )
        return;
    }
    if (code === 'Tab') return;
    if ((e.ctrlKey || e.metaKey) && code === 'KeyZ') {
      e.preventDefault();
      if (
        !this.yard &&
        (this.mode === 'design' || this.mode === 'room' || this.mode === 'fine') &&
        this.el('.st-overlay').hidden
      )
        this.act(e.shiftKey ? 'redo' : 'undo');
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if ((code === 'Space' || code === 'Enter') && e.target instanceof HTMLButtonElement) return;
    e.preventDefault();
    if (this.held && (code === 'BracketLeft' || code === 'BracketRight') && this.el('.st-overlay').hidden) {
      if (this.pack.length) return this.notify('组合按 R 转向，解组后可逐度旋转');
      const delta = (code === 'BracketLeft' ? -1 : 1) * (e.shiftKey ? 15 : 1);
      setFurnitureDegrees(this.held, furnitureDegrees(this.held) + delta);
      return this.ghost();
    }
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
      else {
        this.alignment = '';
        this.ghost();
      }
    }
  }
}
