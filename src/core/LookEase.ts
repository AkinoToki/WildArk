const FLICK_PX = 6;
const SETTLE_SECONDS = .05;

/** Classify each DOM event before accumulating it. Two gentle moves in the
 * same frame are still gentle, even when their sum crosses the threshold. */
export class LookEase {
  private x = 0;
  private y = 0;
  private remaining = 0;
  private flick = false;
  private directX = 0;
  private directY = 0;

  clear() {
    this.x = this.y = this.remaining = this.directX = this.directY = 0;
    this.flick = false;
  }

  move(dx: number, dy: number) {
    if (!Number.isFinite(dx) || !Number.isFinite(dy) || (!dx && !dy)) return;
    if (dx*dx + dy*dy >= FLICK_PX*FLICK_PX) {
      this.flick = true;
      this.directX += dx;
      this.directY += dy;
    } else {
      this.x += dx;
      this.y += dy;
      this.remaining = SETTLE_SECONDS;
    }
  }

  sample(dt: number, out: { mouseDX: number; mouseDY: number }) {
    // An opposing slow tail must never reduce a flick. Resume it next frame.
    if (this.flick) {
      out.mouseDX += this.directX;
      out.mouseDY += this.directY;
      this.directX = this.directY = 0;
      this.flick = false;
      return;
    }
    if (this.remaining <= 0 || !Number.isFinite(dt) || dt <= 0) return;
    this.remaining -= dt;
    // Three time constants over 50 ms. Emit the exact remainder on the
    // last sample so a resting camera never receives tiny trailing deltas.
    const t = this.remaining < 1e-9 ? 1 : -Math.expm1(-3 * dt / SETTLE_SECONDS);
    const dx = this.x * t, dy = this.y * t;
    out.mouseDX += dx;
    out.mouseDY += dy;
    this.x -= dx;
    this.y -= dy;
  }
}
