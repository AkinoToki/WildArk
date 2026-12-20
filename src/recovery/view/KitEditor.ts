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
  type Part,
  type Tile,
} from '../sim/architecture';
import { describe, flat, reach, shortages, type HomesteadState, type Location } from '../sim/homestead';
import type { HomesteadScene } from '../world/HomesteadScene';

const icons: Record<Part, string> = {
  base: 'M2 14l14-7 14 7-14 7zM2 14v5l14 7 14-7v-5M16 21v5M9 11l14 7M9 23v-5l14-7',
  wall: 'M5 10l22-7v19L5 29zM5 15l22-7M5 20l22-7M5 25l22-7M9 9v18M23 4v18',
  door: 'M5 10l22-7v19l-5 2V12l-12 4v11l-5 2zM5 14l22-7M5 24l5-2M22 19l5-2',
  window: 'M5 10l22-7v19L5 29zM9 12l14-4v10l-14 4zM16 10v10M9 17l14-4',
  roof: 'M2 19l8-11 14-5 6 10-14 6-6-11M2 19l14 4v-4M16 23l14-6v-4M9 14v2M15 7l5 10M20 5l5 10',
  terrace: 'M2 12l14-7 14 7-14 7zM2 12v4l14 7 14-7v-4M16 19v4M6 19v5M26 19v5M16 23v5',
};
const directions = ['南', '东', '北', '西'];
export const kitPalette = `<div><strong>构件库</strong><span data-cap></span></div>
  ${parts
    .map(
      (
        k,
        i,
      ) => `<button data-part="${k}"><svg viewBox="0 0 32 32" aria-hidden="true"><path d="${icons[k]}"/></svg>
  <span><b>${fittings[k].name}</b><small>${describe(fittings[k].cost)}</small></span><kbd>${i + 1}</kbd></button>`,
    )
    .join('')}
  <button data-do="pack">拆除退料 <kbd>X</kbd></button>`;

export class KitEditor {
  private selected: Part = 'base';
  private turn = 0;
  private removing = false;
  private target?: KitAction;
  private hovering?: KitAction;
  private last?: Location;
  private oriented?: Tile;
  get layingBase() {
    return !this.removing && this.selected === 'base';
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
  choose(kind: Part) {
    this.selected = kind;
    this.oriented = undefined;
    this.removing = false;
    this.hovering = undefined;
    if (kind === 'base') this.suggest();
    else {
      const tiles = builtTiles(this.h)
        .filter((t) => flat(t.at, this.feet) <= reach(this.h))
        .sort((a, b) => flat(a.at, this.feet) - flat(b.at, this.feet));
      const tile =
        tiles.find((t) => t.at.x === this.last?.x && t.at.z === this.last?.z) ??
        atTile(this.h, this.cursor.x, this.cursor.z) ??
        tiles[0];
      if (tile) {
        this.cursor.copy(tile.at);
        if (isSide(kind)) {
          this.turn =
            [0, 2, 1, 3].find(
              (i) => !tile.sides[i] && !kitError(this.h, { kind, at: { ...tile.at, turn: i } }, this.feet),
            ) ?? tile.sides.indexOf(null);
          if (this.turn < 0) this.turn = 0;
        }
      }
    }
    this.paint();
  }
  number(i: number) {
    if (parts[i]) this.choose(parts[i]);
  }
  rotate() {
    // Preserve an explicit side selection across the click that confirms it.
    this.oriented = atTile(this.h, this.cursor.x, this.cursor.z);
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
      const hit = this.scene.pickKit(ray);
      const tile = hit ? atTile(this.h, hit.at.x, hit.at.z) : atTile(this.h, this.cursor.x, this.cursor.z);
      if (tile) {
        const edge = hit && isSide(hit.kind) ? hit.at.turn : edgeFor(tile, this.cursor.x, this.cursor.z);
        if (this.removing) this.hovering = hit ?? this.top(tile);
        else if (isSide(this.selected) && this.oriented !== tile) {
          this.oriented = undefined;
          this.turn = edge;
        }
        this.cursor.copy(tile.at);
      } else this.oriented = undefined;
    }
    this.refresh();
  }
  private top(tile: Tile) {
    const v = components(tile).at(-1)!;
    return { kind: v.kind, remove: true, at: { ...tile.at, turn: v.turn } };
  }
  paint() {
    this.el('[data-cap]').textContent = builtTiles(this.h).length + ' / ' + tileLimit;
    this.panel.querySelectorAll<HTMLElement>('[data-part]').forEach((b) => {
      const k = b.dataset.part as Part;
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
    let target: KitAction | undefined,
      issue = '';
    if (this.removing) {
      target = this.hovering ?? (tile ? this.top(tile) : undefined);
      if (!target) issue = '指向要拆下的构件';
    } else if (k === 'base') {
      const res = this.scene.probe(h, this.feet, 'base', x, z, this.turn);
      target = { kind: k, at: res.at };
      issue = res.reason;
    } else if (tile) target = { kind: k, at: { ...tile.at, turn: this.turn } };
    else issue = '请指向地基，或按 1 铺设地基';
    if (target && !issue) issue = kitError(h, target, this.feet);
    this.error = issue;
    this.target = target;
    this.button.disabled = !!issue;
    this.button.textContent = this.removing ? '确认拆除' : '安装构件';
    this.button.title = '按空格确认当前预览';
    if (target) this.scene.previewKit(target, !!issue);
    else this.scene.clearPreview();
    const part = fittings[target?.kind ?? k];
    const title = this.removing
      ? '拆下 ' + part.name
      : part.name + (isSide(k) ? '　/　' + directions[this.turn] + '侧' : '');
    this.status(
      issue || title,
      this.removing && target ? '原料退回　' + describe(part.cost) : part.hint,
      !!issue,
    );
  }
  private status(label: string, hint: string, warn: boolean) {
    this.el('.field-prompt b').textContent = label;
    this.el('.field-prompt small').textContent = hint;
    this.el('.field-prompt').classList.toggle('warn', warn);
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
    this.scene.clearPreview();
    this.target = undefined;
    this.button.disabled = true;
    const tile = atTile(this.h, op.at.x, op.at.z);
    const detail = !tile
      ? '可在其他地点重新选址。'
      : tile.roof
        ? tile.sides.includes('door')
          ? '房屋已接入营地和货运。进屋按 F 查看路网，L 派送货物。'
          : '增设门框，即可接入路网和货运。'
        : tile.sides.filter(Boolean).length < 2
          ? '选择墙体、窗墙或门框。装好两面就可以封顶。'
          : '按 5 或 6 选择屋顶，也可继续补墙。';
    this.status(msg, detail, false);
  }
}
