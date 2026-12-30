import type { GraphicsSettings } from './GraphicsSettings';
import { LookEase } from './LookEase';

// Let the two fingers lift a few frames apart without changing the spell.
const AIM_RELEASE_GRACE_MS = 90;

export interface InputSnapshot {
  /** Optional ground pace for assisted traversal. */
  walkSpeed?: number;
  /** Local standing water, sampled before manual movement only. */
  floorSlip?: number;
  moveX: number;
  moveZ: number;
  sprint: boolean;
  jumpHeld: boolean;
  jumpPressed: boolean;
  aimHeld: boolean;
  /** RMB tap for contextual tools. In free cursor mode a drag only steers. */
  cancelTool?: boolean;
  lmbHeld: boolean;
  lmbPressed: boolean;
  lmbReleased: boolean;
  lmbHoldDuration: number;
  mouseDX: number;
  mouseDY: number;
  tabHeld: boolean;
  /** Wheel displacement, also sampled once on release. */
  tabMotion?: { x: number; y: number };
  lockOnPressed: boolean;
  ridePressed: boolean;
  rollPressed: boolean;
  descendHeld: boolean;
  letGoPressed: boolean;
  interactPressed: boolean;
  /** Capture modifiers at keydown, including a complete tap between two frames. */
  withdrawPressed?: boolean;
  inspectPressed?: boolean;
  lockerStep?: number;
  buildPressed?: boolean;
  atlasPressed?: boolean;
  mineMapPressed?: boolean;
  retryDetailPressed?: boolean;
  mineMapStep?: number;
  mineCluePressed?: boolean;
  inventoryPressed?: boolean;
  freightPressed?: boolean;
  networkPressed?: boolean;
  resetPressed: boolean;
  retryPressed?: boolean;
  operatorPressed?: boolean;
  guidePressed?: boolean;
  watchPressed?: boolean;
  starPressed?: boolean;
  starHeld?: boolean;
  wellPressed?: boolean;
  wellHeld?: boolean;
  wellReleased?: boolean;
  previewDefeatPressed: boolean;
  toggleHintsPressed: boolean;
  cyclePhasePressed: boolean;
  cycleTimePressed: boolean;
  cycleWeatherPressed?: boolean;
  toggleMutePressed: boolean;
  selectSlot: number | null; // 1..4
}

export class InputManager {
  private keysDown = new Set<string>();
  private keysPressed = new Set<string>();
  private lmbHeld = false;
  private lmbPressed = false;
  private lmbReleased = false;
  private lmbHoldTime = 0;
  private rmbHeld = false;
  private cancelTool = false;
  private rightTravel = 0;
  private aimedRelease = false;
  private pairedUntil = -Infinity;
  private readonly look = new LookEase();
  private tabMotion?: InputSnapshot['tabMotion'];
  private mmbPressed = false;
  private pointerLocked = false;
  private firstLockedMove = false;
  private lockChangedAt = -Infinity;
  private canvas: HTMLElement;

  public onPointerLockChange?: (locked: boolean) => void;
  public onEscapePressed?: () => void;
  public onCodexPressed?: () => void;
  private previewQueued = false;
  private wellReleased = false;

  public queueDefeatPreview(): void { this.previewQueued = true; }

  public cancelWheel(): void {
    this.keysDown.delete('Tab');
    this.tabMotion = undefined;
  }

  public clearHeldInputs(): void {
    this.keysDown.clear();
    this.keysPressed.clear();
    this.previewQueued = this.wellReleased = false;
    this.clearMouse();
  }

  constructor(canvas: HTMLElement, private readonly settings: Pick<GraphicsSettings, 'pointer'> = { pointer: 'context' }) {
    this.canvas = canvas;
    this.bindEvents();
  }

  public isPointerLocked(): boolean {
    return this.pointerLocked;
  }

  // The service yard starts at a terminal. Leave the cursor available for
  // planning until the player deliberately clicks into the 3D view.
  public enterWorld(serviceYard: boolean): void {
    if (!serviceYard || this.settings.pointer === 'auto') this.requestLock();
  }

  public requestLock(): void {
    if (this.settings.pointer === 'free') return;
    if (!this.pointerLocked && this.canvas.requestPointerLock) {
      try {
        const res = this.canvas.requestPointerLock() as unknown as Promise<void> | undefined;
        if (res && typeof res.catch === 'function') {
          res.catch(() => {});
        }
      } catch {
        // Ignore browser sandbox rejection
      }
    }
  }

  public exitLock(): void {
    if (document.pointerLockElement && document.exitPointerLock) {
      document.exitPointerLock();
    }
  }

  // An actual Z release commits the preview. Losing focus must only dismiss it.
  private cancelAstraInput(): void {
    for (const key of ['KeyX', 'KeyZ']) {
      this.keysPressed.delete(key);
      this.keysDown.delete(key);
    }
    this.wellReleased = false;
  }

