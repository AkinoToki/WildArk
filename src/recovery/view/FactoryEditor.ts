import { MathUtils, PerspectiveCamera, Raycaster, Vector2, Vector3 } from 'three';
import {
  availableLoanIds,
  dismantleMachine,
  factoryAdvice,
  FACTORY_CONFIG,
  machineAt,
  placeMachine,
  type FactoryState,
  type MachineKind,
  type PlacedMachine,
  type RotationStep,
} from '../sim/factory';
import { canAddItems, countInInventory, hasItems } from '../sim/inventory';
import { ITEM_BY_ID, WORLD_CONFIG, type ItemId } from '../sim/types';
import type { FactoryCell } from '../world/FactoryYard';
import type { RecoveryController } from '../world/RecoveryController';
import './factoryEditor.css';

const { machines, gridWidth, gridHeight } = FACTORY_CONFIG;
const CATALOG: MachineKind[] = [
  'drill', 'belt', 'mill', 'wash', 'furnace', 'outBin', 'waterPump', 'tailBin', 'brickPress',
];
const DIRECTIONS = { 0: '北', 90: '东', 180: '南', 270: '西' };
const KEYS: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1],
};
const CENTER = { gx: Math.floor(gridWidth / 2) - 1, gz: Math.floor(gridHeight / 2) - 1 };
type Mode = 'place' | 'turn' | 'dismantle';
const rotate = (rot: RotationStep) => ((rot + 90) % 360) as RotationStep;

function costLabel(kind: MachineKind): string {
  return Object.entries(machines[kind].buildCost)
    .map(([id, qty]) => `${ITEM_BY_ID.get(id as ItemId)?.name ?? id} ×${qty}`).join(' + ');
}

interface Inspection {
  message: string;
  conflict?: boolean;
  machine?: PlacedMachine;
  loanId?: string;
}

function element<K extends keyof HTMLElementTagNameMap>(tag: K, name: string, label?: string) {
  const node = document.createElement(tag);
  node.className = name ? 'wa-factory-' + name : '';
  if (label) node.textContent = label;
  return node;
}

function button(action: string, label: string, handler: () => void) {
  const node = element('button', '', label);
  node.type = 'button';
  node.dataset.action = action;
  node.addEventListener('click', handler);
  return node;
}

const origin = WORLD_CONFIG.yard.factoryOrigin;
const target = new Vector3(origin.x + gridWidth / 2, origin.y + 0.7, origin.z + gridHeight / 2);
const eye = new Vector3(1, 3, 1).normalize();
const right = new Vector3(eye.z, 0, -eye.x).normalize();
const up = new Vector3().crossVectors(eye, right);
// Project the eight corners of the whole construction volume in camera-local coordinates.
const corners = [-gridWidth / 2, gridWidth / 2].flatMap((x) =>
  [-gridHeight / 2, gridHeight / 2].flatMap((z) => [-0.7, 1.45].map((y) => {
    const point = new Vector3(x, y, z);
    return { x: point.dot(right), y: point.dot(up), depth: point.dot(eye) };
  }))
);

type Bounds = Pick<DOMRect, 'width' | 'height' | 'left' | 'top'>;

/** Fit the real game scene to the exposed part of the canvas beside the toolbox.
 * Use a dedicated camera so a resize or closing the modal cannot alter the player view. */
export function frameFactoryCamera(camera: PerspectiveCamera, canvas: Bounds, plot: Bounds): void {
  const halfFov = 0.3 * canvas.height / Math.min(plot.width, plot.height);
  const spanX = halfFov * (plot.width / canvas.height) * 0.87;
  const spanY = halfFov * (plot.height / canvas.height) * 0.84;
  const distance = Math.max(...corners.map(({ x, y, depth }) =>
    depth + Math.max(Math.abs(x) / spanX, Math.abs(y) / spanY)
  ));
  camera.fov = MathUtils.radToDeg(2 * Math.atan(halfFov));
  camera.position.copy(target).addScaledVector(eye, distance);
  camera.lookAt(target);
  camera.setViewOffset(
    canvas.width, canvas.height,
    (canvas.width - plot.width) / 2 - (plot.left - canvas.left),
    (canvas.height - plot.height) / 2 - (plot.top - canvas.top),
    canvas.width, canvas.height,
  );
  camera.updateMatrixWorld();
}

