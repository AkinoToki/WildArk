import type { Draft } from './StudioDraft';
import { fitPlanStairs, furniture, type StudioDesign } from '../sim/studio';
import {
  entrances,
  entryFrame,
  entryEdge,
  lineBox,
  outlineArea,
  rectangle,
  wallParts,
  type Point,
} from '../sim/floorPlan';
import { hasStairs, stairPath } from '../sim/studioStairs';
import { furnitureDegrees } from '../sim/furniturePose';
import { panes, paneAt, paneEnds, setExit, moveDoor, openingIssue } from '../sim/openings';
import { deckDoors, extensions, atriums, type Wing, type Opening } from '../sim/upperPlan';
import {
  independent,
  twinPlan,
  roofGarden,
  duplexPlan,
  fitPlan,
  samplePlan,
  type Guest,
} from './StudioPlans';
import './planEditor.css';

type Mode = 'addExit' | 'window' | 'moveDoor' | 'void' | 'adjust' | 'draw' | 'wall' | 'door' | 'erase';
const tools = {
  addExit: '加副门',
  window: '布置窗户',
  moveDoor: '移门洞',
  void: '画挑空',
  adjust: '调轮廓',
  draw: '重绘外墙',
  wall: '隔断',
  door: '带门隔断',
  erase: '擦除',
};
const hints = {
  addExit: '点另一段外墙增设副门。每段一扇，门心距墙角至少 1.25 米。',
  window: '点击蓝线选窗，再点外墙移动。点空墙加窗，重复点击取消选中。',
  moveDoor: '一层点外墙移动入户门，门心距转角至少 1.25 米。点带门隔断移动内门。',
  void: '点选挑空矩形的两个对角。请给梯井与上层动线留出净空。',
  adjust: '拖动圆点改变外墙，点击边线增加顶点。金色基准点固定。',
  draw: '从入口左端出发，沿左、后、右墙依次点选，点击金色起点闭合。',
  wall: '依次点选隔断的两个端点。整墙分隔会阻断通行，请为房间留门。',
  door: '依次点选两端，中央自动留出 1.5 米门洞。可用端点连接其他隔断。',
  erase: '点击隔断移除整段，或点击外墙圆点删除顶点。',
};
const button = (id: string, title: string, selected = false, disabled = false) =>
  `<button type="button" data-fp="${id}" aria-pressed="${selected}" ${disabled ? 'disabled' : ''}>${title}</button>`;
const line = (a: Point, b: Point, attrs = '') =>
  `<line x1="${a.x}" y1="${a.z}" x2="${b.x}" y2="${b.z}" ${attrs}/>`;
const circle = (p: Point, r: number, attrs = '') => `<circle cx="${p.x}" cy="${p.z}" r="${r}" ${attrs}/>`;
const pairs = (p: Point[]) => p.map((v) => v.x + ',' + v.z).join(' ');
const marker = (v: Opening | undefined, label: string, color: string) =>
  !v
    ? ''
    : `<rect x="${v.x - v.w / 2}" y="${v.z - v.d / 2}" width="${v.w}" height="${v.d}" fill="${color}" fill-opacity=".21" stroke="${color}" stroke-dasharray=".1 .05" stroke-width=".055"/><text x="${v.x}" y="${v.z}">${label}</text>`;
const floors = ['浅榉', '胡桃', '白蜡', '青灰'],
  walls = ['松青', '陶霞', '靛蓝', '麦穗'];
export const finishChoices = (d: StudioDesign, level: number) =>
  ['floorStyle', 'wallStyle']
    .map((key, i) => {
      const val = i ? (d.wallStyle ?? d.palette) : (d.floorStyle ?? level);
      return `<div class="st-row st-finish"><b>${i ? '墙面' : '地板'}</b>${(i ? walls : floors).map((name, j) => `<button data-st="${key}:${j}" aria-pressed="${val === j}"><i style="background:#${(i ? ['55a598', 'c46045', '5973a5', 'e49b31'] : ['e0a162', 'ae7046', 'efdbb9', '779290'])[j]}"></i>${name}</button>`).join('')}</div>`;
    })
    .join('');

