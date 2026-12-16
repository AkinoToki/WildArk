export interface InputSnapshot {
  moveX: number;
  moveZ: number;
  sprint: boolean;
  jumpHeld: boolean;
  jumpPressed: boolean;
  aimHeld: boolean;
  lmbHeld: boolean;
  lmbPressed: boolean;
  lmbReleased: boolean;
  lmbHoldDuration: number;
  mouseDX: number;
  mouseDY: number;
  tabHeld: boolean;
  lockOnPressed: boolean;
  ridePressed: boolean;
  rollPressed: boolean;
  descendHeld: boolean;
  letGoPressed: boolean;
  interactPressed: boolean;
  resetPressed: boolean;
  previewDefeatPressed: boolean;
  toggleHintsPressed: boolean;
  cyclePhasePressed: boolean;
  cycleTimePressed: boolean;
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
  private mouseDX = 0;
  private mouseDY = 0;
  private mmbPressed = false;
  private pointerLocked = false;
  private lockChangedAt = -Infinity;
  private canvas: HTMLElement;

  public onPointerLockChange?: (locked: boolean) => void;
  public onEscapePressed?: () => void;

  constructor(canvas: HTMLElement) {
    this.canvas = canvas;
    this.bindEvents();
  }

  public isPointerLocked(): boolean {
    return this.pointerLocked;
  }

  public requestLock(): void {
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

  private bindEvents(): void {
    window.addEventListener('keydown', (e) => {
      if (['Tab', 'Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
        if (this.pointerLocked || e.code === 'Tab') {
          e.preventDefault();
        }
      }
      if (!this.keysDown.has(e.code)) {
        this.keysPressed.add(e.code);
      }
      this.keysDown.add(e.code);

      if (e.code === 'Escape') {
        this.onEscapePressed?.();
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keysDown.delete(e.code);
    });

    window.addEventListener('blur', () => {
      this.keysDown.clear();
      this.keysPressed.clear();
      this.lmbHeld = false;
      this.rmbHeld = false;
    });

    document.addEventListener('pointerlockchange', () => {
      this.pointerLocked = document.pointerLockElement === this.canvas;
      this.lockChangedAt = performance.now();
      this.mouseDX = this.mouseDY = 0;
      this.onPointerLockChange?.(this.pointerLocked);
    });

    window.addEventListener('mousemove', (e) => {
      if (this.pointerLocked || this.rmbHeld) {
        // Some browsers report the cursor recentering as a large first look delta.
        if (performance.now() - this.lockChangedAt < 90 && Math.hypot(e.movementX, e.movementY) > 100) return;
        this.mouseDX += e.movementX;
        this.mouseDY += e.movementY;
      }
    });

    this.canvas.addEventListener('mousedown', (e) => {
      if (e.button === 0) {
        if (!this.pointerLocked) {
          this.requestLock();
        }
        this.lmbHeld = true;
        this.lmbPressed = true;
        this.lmbHoldTime = 0;
      } else if (e.button === 1) {
        e.preventDefault();
        this.mmbPressed = true;
      } else if (e.button === 2) {
        this.rmbHeld = true;
      }
    });

    window.addEventListener('mouseup', (e) => {
      if (e.button === 0 && this.lmbHeld) {
        this.lmbHeld = false;
        this.lmbReleased = true;
      } else if (e.button === 2) {
        this.rmbHeld = false;
      }
    });

    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  public sample(dt: number): InputSnapshot {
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

    const snap: InputSnapshot = {
      moveX,
      moveZ,
      sprint: this.keysDown.has('ShiftLeft') || this.keysDown.has('ShiftRight'),
      jumpHeld: this.keysDown.has('Space'),
      jumpPressed: this.keysPressed.has('Space'),
      aimHeld: this.rmbHeld,
      lmbHeld: this.lmbHeld,
      lmbPressed: this.lmbPressed,
      lmbReleased: this.lmbReleased,
      lmbHoldDuration: this.lmbHoldTime,
      mouseDX: this.mouseDX,
      mouseDY: this.mouseDY,
      tabHeld: this.keysDown.has('Tab'),
      lockOnPressed: this.keysPressed.has('KeyQ') || this.mmbPressed,
      ridePressed: this.keysPressed.has('KeyR'),
      rollPressed: this.keysPressed.has('KeyV'),
      descendHeld: this.keysDown.has('KeyC'),
      letGoPressed: this.keysPressed.has('KeyC'),
      interactPressed: this.keysPressed.has('KeyF'),
      resetPressed: this.keysPressed.has('Backspace'),
      previewDefeatPressed: this.keysPressed.has('KeyK'),
      toggleHintsPressed: this.keysPressed.has('KeyH'),
      cyclePhasePressed: this.keysPressed.has('KeyE'),
      cycleTimePressed: this.keysPressed.has('KeyT'),
      toggleMutePressed: this.keysPressed.has('KeyM'),
      selectSlot,
    };

    // Reset per-frame edge states
    this.keysPressed.clear();
    this.lmbPressed = false;
    this.lmbReleased = false;
    this.mmbPressed = false;
    this.mouseDX = 0;
    this.mouseDY = 0;

    return snap;
  }
}
