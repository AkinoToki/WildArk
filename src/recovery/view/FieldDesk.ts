import * as T from 'three';
import {
  bookJourney,
  coverage,
  fedByLake,
  craftError,
  flat,
  kinds,
  limit,
  newHomestead,
  pack,
  packed,
  place,
  recipes,
  type Structure,
  type Location,
  type Transfer,
  type Piece,
  type HomesteadState,
  within,
} from '../sim/homestead';
import type { PlayerController } from '../../player/PlayerController';
import type { RecoveryController } from '../world/RecoveryController';
import { HomesteadScene, snap } from '../world/HomesteadScene';
import { deliverOre, transfer } from '../sim/fieldTrade';
import { atlas, destinations, type Destination } from './FieldAtlas';
import { catalogue, updateCatalogue, inventoryStrip, tradePanel } from './Outfit';
import './fieldDesk.css';

type Mode = 'build' | 'atlas' | 'trade';
const views: Record<Mode, string> = { build: '野外建造', atlas: '踏勘地图', trade: '物资调拨' };
const cursorDirection = ['南', '东', '北', '西'];
const markup = `<header>
  <div><b>07</b><span>高原营造 <small>WILDARK　/　FIELD KIT</small></span></div>
  <nav>${Object.entries(views)
    .map(([k, v]) => `<button data-mode="${k}">${v}</button>`)
    .join('')}</nav>
  <button data-do="close" aria-label="返回世界">ESC　✕</button>
</header>
<div class="field-purse"></div>
<div class="field-stage">
  <aside><div><strong>合成与摆放</strong><span></span></div>
    ${catalogue}
    <button data-do="pack">收纳并搬迁 <kbd>X</kbd></button>
  </aside>
  <div class="field-work">
    <div class="field-sky"><span></span><button data-do="turn">R　旋转</button><button data-do="orbit">转动视角</button></div>
    <div class="field-floor" role="application" aria-label="选择落点，点击合成并摆放"></div>
    <div class="field-prompt"><div><b></b><small></small></div><button data-do="place">合成并摆放</button></div>
    <div class="field-keys">左键放置　·　右键收纳　·　方向键微调　·　Q / E 环绕　·　滚轮缩放</div>
  </div>
</div>
<div class="field-paper" hidden></div>
<div class="field-status" role="status" hidden></div>`;

export class FieldDesk {
  readonly camera = new T.PerspectiveCamera(46, 1, 0.08, 280);
  private readonly panel = document.createElement('dialog');
  private readonly ray = new T.Raycaster();
  private readonly aim = new T.Vector2();
  private readonly plane = new T.Plane(new T.Vector3(0, 1, 0));
  private readonly cursor = new T.Vector3();
  private readonly floor: HTMLElement;
  private selected: Structure = 'shelter';
  private turn = 0;
  private orbit = 0;
  private zoom = 1;
  private mode: Mode = 'build';
  private remove = false;
  private toPack?: Piece;
  private hit?: Location;
  private pin = '';
  private prevSize = '';
  private lastAction?: ReturnType<typeof setTimeout>;
  onToggle?: (opened: boolean) => void;
  onTravel?: (destination: string) => void;
  get active() {
    return this.panel.open;
  }
  get building() {
    return this.mode === 'build';
  }
  get h() {
    return (this.controller.state.homestead ??= newHomestead());
  }
  get goal(): Destination | undefined {
    return this.pin ? destinations(this.h).find((p) => p.key === this.pin) : undefined;
  }
  private get feet() {
    return this.player.position;
  }
  private el(selector: string): HTMLElement {
    return this.panel.querySelector(selector)!;
  }