export function stairPreview(d: StudioDesign) {
  const path = stairPath(d);
  return `<svg class="st-stair-preview" viewBox="${-d.width / 2 - 0.2} ${-d.depth / 2 - 0.2} ${d.width + 0.4} ${d.depth + 0.4}" role="img" aria-label="楼梯平面，金色为入户方向">
    <rect x="${-d.width / 2}" y="${-d.depth / 2}" width="${d.width}" height="${d.depth}" fill="#243f46" stroke="#63868a" stroke-width=".1"/>
    <polyline points="${pairs(path)}" fill="none" stroke="#91dfcf" stroke-width="1" stroke-linejoin="round"/>
    <polyline points="${pairs(path)}" fill="none" stroke="#32565a" stroke-width=".75" stroke-dasharray=".05 .19"/>
    ${entrances(d)
      .map(entryFrame)
      .map((entry) =>
        line(entry.point(-0.75, 0), entry.point(0.75, 0), 'stroke="#ffcd45" stroke-width=".24"'),
      )
      .join('')}
    ${circle(path[0], 0.24, 'fill="#ffcd45"')}</svg>`;
}
export class PlanEditor {
  private host = document.createElement('section');
  private svg: SVGSVGElement;
  private d: StudioDesign;
  private history: { design: StudioDesign; mode: Mode; auto: boolean; level: number }[] = [];
  private mode: Mode;
  private side: 0 | Wing['side'] = 0;
  private selected = -1;
  private width = 1.25;
  private from?: Point;
  private drag?: number;
  private auto = false;
  private background: HTMLElement[];
  private warning = '';
  private readonly editable: boolean;
  constructor(
    parent: HTMLElement,
    private source: Draft,
    private level: number,
    placed: boolean,
    private guest: Guest | undefined,
    private finish: (draft?: Draft, level?: number) => void,
    private checkSite: (design: StudioDesign) => string = () => '',
  ) {
    this.d = structuredClone(source.design);
    this.editable = !placed;
    this.mode = this.editable ? 'adjust' : 'moveDoor';
    this.host.className = 'st-plan';
    this.host.innerHTML = `<div class="fp-board">
    <div class="fp-title"><div><b>户型绘制</b><small></small></div><div class="st-row">${button('undo', '↶ 上一步')}${button('cancel', '退出 ×')}</div></div>
    <svg aria-label="户型绘图板" role="application"></svg>
    <div class="fp-key"><span>■ 外墙</span><span>━ 隔断</span><span>◆ 门洞</span><span style="color:#1276ab">━ 窗</span><output>每格 25 cm</output></div>
    </div><section class="st-rail"><div class="st-scroll"></div><div class="st-bottom"></div></section>`;
    this.background = Array.from(parent.children).filter(
      (child): child is HTMLElement => child instanceof HTMLElement && !child.inert,
    );
    this.background.forEach((el) => (el.inert = true));
    parent.append(this.host);
    this.svg = this.host.querySelector('svg')!;
    this.host.addEventListener('click', (ev) => {
      const b = (ev.target as Element).closest<HTMLButtonElement>('[data-fp]');
      if (b && !b.disabled) this.act(b.dataset.fp!);
    });
    this.svg.oncontextmenu = (e) => {
      e.preventDefault();
      this.act('undo');
    };
    this.svg.onpointerdown = (e) => {
      if (e.button === 0) this.pick(e);
    };
    this.svg.onpointermove = (e) => this.hover(e);
    this.svg.onpointerup = this.svg.onpointercancel = () => {
      if (this.drag !== undefined) {
        this.drag = undefined;
        this.paint();
      }
    };
    this.svg.onpointerleave = () => {
      this.svg.querySelector('.fp-hover')?.replaceChildren();
    };
    this.paint();
  }
  close() {
    this.host.remove();
    this.background.forEach((el) => (el.inert = false));
  }
  key(e: KeyboardEvent) {
    if (e.code === 'Escape' || e.code === 'KeyI') {
      e.preventDefault();
      this.act('cancel');
    }
    if (e.code === 'KeyZ' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      this.act('undo');
    }
  }
  private gate = 0;
  private save() {
    this.history.push({
      design: structuredClone(this.d),
      mode: this.mode,
      auto: this.auto,
      level: this.level,
    });
    if (this.history.length > 48) this.history.shift();
  }
  private fitted() {
    const fit = fitPlan(this.d, this.source, this.guest, this.auto);
    if (!fit.error) fit.error = this.checkSite(fit.design);
    return fit;
  }
  private act(key: string) {
    this.warning = '';
    const selected = this.selected;
    if (!key.startsWith('width') && !key.startsWith('slide')) this.selected = -1;
    if (key === 'cancel') return this.finish();
    if (key === 'apply') {
      if (this.mode === 'draw' || this.from) return;
      const fit = this.fitted();
      if (!fit.error) return this.finish({ design: fit.design, items: fit.items }, this.level);
    } else if (key === 'undo') {
      if (this.from) this.from = undefined;
      else {
        const prev = this.history.pop();
        if (prev) {
          this.d = prev.design;
          this.mode = prev.mode;
          this.auto = prev.auto;
          this.level = prev.level;
        }
      }
    } else if (key.startsWith('gate')) {
      this.gate = Number(key.slice(4));
      this.from = undefined;
      this.mode = 'moveDoor';
    } else if (key === 'dropExit' && this.gate && this.d.exits) {
      this.save();
      this.d.exits.splice(this.gate - 1, 1);
      if (!this.d.exits.length) delete this.d.exits;
      this.gate = 0;
      this.mode = 'moveDoor';
      this.from = undefined;
    } else if (key === 'unpane' || key === 'noPanes' || key === 'glassAuto') {
      this.save();
      if (key === 'glassAuto') delete this.d.windowPlan;
      else {
        this.ensureOutline();
        this.d.windowPlan = panes(this.d).filter((v, i) =>
          key === 'unpane' ? i !== selected : v.level !== this.level,
        );
      }
      this.from = undefined;
      this.mode = 'window';
    } else if (key.startsWith('width') || key.startsWith('slide')) {
      const slide = key.startsWith('slide') ? Number(key.slice(5)) : 0;
      if (!slide && selected < 0) this.width = Number(key.slice(5));
      if (selected >= 0) {
        const windowPlan = panes(this.d).slice();
        const pane = windowPlan[selected];
        windowPlan[selected] = slide
          ? { ...pane, at: pane.at + slide }
          : { ...pane, width: Number(key.slice(5)) };
        const warning = openingIssue({ ...this.d, outline: this.d.outline ?? this.vertices(), windowPlan });
        if (warning) this.warning = warning;
        else {
          this.save();
          this.ensureOutline();
          this.d.windowPlan = windowPlan;
          this.width = windowPlan[selected].width;
        }
      }
    } else if (key.startsWith('side')) {
      this.side = Number(key.slice(4)) as typeof this.side;
    } else if (key === 'close') {
      if (this.vertices().length < 3) return;
      this.save();
      this.mode = 'adjust';
    } else if (key === 'draw') {
      this.save();
      delete this.d.windowPlan;
      if (!this.level) {
        delete this.d.entryX;
        delete this.d.entryWall;
        delete this.d.exits;
      }
      this.d = { ...this.d, roof: 'flat', dividers: this.d.dividers?.filter((w) => w.level !== this.level) };
      if (this.level) {
        const d = independent(this.d);
        d.upperOutline = d.upperOutline!.slice(0, 2);
        this.d = d;
      } else this.d.outline = entryEdge(this.d);
      this.mode = 'draw';
      this.from = undefined;
    } else if (key === 'twin') {
      this.save();
      this.d = twinPlan(this.d);
      this.side = 3;
      this.level = 1;
      this.mode = 'adjust';
      this.from = undefined;
      this.auto = true;
    } else if (key === 'terrace' || key === 'balcony' || key === 'sky' || key === 'atrium') {
      this.save();
      this.side = 0;
      this.d = roofGarden(this.d, key);
      this.auto = true;
      this.level = 1;
      this.mode = 'adjust';
      this.from = undefined;
    } else if (
      key === 'linked' ||
      key === 'separate' ||
      key === 'setback' ||
      key.startsWith('fill') ||
      key === 'minus' ||
      key === 'plus' ||
      key.startsWith('extend')
    ) {
      this.save();
      const d: StudioDesign = independent(this.d);
      if (key === 'linked') {
        delete d.upperOutline;
        delete d.atrium;
        delete d.balcony;
        delete d.sideDecks;
        delete d.extraVoids;
        delete d.windowPlan;
      } else if (key === 'setback') {
        const before = d.upperOutline![0].z;
        const after = d.depth / 2 - (before === d.depth / 2 ? 1.25 : 0);
        d.upperOutline = d.upperOutline!.map((p) => (p.z === before ? { ...p, z: after } : p));
      } else if (key.startsWith('fill')) {
        const list = atriums(d);
        list.splice(key === 'fill' ? -1 : Number(key.slice(4)), 1);
        d.atrium = list.shift();
        d.extraVoids = list.length ? list : undefined;
      } else if (key.startsWith('extend') || key === 'minus' || key === 'plus') {
        const old = d.sideDecks?.find((v) => v.side === this.side);
        const depth = key.startsWith('extend') ? Number(key.slice(6)) : old?.depth;
        if (!this.side) d.balcony = depth || undefined;
        else {
          const offset = (old?.offset ?? 0) + (key === 'minus' ? -0.25 : key === 'plus' ? 0.25 : 0);
          d.sideDecks = d.sideDecks?.filter((v) => v.side !== this.side);
          if (depth) (d.sideDecks ??= []).push({ side: this.side, offset, depth });
          if (!d.sideDecks?.length) delete d.sideDecks;
        }
      }
      this.d =
        key.startsWith('extend') && !this.guest ? (fitPlanStairs({ ...d, roomStyles: undefined }) ?? d) : d;
      this.mode = 'adjust';
      this.from = undefined;
    } else if (key === 'duplex' || key === 'refit') {
      const current = { ...this.d };
      delete current.roomStyles;
      const next = key === 'duplex' ? duplexPlan(current) : fitPlanStairs(current);
      if (next) {
        this.save();
        this.d = next;
        this.from = undefined;
        this.mode = 'adjust';
        if (key === 'duplex') {
          this.level = 0;
          this.auto = true;
        }
      } else this.warning = '未找到安全梯位，请调整外墙或隔断';
    } else if (key === 'plain' || key === 'bay' || key === 'suite') {
      this.save();
      this.d = samplePlan(this.d, key);
      if (this.d.floors === 2) {
        delete this.d.roomStyles;
        this.d = fitPlanStairs(this.d) ?? this.d;
      }
      this.auto = key !== 'plain';
      this.mode = 'adjust';
      this.from = undefined;
    } else if (key === 'level') {
      this.from = undefined;
      this.level = 1 - this.level;
      if (this.mode === 'void' || this.mode === 'addExit') this.mode = 'adjust';
    } else if (key === 'clear') {
      this.save();
      this.d.dividers = this.d.dividers?.filter((w) => w.level !== this.level);
      this.from = undefined;
    } else if (key === 'auto') {
      this.save();
      this.auto = !this.auto;
    } else if (Object.hasOwn(tools, key)) {
      this.from = undefined;
      if (key === 'moveDoor') this.gate = 0;
      this.mode = key as Mode;
    }
    this.paint();
  }
  private cursor(e: PointerEvent) {
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(this.svg.getScreenCTM()!.inverse());
    const clamp = (v: number, size: number) => Math.max(-size / 2, Math.min(size / 2, Math.round(v * 4) / 4));
    return { x: clamp(p.x, this.d.width), z: clamp(p.y, this.d.depth) };
  }
  private vertices() {
    if (this.level && this.d.upperOutline) return this.d.upperOutline;
    return this.d.outline ?? [...entryEdge(this.d), ...rectangle(this.d).slice(1), rectangle(this.d)[0]];
  }
  private adjust(nodes: Point[]) {
    if (this.level) {
      this.d = independent(this.d);
      this.d.upperOutline = nodes.map((p) => ({ ...p }));
    } else {
      this.d.outline = nodes;
      this.d.roof = 'flat';
    }
    return this.vertices();
  }
  private ensureOutline() {
    if (!this.d.outline) this.d.outline = this.vertices();
  }
  private editWindow(p: Point) {
    const list = panes(this.d).slice();
    const hit = list.findIndex(
      (v) => v.level === this.level && lineBox(...paneEnds(this.d, v), p.x, p.z, 0.14, 0.14),
    );
    if (this.selected < 0 && hit >= 0) {
      this.selected = hit;
      this.width = list[hit].width;
      return;
    }
    if (this.selected === hit && hit >= 0) {
      this.selected = -1;
      return;
    }
    const pane = paneAt(this.d, this.level, p, this.width);
    if (!pane) {
      this.warning = '请点选足够长的外墙，或减小窗宽';
      return;
    }
    if (this.selected >= 0) list[this.selected] = pane;
    else list.push(pane);
    this.warning = openingIssue({ ...this.d, outline: this.d.outline ?? this.vertices(), windowPlan: list });
    if (this.warning) return;
    this.save();
    this.ensureOutline();
    this.d.windowPlan = list;
    this.selected = -1;
  }
  private pick(e: PointerEvent) {
    const p = this.cursor(e),
      nodes = this.vertices();
    const hit = nodes.findIndex((v) => v.x === p.x && v.z === p.z);
    this.warning = '';
    if (this.mode === 'window') {
      this.editWindow(p);
    } else if (!this.level && (this.mode === 'addExit' || (this.mode === 'moveDoor' && this.gate))) {
      const index = this.mode === 'addExit' ? (this.d.exits?.length ?? 0) : this.gate - 1;
      const next = setExit(this.d, p, index);
      if (!next) this.warning = '请点选外墙，每栋最多增设三扇副门';
      else {
        this.save();
        this.d = next;
        this.ensureOutline();
        this.gate = index + 1;
        this.mode = 'moveDoor';
      }
    } else if (this.mode === 'moveDoor') {
      const next = moveDoor(this.d, this.level, p);
      if (!next) this.warning = '请点选可调整的门所在的墙面';
      else {
        this.save();
        this.d = next;
        if (this.d.entryX !== undefined || this.d.entryWall) this.ensureOutline();
      }
    } else if (this.mode === 'draw') {
      if (hit === 0) return this.act('close');
      if (hit >= 0 || nodes.length >= 32) this.warning = '请选择新的顶点，最多 32 个';
      else {
        this.save();
        nodes.push(p);
      }
    } else if (this.mode === 'adjust') {
      const edge = nodes.findIndex(
        (v, i) => i > 0 && lineBox(v, nodes[(i + 1) % nodes.length], p.x, p.z, 0.13, 0.13),
      );
      if (hit >= 2 || (hit < 0 && edge >= 0 && nodes.length < 32)) {
        this.save();
        const active = this.adjust(nodes);
        if (hit < 0) active.splice(edge + 1, 0, p);
        this.drag = hit >= 2 ? hit : edge + 1;
        this.svg.setPointerCapture(e.pointerId);
      }
    } else if (this.mode === 'erase') {
      const idx =
        this.d.dividers?.findIndex((w) => w.level === this.level && lineBox(w.a, w.b, p.x, p.z, 0.2, 0.2)) ??
        -1;
      if (idx >= 0) {
        this.save();
        this.d.dividers!.splice(idx, 1);
      } else if (this.editable && hit >= 2 && nodes.length > 3) {
        this.save();
        this.adjust(nodes).splice(hit, 1);
      }
    } else if (!this.from) this.from = p;
    else if (this.mode === 'void') {
      const a = this.from;
      this.from = undefined;
      const w = Math.abs(a.x - p.x),
        depth = Math.abs(a.z - p.z);
      if (w < 1 || depth < 1) this.warning = '挑空宽深至少 1 米';
      else {
        this.save();
        this.d = independent(this.d);
        const v = { x: (a.x + p.x) / 2, z: (a.z + p.z) / 2, w, d: depth };
        if (this.d.atrium) (this.d.extraVoids ??= []).push(v);
        else this.d.atrium = v;
        this.mode = 'adjust';
      }
    } else {
      if (this.from.x !== p.x || this.from.z !== p.z) {
        if ((this.d.dividers?.length ?? 0) >= 16) this.warning = '已达 16 段隔断上限';
        else {
          this.save();
          (this.d.dividers ??= []).push({
            a: this.from,
            b: p,
            door: this.mode === 'door',
            level: this.level,
          });
        }
      }
      this.from = undefined;
    }
    this.paint();
  }
  private hover(e: PointerEvent) {
    const p = this.cursor(e);
    if (this.drag !== undefined && this.d.outline) {
      const last = this.vertices()[this.drag];
      if (last.x !== p.x || last.z !== p.z) {
        this.vertices()[this.drag] = p;
        this.paint();
      }
    }
    const preview = this.mode === 'window' ? paneAt(this.d, this.level, p, this.width) : undefined;
    const from = this.from ?? (this.mode === 'draw' ? this.vertices().at(-1) : undefined);
    this.svg.querySelector('.fp-hover')!.innerHTML =
      (preview
        ? line(...paneEnds(this.d, preview), 'stroke="#f46b36" stroke-width=".10"')
        : from && this.mode === 'void'
          ? marker(
              {
                x: (p.x + from.x) / 2,
                z: (p.z + from.z) / 2,
                w: Math.abs(from.x - p.x),
                d: Math.abs(from.z - p.z),
              },
              '',
              '#cb6b42',
            )
          : from
            ? line(from, p, 'stroke="#087664" stroke-width=".04" stroke-dasharray=".1 .06"')
            : '') + circle(p, 0.075, 'fill="#e06d34"');
    this.host.querySelector('output')!.textContent =
      `${p.x.toFixed(2)} / ${p.z.toFixed(2)} m` +
      (from ? `　${Math.hypot(p.x - from.x, p.z - from.z).toFixed(2)} m` : '');
  }
  private paint() {
    if (this.gate > (this.d.exits?.length ?? 0)) this.gate = 0;
    const d = this.d,
      a = d.width / 2,
      b = d.depth / 2;
    const drawing = this.mode === 'draw',
      poly = this.vertices();
    const fit = drawing ? { items: [], error: '请先闭合外墙', removed: 0 } : this.fitted();
    const issue =
      this.warning || (this.from ? (this.mode === 'void' ? '请选择挑空对角' : '请选择隔断终点') : fit.error);
    this.host.querySelector('.fp-title small')!.textContent =
      `${this.level + 1}F　/　${drawing ? poly.length + ' 个顶点' : outlineArea(poly).toFixed(1) + ' m²'}　/　25 cm 吸附`;
    (this.host.querySelector('[data-fp=undo]') as HTMLButtonElement).disabled =
      !this.from && !this.history.length;
    const [front, right, rear, left] = this.level ? extensions(d) : [0, 0, 0, 0];
    const gates = entrances(d).map(entryFrame);
    const symbols = gates
      .map((gate, i) => {
        const p = gate.point(0, 0.32);
        const label = gate.point(0, -0.31);
        const color = this.gate === i ? '#df6b20' : i ? '#028676' : '#e9aa36';
        return (
          line(gate.point(-0.75, 0), gate.point(0.75, 0), 'stroke="' + color + '" stroke-width=".18"') +
          `<g transform="translate(${p.x} ${p.z})"><path transform="rotate(${(-gate.yaw * 180) / Math.PI})" d="M-.13 .09L0 -.16L.13 .09Z" fill="${color}"/></g><text x="${label.x}" y="${label.z + 0.07}">${i ? '副' + i : '主'}</text>`
        );
      })
      .join('');
    const wing = d.sideDecks?.find((v) => v.side === this.side);
    const glass = drawing ? [] : panes(d);
    const holes = atriums(d);
    this.svg.setAttribute(
      'viewBox',
      [-a - 0.65 - left, -b - 0.65 - rear, d.width + 1.3 + left + right, d.depth + 1.3 + front + rear].join(
        ' ',
      ),
    );

    const glyphs = fit.items
      .filter((f) => f.level === this.level)
      .map((f) => {
        const size = furniture[f.kind];
        return `<rect transform="rotate(${-furnitureDegrees(f)} ${f.x} ${f.z})" x="${f.x - size.w / 2}" y="${f.z - size.d / 2}" width="${size.w}" height="${size.d}" rx=".07" class="fp-prop ${f.kind === 'rug' ? 'mat' : ''}"/>`;
      })
      .join('');
    this.svg.innerHTML = `<defs>
    <pattern id="fp-grid" width=".25" height=".25" patternUnits="userSpaceOnUse"><path d="M0 .25V0H.25" fill="none" stroke="#47676d" stroke-width=".012" opacity=".44"/></pattern>
    <pattern id="fp-meter" width="1" height="1" patternUnits="userSpaceOnUse"><path d="M0 1V0H1" fill="none" stroke="#2c5960" stroke-width=".018" opacity=".46"/></pattern></defs>
    <rect x="${-a}" y="${-b}" width="${d.width}" height="${d.depth}" fill="#dae4dc"/>
    <${drawing ? 'polyline' : 'polygon'} points="${pairs(poly)}" fill="${drawing ? 'none' : '#fffbeb'}" stroke="#21464b" stroke-width=".12" stroke-linejoin="round"/>
    ${['grid', 'meter'].map((p) => `<rect x="${-a}" y="${-b}" width="${d.width}" height="${d.depth}" fill="url(#fp-${p})"/>`).join('')}
    <text x="${-a * 0.65}" y="${-b - 0.24}">${d.width} m</text><text transform="translate(${-a - 0.23} ${-b * 0.65}) rotate(-90)">${d.depth} m</text>
    ${this.level && d.upperOutline ? '<polygon points="' + pairs(d.outline!) + '" fill="none" stroke="#418986" stroke-dasharray=".14 .08" stroke-width=".035"/>' : ''}
    ${holes.map((v, i) => marker(v, (this.level ? '挑空 ' : '上方 ') + (i + 1), '#cc703c')).join('')}
    ${
      this.level && !drawing
        ? deckDoors(d)
            .map(({ center: c, box, side, projection }) => {
              const dx = side % 2 ? 0 : 0.75,
                dz = side % 2 ? 0.75 : 0;
              const label = projection ? ['前', '右', '后', '左'][side] + '挑' : '露台';
              return (
                marker(box, label, side === this.side ? '#0c846b' : '#2b9b9a') +
                line(
                  { x: c.x - dx, z: c.z - dz },
                  { x: c.x + dx, z: c.z + dz },
                  'stroke="#e9aa36" stroke-width=".16"',
                )
              );
            })
            .join('')
        : ''
    }
    ${glass.map((v, i) => (v.level === this.level ? line(...paneEnds(d, v), i === this.selected ? 'stroke="#f66826" stroke-width=".21"' : 'stroke="#36b4e3" stroke-width=".11"') : '')).join('')}
    ${glyphs}
    ${hasStairs(d) ? `<polyline points="${pairs(stairPath(d))}" fill="none" stroke="#658b8b" stroke-linejoin="round" stroke-width="1" opacity=".43"/><polyline points="${pairs(stairPath(d))}" fill="none" stroke="#284e51" stroke-width=".8" stroke-dasharray=".028 .16"/>` : ''}
    ${(d.dividers ?? [])
      .filter((v) => v.level === this.level)
      .map(
        (v) =>
          (v.door ? line(v.a, v.b, 'stroke="#d08a2d" stroke-dasharray=".08 .06" stroke-width=".05"') : '') +
          wallParts(v)
            .map(([a, b]) => line(a, b, 'stroke="#08786d" stroke-width=".12"'))
            .join('') +
          circle(v.a, 0.085) +
          circle(v.b, 0.085),
      )
      .join('')}
    ${this.level || drawing ? '' : symbols}
    ${this.editable && ['adjust', 'draw', 'erase'].includes(this.mode) ? poly.map((v, i) => circle(v, i < 2 ? 0.105 : 0.08, `stroke="#1c4848" stroke-width=".035" fill="${i < 2 ? '#ffcb52' : 'white'}"`)).join('') : ''}
    ${this.from ? circle(this.from, 0.1, 'fill="#e06d34"') : ''}
    ${this.guest?.level === this.level ? circle(this.guest, 0.19, 'fill="#2369b3" stroke="#fff" stroke-width=".04"') : ''}<g class="fp-hover"/>`;
    const rail = this.host.querySelector('.st-scroll')!,
      scroll = rail.scrollTop;
    rail.innerHTML = `<div class="st-section"><div class="st-row"><h3>${this.level ? '二' : '一'}层平面</h3>${d.floors === 2 ? button('level', this.level ? '切到一层' : '切到二层', false, drawing) : ''}</div>
    ${
      this.editable
        ? `<div class="st-row">${button('plain', '矩形')}${button('bay', '切角')}${d.floors === 1 ? button('suite', d.width >= 6 && d.depth >= 5 ? '折角三室' : '折角两室') : ''}${button('duplex', '凹廊复式')}</div>
    <div class="st-row">${button('balcony', '悬挑阳台', false, drawing)}${button('terrace', '露台', false, drawing)}${button('atrium', '挑空客厅', false, drawing)}${button('sky', '空中花园', false, drawing)}${button('twin', '双庭复式', false, drawing)}</div>
    <small>样板会重建两层，可撤销。双庭复式为 10 × 8 m。</small>
    ${
      this.level
        ? `<div class="st-row">${button('linked', '随一层', !d.upperOutline, drawing)}${button('separate', '独立轮廓', !!d.upperOutline, drawing)}${button('setback', '退台 1.25 m', !!d.upperOutline && poly[0].z < b, drawing)}</div>
    <div class="st-row"><b>阳台</b>${['前', '右', '后', '左'].map((s, i) => button('side' + i, s + (extensions(d)[i] ? ' ●' : ''), this.side === i, drawing)).join('')}</div>
    <div class="st-row"><b>外挑</b>${[0, 1.25, 1.5, 2].map((v) => button('extend' + v, v ? v + ' m' : '无', extensions(d)[this.side] === v, drawing)).join('')}</div>
    ${wing ? `<div class="st-row"><b>偏移 ${wing.offset.toFixed(2)} m</b>${button('minus', '−25 cm', false, drawing)}${button('plus', '+25 cm', false, drawing)}</div>` : ''}
    <div class="st-row">${button('void', '画挑空 ' + holes.length + '/4', this.mode === 'void', drawing || holes.length >= 4)}${holes.map((_, i) => button(i === holes.length - 1 ? 'fill' : 'fill' + i, '填 ' + (i + 1), false, drawing)).join('')}</div>`
        : ''
    }
    <div class="st-row">${button('adjust', tools.adjust, this.mode === 'adjust', drawing)}${button('draw', tools.draw, drawing)}${drawing ? button('close', '闭合', false, poly.length < 3) : ''}</div><small>${d.floors === 2 ? '二层改墙会自动独立。虚线为一层外框，橙色为挑空。' : '自由轮廓采用平顶。复式需解锁二层结构后建造。'}</small>${d.floors === 2 ? '<div class="st-row">' + button('refit', '自动寻找安全梯位', false, drawing) + '</div>' : ''}`
        : '<small>保留屋顶、外墙轮廓和楼梯。门窗改造不耗材料，应用后可撤销。</small>'
    }
    </div><div class="st-section">
    <div class="st-row"><b>门窗</b>${button('moveDoor', tools.moveDoor, this.mode === 'moveDoor', drawing)}${button('window', tools.window, this.mode === 'window', drawing)}</div>
    ${this.level || drawing ? '' : `<div class="st-row">${button('addExit', '＋ 副门', this.mode === 'addExit', gates.length >= 4)}${gates.map((_, i) => button('gate' + i, i ? '副' + i : '主门', this.mode === 'moveDoor' && this.gate === i)).join('')}${this.gate ? button('dropExit', '拆副' + this.gate) : ''}</div>`}

    ${
      this.mode === 'window'
        ? `<div class="st-row"><b>窗宽</b>${[0.75, 1.25, 1.75].map((w) => button('width' + w, w + ' m', this.width === w)).join('')}</div>
    ${this.selected < 0 ? '' : '<div class="st-row"><b>沿墙</b>' + button('slide-0.25', '−25 cm') + button('slide0.25', '+25 cm') + '</div>'}
    <div class="st-row">${button('unpane', '删选中', false, this.selected < 0)}${button('noPanes', '清本层')}${button('glassAuto', '全屋自动', d.windowPlan === undefined)}</div>
    <small>${this.selected < 0 ? '本层 ' + glass.filter((v) => v.level === this.level).length + ' 扇' : '已选中 · ' + this.width.toFixed(2) + ' m'}　门框与窗户需错开。</small>`
        : ''
    }
    <div class="st-row"><b>室内分区</b><small>${d.dividers?.length ?? 0} / 16 段</small></div>
    <div class="st-row">${(['wall', 'door', 'erase'] as Mode[]).map((k) => button(k, tools[k], k === this.mode, drawing)).join('')}</div>
    <p>${this.level && this.mode === 'moveDoor' ? '二层可移动内门。入户门请切至一层调整。' : hints[this.mode]}</p>
    <div class="st-row">${button('clear', '清空本层隔断', false, drawing)}${button('auto', this.auto ? '自动布置中' : '自动布置', this.auto, drawing)}</div>
    <small>${this.auto ? '将按新户型重新布置各层' : fit.removed ? '将收纳 ' + fit.removed + ' 件冲突物品，应用后可撤销' : '保留原有家具，灰色轮廓表示家具占地'}</small></div>`;
    rail.scrollTop = scroll;
    this.host.querySelector('.st-bottom')!.innerHTML =
      `<small class="${issue ? 'fp-invalid' : ''}">${issue || (fit.removed ? '应用后收纳 ' + fit.removed + ' 件冲突物品，可撤销' : '✓ 出入口与各房间可通行')}</small><div class="st-row">${button('cancel', '取消')}${button('apply', this.editable ? '应用并预览' : '应用改造', true, !!issue)}</div>`;
  }
}