export class FactoryEditor {
  private readonly dialog = element('dialog', 'editor');
  private readonly viewport = element('div', 'viewport');
  private readonly advice = element('div', 'advice');
  private readonly count = element('span', 'count');
  private readonly inventory = element('span', 'inventory');
  private readonly direction = element('span', 'direction');
  private readonly coordinate = element('strong', 'coordinate');
  private readonly inspection = element('p', 'inspection');
  private readonly notice = element('p', 'notice');
  private readonly entries = new Map<MachineKind, { button: HTMLButtonElement; cost: HTMLElement }>();
  private readonly modes = {
    place: button('mode-place', '建造', () => this.setMode('place')),
    turn: button('mode-turn', '改向 [T]', () => this.toggle('turn')),
    dismantle: button('mode-dismantle', '拆除 [X]', () => this.toggle('dismantle')),
  };
  private readonly rotateButton = button('rotate', '旋转 90° [R]', () => this.rotatePreview());
  private readonly raycaster = new Raycaster();
  private readonly aim = new Vector2();
  private cell: FactoryCell | null = null;
  private selected: MachineKind = 'drill';
  private rot: RotationStep = 0;
  private mode: Mode = 'place';
  private camera?: PerspectiveCamera;
  private bounds?: DOMRect;
  private press?: { id: number; x: number; y: number };
  private dragged = false;

  constructor(
    private readonly root: HTMLElement,
    private readonly controller: RecoveryController,
    private readonly onReturn: () => void,
  ) {
    this.dialog.setAttribute('aria-labelledby', 'wa-factory-editor-title');
    const header = element('header', 'header');
    const title = element('div', 'header-text');
    const heading = element('h2', '', '工业地块建造');
    heading.id = 'wa-factory-editor-title';
    title.append(element('small', '', 'PRTS / 07　　12 × 12'), heading);
    header.append(title, button('close', '退出建造 [Esc]', () => this.exit()));
    this.viewport.tabIndex = 0;
    this.viewport.setAttribute('role', 'region');
    this.viewport.setAttribute('aria-label', '12 × 12 交互建造地块');
    this.viewport.setAttribute('aria-describedby', 'wa-factory-keys');
    const compass = element('div', 'compass');
    compass.setAttribute('aria-hidden', 'true');
    for (const label of ['西', '北', '南', '东']) compass.append(element('span', '', label));
    this.viewport.append(compass, this.advice);

    const status = element('section', 'status');
    const feedback = element('div', 'feedback');
    feedback.setAttribute('role', 'status');
    feedback.append(this.coordinate, this.inspection, this.notice);
    const hint = element('p', 'keys', '点击或轻触操作 · 方向键选格 · Enter 确认 · 建造时暂停生产');
    hint.id = 'wa-factory-keys';
    status.append(feedback, hint);
    this.dialog.append(header, this.viewport, this.buildPanel(), status);
    root.append(this.dialog);
    this.bindInputs();
    const observer = new ResizeObserver(() => { this.bounds = undefined; });
    observer.observe(this.viewport);
    observer.observe(root);
  }

  private buildPanel() {
    const panel = element('aside', 'panel');
    const stats = element('div', 'stats');
    stats.append(this.count, this.inventory);
    const modes = element('div', 'modes');
    modes.append(...Object.values(this.modes));
    const catalog = element('div', 'catalog');
    catalog.setAttribute('role', 'group');
    catalog.setAttribute('aria-label', '建造设备');
    for (const kind of CATALOG) {
      const def = machines[kind];
      const select = button('select-machine', '', () => {
        this.selected = kind;
        this.setMode('place');
        this.viewport.focus({ preventScroll: true });
      });
      select.dataset.kind = kind;
      const power = element('span', 'power', def.watts ? `${def.watts / 1000} kW` : '无耗电');
      const cost = element('span', 'cost');
      select.append(element('b', '', def.name), power, cost);
      this.entries.set(kind, { button: select, cost });
      catalog.append(select);
    }
    const facing = element('div', 'facing');
    facing.append(this.direction, this.rotateButton);
    const notes = element('footer', 'panel-footer',
      '浅钻 → 破碎 → 洗矿 → 电炉 → 总仓。箭头对准下游，传送带可转弯。水泵、尾料箱与洗矿机直线相距 1–2 格，中间留空。压砖机同理连接尾料箱。');
    panel.append(stats, modes, catalog, facing, notes);
    return panel;
  }

