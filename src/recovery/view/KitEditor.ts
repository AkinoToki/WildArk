import { Vector3, type Raycaster } from 'three';
import {
  atTile,
  builtTiles,
  components,
  editKit,
  edgeFor,
  fittings,
  isSide,
  kitError,
  neighbor,
  parts,
  tileLimit,
  type KitAction,
  type Level,
  type Part,
  type Tile,
} from '../sim/architecture';
import { stairRise } from '../sim/stairLayout';
import { describe, flat, reach, shortages, type HomesteadState, type Location } from '../sim/homestead';
import type { HomesteadScene } from '../world/HomesteadScene';
import './kitEditor.css';

const icons: Record<Part, string> = {
  base: 'M2 14l14-7 14 7-14 7zM2 14v5l14 7 14-7v-5M16 21v5M9 11l14 7M9 23v-5l14-7',
  wall: 'M5 10l22-7v19L5 29zM5 15l22-7M5 20l22-7M5 25l22-7M9 9v18M23 4v18',
  door: 'M5 10l22-7v19l-5 2V12l-12 4v11l-5 2zM5 14l22-7M5 24l5-2M22 19l5-2',
  window: 'M5 10l22-7v19L5 29zM9 12l14-4v10l-14 4zM16 10v10M9 17l14-4',
  roof: 'M2 19l8-11 14-5 6 10-14 6-6-11M2 19l14 4v-4M16 23l14-6v-4M9 14v2M15 7l5 10M20 5l5 10',
  terrace: 'M2 12l14-7 14 7-14 7zM2 12v4l14 7 14-7v-4M16 19v4M6 19v5M26 19v5M16 23v5',
  stairs: 'M3 22h6v-5h6v-5h6V7h8v5L9 27H3zM4 18v-6L22 2h6M22 2v5M13 7v6',
};
const directions = ['南', '东', '北', '西'];
const levels = ['一层', '二层'];
const facing = [0, 2, 1, 3];
export const kitPalette = `<div><strong>构件库</strong><span data-cap></span></div>
  <div class="kit-levels" role="group" aria-label="施工楼层">
    ${levels
      .map(
        (label, i) => `<button data-level="${i}" title="切换至${label}施工（B）">
      <svg viewBox="0 0 22 22" aria-hidden="true">
        <path d="M3 7l8-5 8 5v13H3zM3 12h16"/><path fill="currentColor" stroke="none" d="${i ? 'M5 8l6-3.7L17 8v2H5Z' : 'M5 14h12v4H5Z'}"/>
      </svg>${label}
    </button>`,
      )
      .join('')}
    <span>切层 <kbd>B</kbd></span>
  </div>
  <div class="kit-route"></div>
  ${parts
    .map(
      (
        k,
        i,
      ) => `<button data-part="${k}" title="${fittings[k].hint}"><svg viewBox="0 0 32 32" aria-hidden="true"><path d="${icons[k]}"/></svg>
  <span><b>${fittings[k].name}</b><small>${describe(fittings[k].cost)}</small></span><kbd>${i + 1}</kbd></button>`,
    )
    .join('')}
  <button data-do="pack">拆除退料 <kbd>X</kbd></button>`;

