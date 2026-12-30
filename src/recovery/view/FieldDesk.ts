import { siteRegion } from '../../world/WorldRegistry';
import { tileRegions } from '../world/RegionalSites';
import { studioDoor } from '../sim/studio';
import { fieldBrief, fieldMarks } from './FieldBrief';
import type { Outing } from '../sim/expedition';
import { houseBook, householdBar, occupiedRoom } from './HouseBook';
import { collectReceipt, dispatchWork, redeemLunch } from '../sim/guestWork';
import { requests, type Request } from '../sim/neighborhood';
import { packWindowGrain, setWindowPlan, type WindowPlan } from '../sim/oldTown';
import { windowLetter, supplyTip } from './WindowLetter';
import { StudioDesk } from './StudioDesk';
import { NetworkDesk } from './NetworkDesk';
import { occupiedPort } from '../sim/distributionTypes';
import { KitEditor, kitPalette } from './KitEditor';
import { Loadout } from './Loadout';
import { FreightDesk } from './FreightDesk';
import { campPorts, type Part } from '../sim/architecture';
import { freightUsesCamp } from '../sim/freight';
import { successionPollinates } from '../sim/succession';
import * as T from 'three';
import {
  bookJourney,
  reach,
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
import { onSilt } from '../sim/lakeChannel';
import type { PlayerController } from '../../player/PlayerController';
import type { RecoveryController } from '../world/RecoveryController';
import { HomesteadScene, snap } from '../world/HomesteadScene';
import { deliverOre, transfer } from '../sim/fieldTrade';
import { atlas, destinations, sectorPins, type AtlasShowcases, type Destination } from './FieldAtlas';
import { catalogue, updateCatalogue, inventoryStrip, tradePanel } from './Outfit';
import './fieldDesk.css';

type Mode = 'studio' | 'build' | 'house' | 'atlas' | 'trade' | 'pack' | 'freight' | 'network';
const views: Record<Mode, string> = {
  build: '野外建造',
  house: '房屋拼装',
  studio: '建筑工坊',
  atlas: '踏勘地图',
  freight: '跨区货运',
  network: '物流规划',
  pack: '背包装备',
  trade: '物资调拨',
};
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
  <aside data-palette="build"><div><strong>合成与摆放</strong><span></span></div>
    ${catalogue}
    <button data-do="pack">收纳并搬迁 <kbd>X</kbd></button>
  </aside>
  <aside data-palette="house" hidden>${kitPalette}</aside>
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
  private book=false;
  private contact?:Request;
  private confirmOrder?:Request;
  private readonly panel = document.createElement('dialog');
  private readonly ray = new T.Raycaster();
  private readonly aim = new T.Vector2();
  private readonly plane = new T.Plane(new T.Vector3(0, 1, 0));
  private readonly cursor = new T.Vector3();
  private readonly workCentre = new T.Vector3();
  private readonly floor: HTMLElement;
  private readonly kit: KitEditor;
  private readonly studio: StudioDesk;
  private readonly planner: NetworkDesk;
  private socket?: Destination;
  private readonly manifest: FreightDesk;
  private readonly loadout: Loadout;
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
  onEdit?: () => void;
  onOuting?:(target?:Outing)=>void;
  onWindowTrack?: () => void;
  showcases?: AtlasShowcases;
  trackWindow(plan:WindowPlan=this.h.windowRoute??'garden') {
    if (this.controller.inTrial || this.h.stops[1].restored) return;
    if (setWindowPlan(this.h,plan,false)) {
      this.controller.state.header.revision++;
      this.controller.saveNow();
    }
    this.mark('');
    this.onWindowTrack?.();
  }
  onTravel?: (destination: string) => void;
  get active() {
    return this.panel.open;
  }
  get building() {
    return this.mode === 'build' || this.mode === 'house' || this.studio.placing;
  }
  consumeRenderRequest() {
    return this.studio.placing ? this.studio.consumeSiteChange() : this.building;
  }
  get h() {
    return (this.controller.state.homestead ??= newHomestead());
  }
  mark(key:string) { this.pin=key; this.socket=undefined; }
  get goal(): Destination | undefined {
    if (this.socket && this.pin === this.socket.key) return this.socket;
    if (this.player.physics?.frame && this.pin.startsWith('sector-')) return sectorPins.find(p=>p.key===this.pin);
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
    this.kit = new KitEditor(
      ui,
      scene,
      this.feet,
      this.cursor,
      () => this.h,
      (msg) => this.changed(msg),
      (msg) => this.flash(msg),
    );
    this.studio = new StudioDesk(scene, this.camera, this.feet, player.group, () => this.h,
      (msg) => this.changed(msg), (msg) => this.flash(msg), () => this.close());
    ui.appendChild(this.studio.root);
    this.manifest = new FreightDesk(
      (msg) => this.changed(msg),
      (at, name) => {
        const spots = destinations(this.h);
        this.pin =
          spots.find((s) => s.name === name)?.key ?? spots.sort((a, b) => flat(at, a) - flat(at, b))[0].key;
        this.close();
      },
      () => this.switchMode('network'),
    );
    this.planner = new NetworkDesk(
      (msg) => this.changed(msg),
      (port) => {
        const target = destinations(this.h).find((p) => p.name === port.name);
        this.pin = target?.key ?? 'factory-' + port.id;
        this.socket = target ? undefined : { ...port.at, name: port.name, key: this.pin };
        this.close();
      },
      () => {
        if (!this.canBuild) return this.flash('请先在地表站稳');
        this.selected = 'warehouse';
        this.switchMode('build');
      },
      () => this.close(),
    );
    // Keep form and chart keystrokes inside the panel, away from combat bindings.
    ui.addEventListener('keydown', (e) => e.stopPropagation());
    this.loadout = new Loadout(
      (msg) => this.changed(msg),
      (mode, kind) => {
        this.switchMode(mode);
        if (kind && this.mode === 'build') this.choose(kind);
      },
    );
    ui.addEventListener('cancel', (e) => {
      e.preventDefault();
      this.close();
    });
    ui.addEventListener('click', (e) => {
      const target = (e.target as Element).closest<HTMLElement>(
        '[data-replay],[data-outing],[data-book],[data-window],[data-mode],[data-do],[data-level],[data-part],[data-kit],[data-pin],[data-trade],[data-travel]',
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
        if (this.mode !== 'studio' && this.building && this.el('.field-work').contains(e.target as Node)) {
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
        if (this.mode === 'studio') {
          e.stopImmediatePropagation();
          this.studio.key(e);
          return;
        }
        if (
          this.mode === 'network' &&
          !['Escape', 'KeyL', 'KeyI', 'KeyO', 'KeyK'].includes(e.code) &&
          e.target instanceof Element &&
          ui.contains(e.target)
        )
          return;
        e.stopImmediatePropagation();
        if (e.code === 'Tab' || e.ctrlKey || e.metaKey || e.altKey) return;
        if ((e.code === 'Enter' || e.code === 'Space') && e.target instanceof Element &&
            e.target.closest('.wa-atlas-replays')) {
          if (e.repeat) e.preventDefault();
          return;
        }
        if (e.code === 'Enter' && document.activeElement instanceof HTMLButtonElement) return;
        e.preventDefault();
        if (e.repeat && !e.code.startsWith('Arrow')) return;
        if (e.code === 'KeyK' || e.code === 'KeyL') {
          const next = e.code === 'KeyK' ? 'pack' : e.shiftKey ? 'network' : 'freight';
          if (this.mode === next) this.close();
          else this.switchMode(next);
          return;
        }
        if (e.code === 'KeyI' && !this.building) {
          this.switchMode('build');
          return;
        }
        if (e.code === 'Escape' || e.code === 'KeyI') {
          this.close();
          return;
        }
        if (e.code === 'KeyO') {
          if (this.mode === 'atlas') this.close();
          else this.switchMode('atlas');
          return;
        }
        if (!this.building) return;
        const i = Number(e.code.replace('Digit', '')) - 1;
        if (i >= 0 && this.mode === 'house') this.kit.number(i);
        else if (kinds[i]) this.choose(kinds[i]);
        else if (this.mode === 'house' && e.code === 'KeyB') this.kit.toggleLevel();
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
          if (this.mode === 'house') this.kit.refresh(true);
          else this.refresh();
        }
      },
      true,
    );
  }

  reset() {
    this.studio.reset();
    this.pin = '';
    this.scene.clearPreview();
  }
  openPlot() {
    this.selected='plot';
    this.open('build');
  }
  open(mode: Mode = 'build', portId?: string) {
    if (this.active) return;
    this.remove = false;
    this.zoom = 1;
    this.orbit = 0;
    this.onToggle?.(true);
    this.panel.showModal();
    this.panel.focus();
    this.scene.sync(this.h);
    this.switchMode(mode, portId);
  }
  close() {
    if (!this.active) return;
    this.scene.clearPreview();
    this.studio.hide();
    this.panel.close();
    this.onToggle?.(false);
  }
  frame(force = false) {
    if (this.active && this.mode === 'studio') return this.studio.frame(force);
    if (!this.active || !this.building) return;
    const size = innerWidth + ':' + innerHeight;
    if (size === this.prevSize && !force) return;
    this.prevSize = size;
    const rect = this.floor.getBoundingClientRect();
    const w = innerWidth,
      h = innerHeight;
    // Frame both the builder and the suggested foundation. Keep this fixed while aiming.
    const target = (this.mode === 'house' ? this.workCentre : this.feet).clone();
    target.y += 0.2;
    const v = new T.Vector3(0, 13.6, 8.8)
      .multiplyScalar(
        this.zoom * (this.mode === 'house' ? Math.max(1, (0.92 * h) / Math.max(1, rect.width)) : 1),
      )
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
      '朝' +
      cursorDirection[(Math.round(this.orbit / (Math.PI / 2)) + 6) % 4] +
      '　/　施工半径 ' +
      reach(this.h) +
      ' m';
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
  get followed() {
    return this.planner.followed(this.controller.state);
  }
  get canBuild() {
    return this.feet.y >= -0.12 && ['grounded', 'crouching'].includes(this.player.locomotion);
  }
  private switchMode(mode: Mode, portId?: string) {
    if ((mode === 'build' || mode === 'house' || (mode === 'studio' && !portId)) && !this.canBuild) {
      this.flash('请先在地表站稳，再切换至野外建造');
      return;
    }
    this.studio.hide();
    this.book=false;
    this.confirmOrder=this.contact=undefined;
    this.mode = mode;
    this.panel.dataset.view = mode;
    this.remove = false;
    this.panel
      .querySelectorAll<HTMLElement>('[data-palette]')
      .forEach((el) => (el.hidden = el.dataset.palette !== mode));
    if (mode === 'house') {
      this.kit.begin();
      this.workCentre.copy(this.feet).lerp(this.cursor, 0.88);
      this.workCentre.y += 2.1;
      this.zoom = 1.15;
    }
    if (mode === 'network') this.planner.reset(portId);
    if (mode === 'build') this.suggestSite();
    this.el('.field-paper').scrollTop = 0;
    this.el('.field-keys').textContent =
      mode === 'house'
        ? '空格 / 左键安装　·　右键拆除　·　B 切层　·　R 换边　·　Q / E 环绕　·　滚轮缩放'
        : '左键放置　·　右键收纳　·　方向键微调　·　Q / E 环绕　·　滚轮缩放';
    this.panel
      .querySelectorAll<HTMLElement>('[data-mode]')
      .forEach((b) => b.setAttribute('aria-pressed', String(mode === b.dataset.mode)));
    this.el('.field-stage').hidden = !this.building;
    this.el('.field-paper').hidden = this.building || mode === 'studio';
    this.el('.field-status').hidden = true;
    this.scene.clearPreview();
    if (mode === 'studio') this.studio.open(portId ? Number(portId) : undefined);
    this.frame(true);
    this.paint();
  }
  openNeighborhood(k?:Request) {
    if(this.controller.inTrial)return;
    if(!this.active)this.open('atlas');
    this.contact=k;
    this.book=true;
    this.paint();
    this.el('.field-paper').scrollTop=0;
  }
  private householdAction(cmd:string) {
    const s=this.controller.state,trial=this.controller.inTrial;
    if(trial||this.mode!=='atlas')return;
    const {home,level,all}=occupiedRoom(s,this.feet,this.scene.liveKitHomes,this.player.physics.frame?.region);
    const confirmation=this.confirmOrder;
    this.confirmOrder=undefined;
    if(cmd==='open')return this.openNeighborhood();
    if(cmd==='map')return this.switchMode('atlas');
    if(cmd==='resume')return this.close();
    if(cmd==='edit'&&home)return this.switchMode('studio',String(home.id));
    if(cmd==='yard'){this.mark('yard');return this.close();}
    if(cmd.startsWith('visit-')){
      const p=all.find(a=>a.id===Number(cmd.slice(6)));
      if(p){
        this.mark('studio:'+p.id);
        if(!s.homestead?.studios?.includes(p))
          this.socket={...studioDoor(p),name:'拼装住宅 '+p.id,key:this.pin};
        return this.close();
      }
    }
    if(cmd==='compact'||cmd==='full'||cmd==='plant'){
      if(!this.canBuild)return this.flash('请在地表站稳再预演');
      if(cmd==='plant'){this.switchMode('build');this.choose('plot');return;}
      this.switchMode('studio');
      return this.studio.starter(cmd==='compact');
    }
    if(cmd==='ask-supper'||cmd==='ask-repair')this.confirmOrder=cmd==='ask-supper'?'supper':'repair';
    if(home&&confirmation&&cmd==='send-'+confirmation&&this.canBuild&&
       dispatchWork(s,home,level,confirmation,trial)){
      this.el('.field-paper').scrollTop=0;
      return this.changed(requests[confirmation].title+' · 已发出，关掉菜单后配送');
    }
    if(cmd==='collect'&&collectReceipt(s,trial))return this.changed('回执已签收 · 邻里券已入账');
    if(cmd==='redeem'&&redeemLunch(s,trial))return this.changed('收到面包 · 暖食 60 秒');
    this.paint();
    this.panel.querySelector<HTMLButtonElement>(this.confirmOrder?'[data-book=cancel]':'[data-book=map]')?.focus({preventScroll:true});
  }
  private action(d: DOMStringMap) {
    if (d.replay !== undefined) {
      const films = this.showcases;
      if (!films || !this.active || this.mode !== 'atlas' || this.book ||
          this.controller.inTrial || !this.player.physics.frame) return;
      const entry = films.entries().find(e => e.id === d.replay);
      if (!entry?.unlocked) return this.flash('抵达该地点后可复看');
      const blocked = films.blocked?.();
      if (blocked) return this.flash(blocked);
      if (films.play(entry.id)) return this.close();
      return this.flash('暂时无法复看，请稍后再试');
    }
    if((d.outing==='relay'||d.outing==='ember')&&!this.controller.inTrial&&this.mode==='atlas'){
      const job=d.outing as Outing;
      this.onOuting?.(this.controller.state.expedition?.track===job?undefined:job);
      return this.close();
    }
    if(d.book)return this.householdAction(d.book);
    if (d.window && !this.controller.inTrial) {
      const cmd=d.window;
      if (cmd==='visit') { this.mark('street'); this.close(); return; }
      if (cmd==='plot'||cmd==='lantern') {
        this.switchMode('build');
        if(this.mode==='build')this.choose(cmd);
        return;
      }
      this.trackWindow(cmd==='garden'||cmd==='store'?cmd:undefined);
      if(cmd==='pack') {
        const count=packWindowGrain(this.controller.state,this.controller.inTrial);
        if(count) this.changed('林田 → 行囊 · 谷物 ×'+count);
      } else if(cmd==='follow'||cmd==='deliver')this.close();
      else this.paint();
      if (this.active) {
        const preferred=cmd==='pack'?'deliver':cmd;
        const target=Array.from(this.panel.querySelectorAll<HTMLButtonElement>('[data-window]'))
          .find(button=>button.dataset.window===preferred);
        (target??this.panel.querySelector<HTMLButtonElement>('[data-window=follow]'))?.focus({preventScroll:true});
      }
      return;
    }
    if (d.mode) this.switchMode(d.mode as Mode);
    if (d.kit) this.choose(d.kit as Structure);
    if (d.part) this.kit.choose(d.part as Part);
    if (d.level !== undefined) this.kit.setLevel(d.level === '1' ? 1 : 0);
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
        if (this.player.physics.frame && this.player.physics.frame.region !== 'outpost07')
          return this.flash('请先前往 07 号前哨检修院');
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
    if (this.mode === 'house') return this.kit.toggle();
    this.remove = !this.remove;
    this.paint();
  }
  private rotate() {
    if (this.mode === 'house') return this.kit.rotate();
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
    this.plane.constant = -(this.feet.y + (this.mode === 'house' ? this.kit.aimHeight : 0));
    if (!this.ray.ray.intersectPlane(this.plane, this.cursor)) return;
    if (this.mode === 'house') {
      const remove = this.remove;
      this.remove = false;
      if (!remove && this.kit.layingBase) {
        const { at } = this.scene.probe(this.h, this.feet, 'base', this.cursor.x, this.cursor.z, 0);
        this.plane.constant = -at.y;
        this.ray.ray.intersectPlane(this.plane, this.cursor);
      }
      this.kit.point(this.ray, remove);
      return;
    }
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
    if (this.mode === 'studio') return;
    if (this.mode === 'atlas'&&this.book&&!this.controller.inTrial){
      this.el('.field-paper').innerHTML=houseBook(this.controller.state,this.feet,this.scene.liveKitHomes,this.contact,this.confirmOrder,this.player.physics.frame?.region);
      return;
    }
    if (this.mode === 'house') return this.kit.paint();
    if (this.mode === 'pack')
      return this.loadout.render(this.el('.field-paper'), this.controller.state, this.h);
    if (this.mode === 'network')
      return this.planner.render(this.el('.field-paper'), this.controller.state, this.feet, this.controller.inRescueTrial ? 'rescue' : this.controller.inLineTrial ? 'lines' : this.controller.inDeliveryTrial, this.player.physics.frame?.region);
    if (this.mode === 'freight') return this.manifest.render(this.el('.field-paper'), this.h, this.feet, this.player.physics.frame?.region);
    if (this.building) {
      updateCatalogue(this.panel, this.h, this.selected, this.remove);
      this.el('aside div span').textContent = this.h.pieces.length + ' / ' + limit;
      this.refresh();
    } else if (this.mode === 'atlas') {
      const region = this.player.physics.frame?.region;
      const { inTrial, state } = this.controller;
      const cards = inTrial ? '' : householdBar(state) + windowLetter(state,this.h,this.feet,region) + fieldBrief(state);
      const survey = atlas(this.h, this.feet, this.pin, inTrial ? '' : fieldMarks(state, !!region),
        region, inTrial ? undefined : this.showcases);
      // Put all seven destinations above the fold when opening the world map.
      this.el('.field-paper').innerHTML = region ? survey + cards : cards + survey;
    } else {
      this.el('.field-paper').innerHTML = tradePanel(this.controller.state, this.h, this.feet);
    }
  }
  private packError(p: Piece) {
    const id = (p.kind === 'warehouse' ? 'store:' : 'camp:') + p.id;
    if (occupiedPort(this.h, id)) return '请先取空仓库并移除相关物流线路';
    return freightUsesCamp(this.h, p.id) ? '请先结束此处货运并收货' : '';
  }
  private refresh() {
    if (this.mode === 'house') return this.kit.refresh();
    const { x, z } = this.cursor;
    const title = this.el('.field-prompt b'),
      sub = this.el('.field-prompt small');
    const button = this.el('[data-do="place"]') as HTMLButtonElement;
    this.hit = undefined;
    if (this.remove) {
      this.el('.field-prompt').classList.remove('warn');
      this.toPack = this.scene.pick(this.h, x, z);
      const p = this.toPack;
      button.disabled = !p?.at || flat(p.at, this.feet) > reach(this.h) || !!this.packError(p);
      if (p?.at) this.scene.previewAt(p.kind, p.at, button.disabled, true);
      else this.scene.clearPreview();
      title.textContent = p ? this.packError(p) || recipes[p.kind].name : '选择要搬迁的设施';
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
    sub.textContent = (issue && !kit && supplyTip(this.h,k,this.feet,this.player.physics.frame?.region)) ||
      (k==='lantern' && this.h.stops[1].restored?'旧城回礼 · 麦穗灯罩。'+recipes[k].note:recipes[k].note);
    if (!issue && k === 'plot') {
      const near = (support: keyof typeof coverage) =>
        this.h.pieces.some((p) => p.kind === support && p.at && within(p.at, at, coverage[support]));
      const channel = onSilt(at);
      const supply = fedByLake(this.h, { at }) ? (channel ? '桥下引渠供水' : '寒湖水渠')
        : near('cistern') ? '集水桶覆盖'
        : channel ? (this.h.stops[0].restored ? '干渠 · 上游有堵石'
          : this.h.channelCleared ? '干渠 · 种子库待修' : '干渠 · 需修站和清障')
        : '手浇或等雨';
      sub.textContent =
        supply +
        '　·　' +
        (successionPollinates(this.h, at)
          ? '附近野花群落可授粉'
          : near('flowers')
            ? '花带覆盖，充分授粉后双收'
            : '五米内种花可增收');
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
    if (this.onEdit) this.onEdit();
    else this.scene.sync(this.h);
    this.controller.saveNow();
    this.paint();
    this.flash(this.mode === 'studio' && this.controller.loadWarning ? this.controller.loadWarning : message);
  }
  private commit() {
    if (this.mode === 'house') return this.kit.commit();
    this.refresh();
    if (this.remove) {
      const p = this.toPack;
      if (!p || !pack(this.h, p.id, this.feet)) {
        this.flash((p && this.packError(p)) || '请在施工范围内选择自己的设施');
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
    const ports = campPorts(this.h);
    const from = ports.find((p) => this.scene.campHere(p) && within(this.feet, p.at, 2.75));
    const end = ports.find((p) => p.id === id);
    if (!from || !end || from.id === end.id) return this.flash('请先在木屋旁站稳');
    if (this.h.cargo.grain < 2) return this.flash('启程需要 2 份野外谷物');
    const a = end.at;
    const frame = this.player.physics.frame;
    const origin = frame?.region;
    if (frame) {
      const owner = end.id > 100 ? tileRegions(this.h.tiles ?? []).get(end.id - 100) : undefined;
      frame.enter(owner ?? siteRegion(a), a);
      // Test the actual destination colliders before charging or moving the player.
      this.scene.sync(this.h);
    }
    if (!this.scene.canArrive(a) || !bookJourney(this.h, from.id, id, this.feet)) {
      if (frame && origin) {
        frame.enter(origin, this.feet);
        this.scene.sync(this.h);
      }
      this.flash('目的地受阻，请先清理屋内空间');
      return;
    }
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
    this.onTravel?.('抵达' + end.name + ' · 消耗 2 份谷物');
  }
}