  private bindInputs(): void {
    this.dialog.addEventListener('cancel', (e) => { e.preventDefault(); this.exit(); });
    this.dialog.addEventListener('keydown', (e) => this.onKey(e));
    for (const event of ['keyup', 'pointerdown', 'pointerup', 'pointermove', 'pointercancel',
      'mousedown', 'mouseup', 'mousemove', 'click', 'touchstart', 'touchend', 'wheel']) {
      this.dialog.addEventListener(event, (e) => e.stopPropagation());
    }
    this.dialog.addEventListener('contextmenu', (e) => { e.stopPropagation(); e.preventDefault(); });
    this.viewport.addEventListener('pointerdown', (e) => {
      if (!e.isPrimary || e.button !== 0) return;
      this.press = { x: e.clientX, y: e.clientY, id: e.pointerId };
      this.dragged = false;
    });
    const track = (e: PointerEvent) => {
      if (this.press?.id !== e.pointerId) return;
      if (Math.hypot(e.clientX - this.press.x, e.clientY - this.press.y) > 10) this.dragged = true;
    };
    this.viewport.addEventListener('pointermove', (e) => {
      track(e);
      if (e.isPrimary && e.pointerType !== 'touch') this.point(e.clientX, e.clientY);
    });
    this.viewport.addEventListener('pointerup', (e) => {
      track(e);
      this.press = undefined;
    });
    this.viewport.addEventListener('pointercancel', () => {
      this.press = undefined;
      this.dragged = true;
    });
    this.viewport.addEventListener('pointerleave', (e) => {
      if (e.pointerType === 'mouse') this.setCell(null);
    });
    this.viewport.addEventListener('click', (e) => {
      if (this.dragged || !this.bounds) return;
      this.viewport.focus({ preventScroll: true });
      this.point(e.clientX, e.clientY);
      this.apply();
    });
  }

  public get active(): boolean { return this.dialog.open; }

  public open(): void {
    if (this.active || !this.controller.state.factory?.unlocked) return;
    this.cell = CENTER;
    this.dragged = false;
    this.press = undefined;
    this.bounds = undefined;
    this.controller.factoryYard.setEditorActive(true);
    this.dialog.showModal();
    this.viewport.focus({ preventScroll: true });
    this.setMode('place');
  }

  public close(): void {
    if (!this.active) return;
    this.dialog.close();
    this.controller.factoryYard.setEditorActive(false);
  }

  public frame(camera: PerspectiveCamera): void {
    if (!this.active || (this.bounds && camera === this.camera)) return;
    const canvas = (this.root.querySelector(':scope > canvas') ?? this.root).getBoundingClientRect();
    const plot = this.viewport.getBoundingClientRect();
    if (!canvas.width || !canvas.height || !plot.width || !plot.height) return;
    frameFactoryCamera(camera, canvas, plot);
    this.camera = camera;
    this.bounds = canvas;
  }

  private exit(): void {
    if (!this.active) return;
    this.close();
    this.onReturn();
  }

  private onKey(e: KeyboardEvent): void {
    e.stopPropagation();
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const step = KEYS[e.key];
    if (step) {
      e.preventDefault();
      this.viewport.focus({ preventScroll: true });
      const { gx, gz } = this.cell ?? CENTER;
      this.setCell({
        gx: MathUtils.clamp(gx + step[0], 0, gridWidth - 1),
        gz: MathUtils.clamp(gz + step[1], 0, gridHeight - 1),
      });
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      this.exit();
    } else if (e.code === 'KeyR' || e.code === 'KeyX' || e.code === 'KeyT') {
      e.preventDefault();
      if (e.repeat) return;
      if (e.code === 'KeyR') this.rotatePreview();
      else this.toggle(e.code === 'KeyX' ? 'dismantle' : 'turn');
    } else if (e.target === this.viewport && (e.key === 'Enter' || e.code === 'Space')) {
      e.preventDefault();
      if (!e.repeat) this.apply();
    }
  }

  private point(x: number, y: number): void {
    if (!this.camera || !this.bounds) return;
    const { left, top, width, height } = this.bounds;
    this.aim.set((x - left) * 2 / width - 1, 1 - (y - top) * 2 / height);
    this.raycaster.setFromCamera(this.aim, this.camera);
    this.setCell(this.controller.factoryYard.pickEditorCell(this.raycaster, this.mode !== 'place'));
  }

  private setCell(next: FactoryCell | null): void {
    if (next?.gx === this.cell?.gx && next?.gz === this.cell?.gz) return;
    this.cell = next;
    this.notice.textContent = '';
    this.refreshTarget();
  }

  private setMode(mode: Mode): void {
    this.mode = mode;
    this.notice.textContent = '';
    this.refreshCatalog();
    this.refreshTarget();
  }

  private toggle(mode: Mode): void { this.setMode(this.mode === mode ? 'place' : mode); }

  private rotatePreview(): void {
    if (this.mode !== 'place') return;
    this.rot = rotate(this.rot);
    this.notice.textContent = '';
    this.refreshTarget();
  }