  constructor(
    app: HTMLElement,
    private controller: RecoveryController,
    private player: PlayerController,
    private scene: HomesteadScene,
  ) {
    const ui = this.panel;
    ui.className = 'wa-fielddesk';
    ui.setAttribute('aria-label', '高原营造');
    ui.innerHTML = markup;
    app.appendChild(ui);
    this.floor = this.el('.field-floor');
    ui.addEventListener('cancel', (e) => {
      e.preventDefault();
      this.close();
    });
    ui.addEventListener('click', (e) => {
      const target = (e.target as Element).closest<HTMLElement>(
        '[data-mode],[data-do],[data-kit],[data-pin],[data-trade],[data-travel]',
      );
      if (target) this.action(target.dataset);
    });
    this.floor.addEventListener('pointermove', (e) => this.point(e));
    this.floor.addEventListener('click', (e) => {
      this.point(e);
      this.commit();
    });
    ui.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      if (e.target === this.floor) {
        this.remove = true;
        this.point(e);
        this.commit();
      }
    });
    ui.addEventListener(
      'wheel',
      (e) => {
        if (this.building && this.el('.field-work').contains(e.target as Node)) {
          e.preventDefault();
          this.zoom = T.MathUtils.clamp(this.zoom + Math.sign(e.deltaY) * 0.09, 0.65, 1.46);
          this.frame(true);
        }
      },
      { passive: false },
    );
    window.addEventListener(
      'keydown',
      (e) => {
        if (!this.active) return;
        e.stopImmediatePropagation();
        if (e.code === 'Tab' || e.ctrlKey || e.metaKey || e.altKey) return;
        if (e.code === 'Enter' && document.activeElement instanceof HTMLButtonElement) return;
        e.preventDefault();
        if (e.repeat && !e.code.startsWith('Arrow')) return;
        if (e.code === 'Escape' || e.code === 'KeyI') {
          this.close();
          return;
        }
        if (e.code === 'KeyO') {
          this.switchMode(this.mode === 'atlas' ? 'build' : 'atlas');
          return;
        }
        if (!this.building) return;
        const i = Number(e.code.replace('Digit', '')) - 1;
        if (kinds[i]) this.choose(kinds[i]);
        else if (e.code === 'KeyR') this.rotate();
        else if (e.code === 'KeyX') this.togglePack();
        else if (e.code === 'KeyE' || e.code === 'KeyQ') this.rotateView(e.code === 'KeyE' ? 1 : -1);
        else if (e.code === 'Enter' || e.code === 'Space') this.commit();
        else if (e.code.startsWith('Arrow')) {
          const dx = Number(e.code === 'ArrowRight') - Number(e.code === 'ArrowLeft');
          const dz = Number(e.code === 'ArrowDown') - Number(e.code === 'ArrowUp');
          const dir = new T.Vector3(dx, 0, dz).applyAxisAngle(T.Object3D.DEFAULT_UP, this.orbit);
          const step = e.shiftKey ? 1 : 0.25;
          this.cursor.x = snap(this.cursor.x + dir.x * step);
          this.cursor.z = snap(this.cursor.z + dir.z * step);
          this.refresh();
        }
      },
      true,
    );
  }

  reset() {
    this.pin = '';
    this.scene.clearPreview();
  }
  open(mode: Mode = 'build') {
    if (this.active) return;
    this.remove = false;
    this.zoom = 1;
    this.orbit = 0;
    this.onToggle?.(true);
    this.panel.showModal();
    this.panel.focus();
    this.scene.sync(this.h);
    this.suggestSite();
    this.switchMode(mode);
  }
  close() {
    if (!this.active) return;
    this.scene.clearPreview();
    this.panel.close();
    this.onToggle?.(false);
  }
  frame(force = false) {
    if (!this.active || !this.building) return;
    const size = innerWidth + ':' + innerHeight;
    if (size === this.prevSize && !force) return;
    this.prevSize = size;
    const rect = this.floor.getBoundingClientRect();
    const w = innerWidth,
      h = innerHeight;
    // Centre the operator in the uncovered part of the canvas, not underneath the palette.
    const target = this.feet.clone();
    target.y += 0.2;
    const v = new T.Vector3(0, 13.6, 8.8)
      .multiplyScalar(this.zoom)
      .applyAxisAngle(T.Object3D.DEFAULT_UP, this.orbit);
    this.camera.position.copy(target).add(v);
    this.camera.lookAt(target);
    this.camera.setViewOffset(
      w,
      h,
      (w - rect.width) * 0.5 - rect.x,
      (h - rect.height) * 0.5 - rect.y,
      w,
      h,
    );
    this.camera.updateMatrixWorld();
    this.el('.field-sky span').textContent =
      '朝' + cursorDirection[(Math.round(this.orbit / (Math.PI / 2)) + 6) % 4] + '　/　施工半径 10 m';
  }
  private suggestSite() {
    const feet = this.feet;
    this.cursor.copy(feet);
    this.cursor.z -= 3.5;
    for (const r of [3.5, 4.5, 5.5, 6.5, 7.5]) {
      for (let j = 0; j < 16; j++) {
        const x = snap(feet.x + Math.sin((j * Math.PI) / 8) * r),
          z = snap(feet.z - Math.cos((j * Math.PI) / 8) * r);
        if (!this.scene.probe(this.h, feet, this.selected, x, z, this.turn).reason) {
          this.cursor.set(x, feet.y, z);
          return;
        }
      }
    }
  }
  get canBuild() {
    return this.feet.y >= -0.12 && ['grounded', 'crouching'].includes(this.player.locomotion);
  }
  private switchMode(mode: Mode) {
    if (mode === 'build' && !this.canBuild) {
      this.flash('请先在地表站稳，再切换至野外建造');
      return;
    }
    this.mode = mode;
    this.panel
      .querySelectorAll<HTMLElement>('[data-mode]')
      .forEach((b) => b.setAttribute('aria-pressed', String(mode === b.dataset.mode)));
    this.el('.field-stage').hidden = !this.building;
    this.el('.field-paper').hidden = this.building;
    this.el('.field-status').hidden = true;
    this.scene.clearPreview();
    this.frame(true);
    this.paint();
  }
  private action(d: DOMStringMap) {
    if (d.mode) this.switchMode(d.mode as Mode);
    if (d.kit) this.choose(d.kit as Structure);
    if (d.pin) {
      this.pin = d.pin === this.pin ? '' : d.pin;
      if (this.pin) this.close();
      else this.paint();
    }
    if (d.trade) {
      this.changed(transfer(this.controller.state, d.trade as Transfer));
    }
    if (d.travel) this.travel(Number(d.travel));
    switch (d.do) {
      case 'close':
        this.close();
        break;
      case 'turn':
        this.rotate();
        break;
      case 'orbit':
        this.rotateView(1);
        break;
      case 'pack':
        this.togglePack();
        break;
      case 'place':
        this.commit();
        break;
      case 'unload':
        this.changed(deliverOre(this.controller.state, this.feet));
        break;
    }
    if (document.activeElement instanceof HTMLButtonElement) document.activeElement.blur();
  }

  private choose(kind: Structure) {
    this.selected = kind;
    this.remove = false;
    if (this.scene.probe(this.h, this.feet, kind, this.cursor.x, this.cursor.z, this.turn).reason)
      this.suggestSite();
    this.paint();
  }
  private togglePack() {
    this.remove = !this.remove;
    this.paint();
  }
  private rotate() {
    this.turn = (this.turn + 1) % 4;
    this.refresh();
  }
  private rotateView(sign: number) {
    this.orbit += (Math.PI / 2) * sign;
    this.frame(true);
  }
  private point(e: MouseEvent) {
    if (!this.building) return;
    this.aim.set((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2);
    this.ray.setFromCamera(this.aim, this.camera);
    this.plane.constant = -this.feet.y;
    if (!this.ray.ray.intersectPlane(this.plane, this.cursor)) return;
    if (this.remove) {
      const id = this.scene.rayPick(this.ray);
      const at = this.h.pieces.find((p) => p.id === id)?.at;
      if (at) this.cursor.copy(at);
    } else {
      // Reproject onto the sampled surface once so the ghost stays under the pointer on slopes.
      const { at } = this.scene.probe(
        this.h,
        this.feet,
        this.selected,
        this.cursor.x,
        this.cursor.z,
        this.turn,
      );
      this.plane.constant = -at.y;
      this.ray.ray.intersectPlane(this.plane, this.cursor);
    }
    this.refresh();
  }
  private paint() {
    this.el('.field-purse').innerHTML =
      inventoryStrip(this.h) + (this.controller.inTrial ? '<strong>样板院 · 不保存</strong>' : '');
    if (this.building) {
      updateCatalogue(this.panel, this.h, this.selected, this.remove);
      this.el('aside div span').textContent = this.h.pieces.length + ' / ' + limit;
      this.refresh();
    } else {
      this.el('.field-paper').innerHTML =
        this.mode === 'atlas'
          ? atlas(this.h, this.feet, this.pin)
          : tradePanel(this.controller.state, this.h, this.feet);
    }
  }
  private refresh() {
    const { x, z } = this.cursor;
    const title = this.el('.field-prompt b'),
      sub = this.el('.field-prompt small');
    const button = this.el('[data-do="place"]') as HTMLButtonElement;
    this.hit = undefined;
    if (this.remove) {
      this.el('.field-prompt').classList.remove('warn');
      this.toPack = this.scene.pick(this.h, x, z);
      const p = this.toPack;
      button.disabled = !p?.at || flat(p.at, this.feet) > 10;
      if (p?.at) this.scene.previewAt(p.kind, p.at, button.disabled, true);
      else this.scene.clearPreview();
      title.textContent = p ? recipes[p.kind].name : '选择要搬迁的设施';
      sub.textContent = '收纳保留生长进度与存水。再次选择同类设施即可重放。';
      button.textContent = '收进行囊';
      return;
    }
    const k = this.selected,
      kit = packed(this.h, k);
    const { at, reason } = this.scene.probe(this.h, this.feet, k, x, z, this.turn);
    const issue = reason || craftError(this.h, k);
    if (!issue) this.hit = at;
    button.disabled = !!issue;
    this.scene.previewAt(k, at, !!issue);
    title.textContent =
      issue ||
      recipes[k].name + '　/　' + Math.round(flat(this.feet, at)) + ' m　朝' + cursorDirection[this.turn];
    sub.textContent = recipes[k].note;
    if (!issue && k === 'plot') {
      const near = (support: keyof typeof coverage) =>
        this.h.pieces.some((p) => p.kind === support && p.at && within(p.at, at, coverage[support]));
      const supply = fedByLake(this.h, { at }) ? '寒湖水渠' : near('cistern') ? '集水桶覆盖' : '手浇或等雨';
      sub.textContent =
        supply + '　·　' + (near('flowers') ? '花带覆盖，充分授粉后双收' : '五米内种花可增收');
    } else if (!issue && (k === 'cistern' || k === 'flowers')) {
      const n = this.h.pieces.filter(
        (p) => p.kind === 'plot' && p.at && within(p.at, at, coverage[k]),
      ).length;
      sub.textContent =
        '覆盖 ' + n + ' 块农田　·　' + (k === 'cistern' ? '六米内自动供水' : '五米内授粉增收');
    }
    button.textContent = kit ? '重新摆放' : '合成并摆放';
    this.el('.field-prompt').classList.toggle('warn', !!issue);
  }
  private flash(message: string) {
    const el = this.el('.field-status');
    el.textContent = message;
    el.hidden = false;
    clearTimeout(this.lastAction);
    this.lastAction = setTimeout(() => (el.hidden = true), 2350);
  }
  private changed(message: string) {
    this.controller.state.header.revision++;
    this.scene.sync(this.h);
    this.controller.saveNow();
    this.paint();
    this.flash(message);
  }
  private commit() {
    this.refresh();
    if (this.remove) {
      const p = this.toPack;
      if (!p || !pack(this.h, p.id, this.feet)) {
        this.flash('请在十米内选择自己的设施');
        return;
      }
      this.remove = false;
      this.selected = p.kind;
      this.changed('已收纳 · ' + recipes[p.kind].name);
      return;
    }
    if (!this.hit) {
      this.flash(this.el('.field-prompt b').textContent!);
      return;
    }
    const error = place(this.h, this.selected, this.hit, this.feet);
    if (error) {
      this.flash(error);
      return;
    }
    const placed = '已摆放 · ' + recipes[this.selected].name;
    this.changed(placed);
    this.scene.clearPreview();
    this.hit = undefined;
    this.el('.field-prompt').classList.remove('warn');
    this.el('.field-prompt b').textContent = placed;
    this.el('.field-prompt small').textContent = '移动指针选择下一个位置，或右键收纳已放置的设施。';
    (this.el('[data-do="place"]') as HTMLButtonElement).disabled = true;
  }

  private travel(id: number) {
    if (!this.canBuild) {
      this.flash('请先在木屋旁站稳');
      return;
    }
    const from = this.h.pieces.find((p) => p.kind === 'shelter' && p.at && within(this.feet, p.at, 2.75));
    const end = this.h.pieces.find((p) => p.id === id);
    if (!from || !end?.at || !this.scene.canArrive(end.at)) {
      this.flash('目的地受阻，请先清理屋内空间');
      return;
    }
    if (!bookJourney(this.h, from.id, id, this.feet)) {
      this.flash('启程需要 2 份野外谷物');
      return;
    }
    const a = end.at;
    this.feet.copy(a);
    this.feet.y += 0.06;
    this.player.group.position.copy(this.feet);
    this.player.velocity.set(0, 0, 0);
    this.player.lockedTarget = null;
    this.player.yaw = (a.turn * Math.PI) / 2 + Math.PI;
    this.player.pitch = 0.15;
    this.player.group.rotation.y = this.player.yaw;
    const cam = this.player.camera;
    const forward = new T.Vector3(0, 0, 1).applyAxisAngle(T.Object3D.DEFAULT_UP, (a.turn * Math.PI) / 2);
    cam.position.copy(this.feet).addScaledVector(forward, -0.92);
    cam.position.y += 1.68;
    cam.lookAt(
      this.feet
        .clone()
        .addScaledVector(forward, 2)
        .add(new T.Vector3(0, 1.3, 0)),
    );
    this.player.locomotion = 'grounded';
    this.controller.state.header.revision++;
    this.controller.saveNow();
    this.close();
    this.onTravel?.('抵达木屋 ' + id + ' · 消耗 2 份谷物');
  }
}
