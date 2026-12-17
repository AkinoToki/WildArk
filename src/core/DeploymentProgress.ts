/** Terrain setup and the character request overlap. Only the file transfer
 * has a meaningful percentage. Parsing/binding is a separate, unmetered step. */
export class DeploymentProgress {
  private terrain = false;
  private percent?: number;
  private fallback = false;

  readyTerrain() { this.terrain = true; }
  useFallback() { this.fallback = true; }

  transfer(loaded: number, total: number) {
    if (loaded < 0 || !(total > 0) || !Number.isFinite(loaded + total)) return;
    this.percent = Math.max(this.percent ?? 0, Math.min(100, Math.floor(100 * loaded / total)));
  }

  get status() {
    if (!this.terrain) return { label:'构建高原地形' };
    if (this.fallback) return { label:'接入备用干员' };
    if (this.percent === 100) return { label:'校准骨架与源石场' };
    return { label:'载入干员与骨架', percent:this.percent };
  }
}