  private refreshCatalog(): void {
    const { factory, bag } = this.controller.state;
    if (!factory) return;
    this.advice.textContent = factoryAdvice(factory);
    this.count.textContent = `格位 ${factory.machines.length} / ${gridWidth * gridHeight}`;
    this.inventory.textContent = `铁锭 ${countInInventory(bag, 'fe')} · 铜锭 ${countInInventory(bag, 'cu')}`;
    this.viewport.dataset.mode = this.mode;
    this.rotateButton.disabled = this.mode !== 'place';
    for (const [mode, node] of Object.entries(this.modes)) {
      node.setAttribute('aria-pressed', String(mode === this.mode));
    }
    for (const [kind, entry] of this.entries) {
      const loans = availableLoanIds(factory, kind).length;
      entry.button.setAttribute('aria-pressed', String(this.mode === 'place' && this.selected === kind));
      entry.cost.textContent = loans ? `可借用 ${loans} 台` : costLabel(kind);
      entry.cost.dataset.loan = String(loans > 0);
    }
  }

  private inspect(factory: FactoryState, { gx, gz }: FactoryCell): Inspection {
    const machine = machineAt(factory, gx, gz);
    const { bag } = this.controller.state;
    if (this.mode !== 'place') {
      if (!machine) return { message: '此格没有设备', conflict: true };
      const def = machines[machine.kind];
      if (this.mode === 'turn') return {
        machine, message: `${def.name} · ${DIRECTIONS[machine.rot]} → ${DIRECTIONS[rotate(machine.rot)]}`,
      };
      if (!machine.loaned && !canAddItems(bag, def.buildCost)) {
        return { machine, message: '背包空间不足，无法退回建造材料', conflict: true };
      }
      const refund = machine.loaned ? '归还借用设备' : '退回' + costLabel(machine.kind);
      return { machine, message: `${def.name} · ${refund} · 存料留在原格` };
    }
    if (machine) return {
      machine, message: `${machines[machine.kind].name} · ${machine.detail} · T 改向 / X 拆除`, conflict: true,
    };
    const def = machines[this.selected];
    const loanId = availableLoanIds(factory, this.selected)[0];
    if (!loanId && !hasItems(bag, def.buildCost)) {
      return { message: '建造材料不足 · 需要 ' + costLabel(this.selected), conflict: true };
    }
    return { loanId, message: def.name + ' · ' + (loanId ? '借用设备' : costLabel(this.selected)) };
  }

  private refreshTarget(): void {
    this.direction.textContent = this.mode === 'place' ? `朝${DIRECTIONS[this.rot]} · ${this.rot}°`
      : this.mode === 'turn' ? '点击转 90°' : '拆机模式';
    const { factory } = this.controller.state;
    const cell = this.cell;
    const yard = this.controller.factoryYard;
    if (!cell || !factory) {
      this.coordinate.textContent = '选择格位';
      this.inspection.textContent = '将光标移入地块，或使用方向键。';
      this.inspection.dataset.conflict = 'false';
      this.viewport.dataset.cell = '';
      yard.setEditorCursor(null);
      return;
    }
    const target = this.inspect(factory, cell);
    const coord = (n: number) => String(n + 1).padStart(2, '0');
    this.coordinate.textContent = `格位 X${coord(cell.gx)}  Z${coord(cell.gz)}`;
    const justApplied = this.notice.textContent && this.notice.dataset.conflict !== 'true';
    this.inspection.textContent = justApplied ? '' : target.message;
    this.inspection.dataset.conflict = String(!justApplied && !!target.conflict);
    this.viewport.dataset.cell = `${cell.gx},${cell.gz}`;
    yard.setEditorCursor({
      ...cell,
      color: target.conflict ? 0xff536c : this.mode === 'dismantle' ? 0xffad64 : 0xffed55,
      kind: this.mode === 'place' && !target.machine ? this.selected : undefined,
      rot: this.mode === 'place' && !target.machine ? this.rot
        : this.mode === 'turn' && target.machine ? rotate(target.machine.rot) : undefined,
      occupied: !!target.machine,
    });
  }

  private apply(): void {
    const { factory, bag } = this.controller.state;
    if (!factory?.unlocked || !this.cell) return;
    const { machine, loanId, conflict } = this.inspect(factory, this.cell);
    if (conflict) {
      this.notice.textContent = '';
      this.refreshTarget();
      return;
    }
    let result: { ok: boolean; error?: string };
    const name = machines[machine?.kind ?? this.selected].name;
    if (this.mode === 'turn' && machine) {
      machine.rot = rotate(machine.rot);
      result = { ok: true };
    } else if (this.mode === 'dismantle' && machine) {
      result = dismantleMachine(factory, machine.id, bag);
    } else {
      result = placeMachine(factory, this.selected, this.cell.gx, this.cell.gz, this.rot, {
        bag, loaned: !!loanId, id: loanId,
      });
    }
    const action = { place: '已建造', turn: '已转向', dismantle: '已拆除' }[this.mode];
    this.notice.textContent = result.ok ? action + name : result.error ?? '操作失败';
    this.notice.dataset.conflict = String(!result.ok);
    if (result.ok) this.controller.commitFactoryEdit();
    this.refreshCatalog();
    this.refreshTarget();
  }
}