export class KitEditor {
  private selected: Part = 'base';
  private level: Level = 0;
  private turn = 0;
  private removing = false;
  private target?: KitAction;
  // Undefined uses the keyboard default. A missed click must not remove a different part.
  private hovering?: KitAction | null;
  private floorY?: number;
  private last?: Location;
  private oriented?: Tile;
  get layingBase() {
    return !this.removing && this.selected === 'base';
  }
  /** Height of the picking plane relative to the builder, even when standing upstairs. */
  get aimHeight() {
    if (this.layingBase) return 0;
    return (this.floorY ?? this.feet.y) + this.level * stairRise - this.feet.y;
  }
  private error = '';
  constructor(
    private panel: HTMLElement,
    private scene: HomesteadScene,
    private feet: Vector3,
    private cursor: Vector3,
    private data: () => HomesteadState,
    private change: (msg: string) => void,
    private notify: (msg: string) => void,
  ) {}
  private get h() {
    return this.data();
  }
  private el(s: string) {
    return this.panel.querySelector<HTMLElement>(s)!;
  }
  private get button() {
    return this.el('[data-do="place"]') as HTMLButtonElement;
  }
  begin() {
    this.level = 0;
    this.target = undefined;
    this.floorY = undefined;
    this.removing = false;
    this.hovering = undefined;
    this.last = undefined;
    this.oriented = undefined;
    this.selected = 'base';
    this.turn = 0;
    this.suggest();
  }
  private suggest() {
    const ft = this.feet,
      h = this.h;
    const room = builtTiles(h).find((t) => t.at.x === this.last?.x && t.at.z === this.last?.z);
    if (room) {
      for (let i = 0; i < 4; i++) {
        const pos = neighbor(room, i);
        if (!this.scene.probe(h, ft, 'base', pos.x, pos.z, 0).reason) {
          this.cursor.copy(pos);
          return;
        }
      }
    }
    for (let r = 4; r <= reach(h); r++)
      for (let j = 0; j < 16; j++) {
        const pos = this.scene.probe(
          h,
          ft,
          'base',
          ft.x + r * Math.sin((j * Math.PI) / 8),
          ft.z - r * Math.cos((j * Math.PI) / 8),
          0,
        );
        if (!pos.reason) {
          this.cursor.copy(pos.at);
          return;
        }
      }
    this.cursor.copy(ft);
    this.cursor.z -= 4;
  }
  private focusTile() {
    const tiles = builtTiles(this.h)
      .filter((t) => flat(t.at, this.feet) <= reach(this.h))
      .sort((a, b) => flat(a.at, this.feet) - flat(b.at, this.feet));
    return (
      atTile(this.h, this.cursor.x, this.cursor.z) ??
      tiles.find((t) => t.at.x === this.last?.x && t.at.z === this.last?.z) ??
      (this.level ? tiles.find((t) => t.roof === 'terrace') : undefined) ??
      tiles[0]
    );
  }
  toggleLevel() {
    this.setLevel(this.level === 0 ? 1 : 0);
  }
  setLevel(level: Level) {
    if (this.level === level) return;
    this.level = level;
    const tile = this.focusTile();
    if (this.removing) {
      if (tile) this.cursor.copy(tile.at);
      this.hovering = undefined;
      this.oriented = undefined;
      if (level && (this.selected === 'base' || this.selected === 'stairs')) this.selected = 'door';
      this.paint();
      return;
    }
    if (!tile && !level) return this.choose('base');
    const room = level ? tile?.upper : tile;
    if (!room?.sides.includes('door')) this.choose('door');
    else if (!room.roof && room.sides.filter(Boolean).length >= 2) this.choose('roof');
    else if (!level && tile?.roof === 'terrace' && tile.stairs == null) this.choose('stairs');
    else this.choose('wall');
  }
  private check(op: KitAction) {
    return kitError(this.h, op, this.feet) || this.scene.kitObstruction(this.h, op, this.feet);
  }
  private suggestTurn(tile: Tile, kind: Part) {
    const sides = (this.level ? tile.upper : tile)?.sides;
    let order = facing;
    if (kind === 'stairs') {
      // Prefer a solid backing over an open edge. Keep the ground-floor doorway clear.
      const rank = (turn: number) => (sides?.[turn] === 'door' ? 2 : sides?.[turn] ? 0 : 1);
      order = [...facing].sort((a, b) => rank(a) - rank(b));
    } else if (this.level && kind === 'door' && tile.stairs != null) {
      order = [tile.stairs, ...facing.filter((turn) => turn !== tile.stairs)];
    }
    return (
      order.find((turn) => !this.check({ kind, level: this.level, at: { ...tile.at, turn } })) ??
      (kind === 'stairs' ? order[0] : (order.find((turn) => !sides?.[turn]) ?? 0))
    );
  }
  choose(kind: Part) {
    if (kind === 'base' || kind === 'stairs') this.level = 0;
    this.selected = kind;
    this.oriented = undefined;
    this.removing = false;
    this.hovering = undefined;
    if (kind === 'base') this.suggest();
    else {
      const tile = this.focusTile();
      if (tile) {
        this.cursor.copy(tile.at);
        if (isSide(kind) || kind === 'stairs') this.turn = this.suggestTurn(tile, kind);
      }
    }
    this.paint();
  }
  number(i: number) {
    if (parts[i]) this.choose(parts[i]);
  }
  rotate() {
    const tile = atTile(this.h, this.cursor.x, this.cursor.z);
    if (this.removing) {
      if (tile) this.hovering = this.removal(tile, this.target);
      this.refresh();
      return;
    }
    // Preserve an explicit side selection across the click that confirms it.
    this.oriented = tile;
    this.turn = (this.turn + 1) % 4;
    this.hovering = undefined;
    this.refresh();
  }
  toggle() {
    this.removing = !this.removing;
    this.hovering = undefined;
    this.paint();
  }
  point(ray: Raycaster, remove = false) {
    if (remove) this.removing = true;
    this.hovering = undefined;
    if (this.removing || this.selected !== 'base') {
      // On a roof use the actual hit, not its projection several metres below.
      const hit = this.scene.pickKit(ray, this.level, this.cursor);
      const tile = hit ? atTile(this.h, hit.at.x, hit.at.z) : atTile(this.h, this.cursor.x, this.cursor.z);
      if (this.removing) this.hovering = hit ?? null;
      if (tile) {
        if (!this.removing && (isSide(this.selected) || this.selected === 'stairs') && this.oriented !== tile) {
          this.oriented = undefined;
          if (hit && (isSide(hit.kind) || hit.kind === 'stairs')) this.turn = hit.at.turn;
          else if (flat(tile.at, this.cursor) > 0.6) this.turn = edgeFor(tile, this.cursor.x, this.cursor.z);
        }
        this.cursor.copy(tile.at);
      } else this.oriented = undefined;
    }
    if (remove) this.paint();
    else this.refresh();
  }
  private removal(tile: Tile, current?: KitAction): KitAction | undefined {
    const parts = components(tile).filter((part) => part.level === this.level);
    const index = current ? parts.findIndex((p) => p.kind === current.kind && p.turn === current.at.turn) : 0;
    const v = parts.at(index > 0 ? index - 1 : -1);
    if (v) return { kind: v.kind, level: v.level, remove: true, at: { ...tile.at, turn: v.turn } };
  }
  paint() {
    this.el('[data-cap]').textContent = builtTiles(this.h).length + ' / ' + tileLimit;
    this.el('.kit-route').textContent = this.level ? '梯口留空或装门框，楼上可封顶' : '搭二层　6 露台 → 7 外梯';
    this.panel.querySelectorAll<HTMLElement>('[data-level]').forEach((b) => {
      b.setAttribute('aria-pressed', String(this.level === Number(b.dataset.level)));
    });
    this.panel.querySelectorAll<HTMLElement>('[data-part]').forEach((b) => {
      const k = b.dataset.part as Part;
      const groundOnly = this.level && (k === 'stairs' || k === 'base');
      b.classList.toggle('kit-return', !!groundOnly);
      b.title = (groundOnly ? '回到一层。' : '') + fittings[k].hint;
      b.classList.toggle('short', !!shortages(this.h.cargo, fittings[k].cost));
      b.setAttribute('aria-pressed', String(!this.removing && this.selected === k));
    });
    this.el('[data-palette="house"] [data-do="pack"]').setAttribute('aria-pressed', String(this.removing));
    this.refresh();
  }
  refresh(moved = false) {
    if (moved) this.hovering = undefined;
    const { x, z } = this.cursor,
      h = this.h,
      k = this.selected;
    const tile = atTile(h, x, z);
    if (tile) this.floorY = tile.at.y;
    let target: KitAction | undefined,
      issue = '';
    if (this.removing) {
      const fallback = tile ? this.removal(tile) : undefined;
      target = this.hovering === null ? undefined : (this.hovering ?? fallback);
      if (!target) issue = tile && !fallback ? '本层没有构件可拆' : '指向要拆下的构件';
    } else if (k === 'base') {
      const res = this.scene.probe(h, this.feet, 'base', x, z, this.turn);
      target = { kind: k, level: 0, at: res.at };
      issue = res.reason;
    } else if (tile) target = { kind: k, level: this.level, at: { ...tile.at, turn: this.turn } };
    else issue = '请指向地基，或按 1 铺设地基';
    if (target && !issue) issue = this.check(target);
    this.error = issue;
    this.target = target;
    this.button.disabled = !!issue;
    this.button.textContent = this.removing ? '确认拆除' : '安装构件';
    this.button.title = '按空格确认当前预览';
    if (target) this.scene.previewKit(target, !!issue);
    else this.scene.clearPreview();
    const kind = target?.kind ?? k,
      part = fittings[kind];
    const side =
      target && (isSide(kind) || kind === 'stairs') ? '　/　' + directions[target.at.turn] + '侧' : '';
    const title = (this.removing ? '拆下 ' : '') + part.name + side;
    let hint = part.hint;
    if (this.removing)
      hint = target ? '原料退回　' + describe(part.cost) + '　·　按 R 换件' : '按 B 切层，按 X 退出拆除。';
    else if (this.level) {
      if (tile?.roof === 'roof') hint = '按 B 回到一层，右键拆下双坡顶，改铺 6 露台。';
      else if (!tile || tile.roof !== 'terrace') hint = '按 B 回到一层，先搭 6 露台，再装 7 外梯。';
      else if (issue && tile.stairs == null && !tile.upper) hint = '按 7 安装外梯，或从相邻露台的楼梯接入。';
      else if (isSide(kind)) hint = '梯口只能留空或装门框。按 R 换边，两面墙体即可封顶。';
      else hint = '按 R 旋转屋顶。二层封顶后不能再加层。';
    } else if (kind === 'stairs' && tile?.roof !== 'terrace')
      hint = '按 6 给一层铺露台，再选外梯。门、窗、墙都能承重。';
    else if (kind === 'stairs' && tile?.stairs != null)
      hint = '每格只放一段外梯。改位置前请先保证二层有其他通路。';
    else if (kind === 'stairs') hint = '向外留六米平地，按 R 换边。安装后自动切到二层。';
    this.status(issue || title, hint, !!issue);
  }
  private status(label: string, hint: string, warn: boolean) {
    this.el('.field-prompt b').textContent = levels[this.level] + '　·　' + label;
    this.el('.field-prompt small').textContent = hint;
    this.el('.field-prompt').classList.toggle('warn', warn);
  }
  private nextStep(tile?: Tile) {
    if (!tile) return '按 1 重新选址，靠近其他地基可自动拼接。';
    const room = this.level ? tile.upper : tile;
    if (!room?.sides.some(Boolean)) return '按 3 选门框，空格安装。再按 2 装一面墙板。';
    if (room.sides.filter(Boolean).length < 2) {
      return room.sides.includes('door')
        ? '按 2 装墙板，或按 4 装窗墙。两面墙体就能承重。'
        : '按 3 装门框。门框和窗墙都能承重。';
    }
    if (!room.roof)
      return this.level
        ? '按 5 装双坡屋顶，或按 6 铺露台。二层是最高层。'
        : '想搭二层，按 6 铺露台。只建一层可按 5 装双坡顶。';
    if (this.level) return '二层已封顶。按 B 回到一层，或按 Esc 返回世界。';
    if (tile.roof === 'terrace')
      return tile.stairs == null
        ? '按 7 选外梯，按 R 换边，安装后自动切到二层。'
        : '按 B 切到二层。梯口留空或装门框。';
    return tile.sides.includes('door')
      ? '房屋已接入营地和货运。进屋按 F 查看路网，L 派送货物。'
      : '增设门框，即可接入路网和货运。';
  }
  commit() {
    this.refresh();
    const op = this.target;
    if (!op || this.error) {
      this.notify(this.error);
      return;
    }
    const issue = editKit(this.h, op, this.feet);
    if (issue) {
      this.notify(issue);
      return;
    }
    this.last = op.at;
    this.oriented = undefined;
    this.cursor.copy(op.at);
    const name = fittings[op.kind].name;
    this.removing = false;
    this.hovering = undefined;
    const msg = op.remove ? '已退回 · ' + describe(fittings[op.kind].cost) : '已安装 · ' + name;
    this.change(msg);
    if (!op.remove && op.kind === 'stairs') {
      this.setLevel(1);
      return;
    }
    this.scene.clearPreview();
    this.target = undefined;
    this.button.disabled = true;
    this.status(msg, this.nextStep(atTile(this.h, op.at.x, op.at.z)), false);
  }
}