  private clearMouse(): void {
    this.tabMotion = undefined;
    this.lmbHeld = this.lmbPressed = this.lmbReleased = this.aimedRelease = false;
    this.rmbHeld = this.cancelTool = this.mmbPressed = false;
    this.look.clear();
    this.lmbHoldTime = 0;
    this.pairedUntil = -Infinity;
  }

  private bindEvents(): void {
    window.addEventListener('keydown', (e) => {
      if (['ArrowLeft','ArrowRight'].includes(e.code) && (e.ctrlKey || e.altKey || e.metaKey)) return;
      if (['Slash','Digit5','Numpad5','KeyL','KeyK','KeyI','KeyO','KeyU','KeyN','KeyB','KeyX','KeyZ','KeyP'].includes(e.code) && (e.repeat || e.ctrlKey || e.altKey || e.metaKey)) return;
      // Handle the dialog in the keyboard gesture so the browser can restore pointer lock.
      if (e.code === 'KeyJ' && !e.ctrlKey && !e.altKey && !e.metaKey) {
        if (!e.repeat) this.onCodexPressed?.();
        return;
      }
      if (['Tab', 'Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
        if (this.pointerLocked || e.code === 'Tab') {
          e.preventDefault();
        }
      }
      if (e.code === 'Tab') {
        if (e.repeat || this.keysDown.has('Tab')) return;
        this.look.clear();
        if (this.pointerLocked || this.settings.pointer === 'free') this.tabMotion = { x: 0, y: 0 };
      }
      if (!this.keysDown.has(e.code)) {
        if (e.code === 'KeyF' && e.shiftKey) this.keysPressed.add('Withdraw');
        this.keysPressed.add(e.code === 'KeyL' && e.shiftKey ? 'NetworkDesk' : e.code);
      }
      this.keysDown.add(e.code);

      if (e.code === 'Escape') {
        this.look.clear();
        this.cancelWheel();
        this.cancelAstraInput();
        this.onEscapePressed?.();
      }
    });

    window.addEventListener('keyup', (e) => {
      if (e.code === 'KeyZ' && this.keysDown.has(e.code)) this.wellReleased = true;
      this.keysDown.delete(e.code);
    });

    window.addEventListener('blur', () => this.clearHeldInputs());

    document.addEventListener('pointerlockchange', () => {
      this.pointerLocked = document.pointerLockElement === this.canvas;
      this.firstLockedMove = this.pointerLocked;
      if (!this.pointerLocked) {
        this.cancelWheel();
        this.cancelAstraInput();
        this.clearMouse();
      }
      this.lockChangedAt = performance.now();
      this.look.clear();
      this.onPointerLockChange?.(this.pointerLocked);
    });

    window.addEventListener('mousemove', (e) => {
      if (this.pointerLocked || this.rmbHeld || this.tabMotion && this.keysDown.has('Tab')) {
        // A slow first frame (e.g. shader compilation) can delay the recenter event.
        const settling = this.pointerLocked && (this.firstLockedMove || performance.now() - this.lockChangedAt < 90);
        this.firstLockedMove = false;
        if (settling && Math.hypot(e.movementX, e.movementY) > 100) return;
        // Keep wheel movement out of look deltas even when Tab goes up
        // before the next frame. A bounded cursor makes reversal practical.
        if (this.keysDown.has('Tab')) {
          if (this.tabMotion) {
            const x = this.tabMotion.x + e.movementX, y = this.tabMotion.y + e.movementY;
            const scale = Math.max(1, Math.hypot(x, y) / 80);
            this.tabMotion.x = x / scale;
            this.tabMotion.y = y / scale;
          }
          return;
        }
        if(this.rmbHeld)this.rightTravel+=Math.hypot(e.movementX,e.movementY);
        this.look.move(e.movementX, e.movementY);
      }
    });

    this.canvas.addEventListener('mousedown', (e) => {
      if (this.keysDown.has('Tab')) { e.preventDefault(); return; }
      if (e.button === 0) {
        if (!this.pointerLocked) {
          this.requestLock();
        }
        this.lmbHeld = true;
        this.lmbPressed = true;
        this.lmbHoldTime = 0;
        this.pairedUntil = -Infinity;
      } else if (e.button === 1) {
        e.preventDefault();
        this.mmbPressed = true;
      } else if (e.button === 2) {
        this.rmbHeld = true;
        this.rightTravel = 0;
        if(this.pointerLocked)this.cancelTool=true;
      }
    });

    window.addEventListener('mouseup', (e) => {
      if (e.button === 0 && this.lmbHeld) {
        // Capture the modifier now. Both releases may precede the next frame.
        this.aimedRelease = this.rmbHeld || performance.now() <= this.pairedUntil;
        this.pairedUntil = -Infinity;
        this.lmbHeld = false;
        this.lmbReleased = !this.keysDown.has('Tab');
      } else if (e.button === 2) {
        if (this.rmbHeld && !this.pointerLocked && this.rightTravel<6)this.cancelTool=true;
        if (this.rmbHeld && this.lmbHeld) this.pairedUntil = performance.now() + AIM_RELEASE_GRACE_MS;
        this.rmbHeld = false;
      }
    });

    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  public sample(dt: number): InputSnapshot {
    // Hold the current aim and charge while waiting for the other button.
    // A near-full T1 must not drift into T2 just because RMB lifted first.
    const waiting = this.lmbHeld && !this.rmbHeld && performance.now() <= this.pairedUntil;
    if (this.lmbHeld) {
      this.lmbHoldTime += dt;
    }

    const moveX =
      (this.keysDown.has('KeyD') ? 1 : 0) - (this.keysDown.has('KeyA') ? 1 : 0);
    const moveZ =
      (this.keysDown.has('KeyS') ? 1 : 0) - (this.keysDown.has('KeyW') ? 1 : 0);

    let selectSlot: number | null = null;
    if (this.keysPressed.has('Digit1')) selectSlot = 1;
    else if (this.keysPressed.has('Digit2')) selectSlot = 2;
    else if (this.keysPressed.has('Digit3')) selectSlot = 3;
    else if (this.keysPressed.has('Digit4')) selectSlot = 4;

    // Keyboard choices win until the next fresh Tab press.
    if (selectSlot || this.keysPressed.has('KeyE') || this.keysPressed.has('Backspace')) this.tabMotion = undefined;
    const snap: InputSnapshot = {
      moveX,
      moveZ,
      sprint: this.keysDown.has('ShiftLeft') || this.keysDown.has('ShiftRight'),
      jumpHeld: this.keysDown.has('Space'),
      jumpPressed: this.keysPressed.has('Space'),
      cancelTool: this.cancelTool,
      aimHeld: this.lmbReleased ? this.aimedRelease : this.rmbHeld || waiting,
      lmbHeld: this.lmbHeld && !waiting,
      lmbPressed: this.lmbPressed,
      lmbReleased: this.lmbReleased,
      lmbHoldDuration: this.lmbHoldTime,
      mouseDX: 0,
      mouseDY: 0,
      tabHeld: this.keysDown.has('Tab'),
      tabMotion: this.tabMotion && { ...this.tabMotion },
      lockOnPressed: this.keysPressed.has('KeyQ') || this.mmbPressed,
      ridePressed: this.keysPressed.has('KeyR'),
      rollPressed: this.keysPressed.has('KeyV'),
      descendHeld: this.keysDown.has('KeyC'),
      letGoPressed: this.keysPressed.has('KeyC'),
      interactPressed: this.keysPressed.has('KeyF'),
      withdrawPressed: this.keysPressed.has('Withdraw'),
      inspectPressed: this.keysPressed.has('Slash'),
      lockerStep: Number(this.keysPressed.has('ArrowUp'))-Number(this.keysPressed.has('ArrowDown')),
      buildPressed: this.keysPressed.has('KeyI'),
      freightPressed: this.keysPressed.has('KeyL'),
      networkPressed: this.keysPressed.has('NetworkDesk'),
      inventoryPressed: this.keysPressed.has('KeyK'),
      atlasPressed: this.keysPressed.has('KeyO'),
      retryDetailPressed: this.keysPressed.has('Digit6') || this.keysPressed.has('Numpad6'),
      mineMapPressed: this.keysPressed.has('Digit5') || this.keysPressed.has('Numpad5'),
      mineMapStep: Number(this.keysPressed.has('ArrowRight'))-Number(this.keysPressed.has('ArrowLeft')),
      mineCluePressed: this.keysPressed.has('Space'),
      resetPressed: this.keysPressed.has('Backspace'),
      retryPressed: this.keysPressed.has('KeyN'),
      guidePressed: this.keysPressed.has('KeyU'),
      operatorPressed: this.keysPressed.has('KeyB'),
      watchPressed: this.keysPressed.has('KeyP'),
      starPressed: this.keysPressed.has('KeyX'),
      starHeld: this.keysDown.has('KeyX'),
      wellPressed: this.keysPressed.has('KeyZ'),
      wellHeld: this.keysDown.has('KeyZ'),
      wellReleased: this.wellReleased,
      previewDefeatPressed: this.previewQueued,
      toggleHintsPressed: this.keysPressed.has('KeyH'),
      cyclePhasePressed: this.keysPressed.has('KeyE'),
      cycleTimePressed: this.keysPressed.has('KeyT'),
      cycleWeatherPressed: this.keysPressed.has('KeyY'),
      toggleMutePressed: this.keysPressed.has('KeyM'),
      selectSlot,
    };

    // Reset per-frame edge states
    this.cancelTool=false;
    if (!snap.tabHeld) this.tabMotion = undefined;
    this.previewQueued = this.wellReleased = false;
    this.keysPressed.clear();
    this.lmbPressed = false;
    this.lmbReleased = false;
    this.mmbPressed = false;
    this.look.sample(dt, snap);

    return snap;
  }
}
