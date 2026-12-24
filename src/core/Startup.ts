import type { WebGLRenderer } from 'three';

type Stage = 'graphics' | 'physics' | 'world';
type Fault = Stage | 'lost';
type Pulse = {
  deployMs?: number;
  enteredMs?: number;
  firstFieldPaintMs?: number;
  frames: number[];
  clampedMs: number;
  maxAccumulatorMs?: number;
  renderer?: { geometries: number; textures: number; calls: number; width: number; height: number };
};

declare global {
  interface Window {
    // Installed by the HTML shell so even the failure of this module is visible.
    waShell: { show(code: Fault): void; recover(): void; ready(fullModel: boolean): void; begin(): void };
    waPerformance?: Pulse;
  }
}

/** Optional local measurement. No collection, storage or transmission in a normal game. */
export class FrameSample {
  readonly pulse: Pulse = {frames: [], clampedMs: 0};

  record(now: number, elapsed: number, dt: number, title: boolean, renderer: WebGLRenderer, debtMs?: number) {
    const p = this.pulse;
    if (title || p.frames.length >= 18000) return;
    // A frame callback follows the prior paint. Exclude the title transition
    // and loading from the distribution and report time to game separately.
    if (p.enteredMs == null) { p.enteredMs = now; return; }
    if (debtMs !== undefined) p.maxAccumulatorMs = Math.max(p.maxAccumulatorMs ?? 0, debtMs);
    p.firstFieldPaintMs ??= now;
    p.frames.push(elapsed * 1000);
    p.clampedMs += Math.max(0, (elapsed - dt) * 1000);
    const { geometries, textures } = renderer.info.memory;
    const { width, height } = renderer.domElement;
    p.renderer = { geometries, textures, calls: renderer.info.render.calls, width, height };
  }
}

export class Startup {
  private step: Stage = 'graphics';
  private failed = false;
  private lost = false;
  private renderer?: WebGLRenderer;
  private probe?: FrameSample;

  get blocked() { return this.lost || this.failed; }
  stage(stage: Stage) {
    this.step = stage;
    if (stage === 'graphics') window.waShell.begin();
  }

  bind(renderer: WebGLRenderer) {
    this.renderer = renderer;
    this.step = 'world';
    if (new URLSearchParams(location.search).get('baseline') === '1') {
      this.probe = new FrameSample();
      window.waPerformance = this.probe.pulse;
    }

    renderer.domElement.addEventListener('webglcontextlost', event => {
      event.preventDefault(); // allow the browser to restore the original canvas
      if (this.failed) return;
      this.lost = true;
      if (document.pointerLockElement) document.exitPointerLock();
      window.waShell.show('lost');
    });
    // Three.js registered its own listener first, on this same canvas.
    renderer.domElement.addEventListener('webglcontextrestored', () => {
      if (!this.lost || this.failed || renderer.getContext().isContextLost()) return;
      this.lost = false;
      renderer.shadowMap.needsUpdate = true;
      window.waShell.recover();
    });
  }

  sample(now: number, elapsed: number, dt: number, title: boolean, debtMs?: number) {
    if (this.probe && this.renderer) this.probe.record(now, elapsed, dt, title, this.renderer, debtMs);
  }

  ready(fullModel: boolean) {
    if (this.probe) this.probe.pulse.deployMs = performance.now();
    window.waShell.ready(fullModel);
  }

  fail() {
    this.failed = true;
    window.waShell.show(this.step);
  }
}

export const startup = new Startup();
