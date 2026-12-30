import { saveGraphics, type GraphicsSettings } from '../core/GraphicsSettings';
import './graphics.css';

const quality = '<option value="1">精细</option><option value="0">轻量</option>';

export function graphicsHint(key: keyof GraphicsSettings, s: GraphicsSettings) {
  switch (key) {
    case 'pixels': return '角色与近景道具分层绘制。俯瞰档抬高户外视角，瞄准时回到肩后。像素画风保留 GI+ 倒影，以描边代替柔光。';
    case 'resolution': return s.resolution === 'auto'
      ? `按帧耗时自动调整渲染像素比（DPR），目标为 ${s.fps === 30 ? 30 : 60} FPS。界面清晰度保持不变。`
      : s.resolution === 'native' ? '原生分辨率跟随屏幕像素密度。' : '固定渲染高度，宽度随窗口比例变化。';
    case 'fps': return s.fps ? `帧率上限为 ${s.fps} FPS，实际帧率取决于设备。` : '帧率跟随设备性能和屏幕刷新率。';
    case 'gi': return 'GI+ 增加湖面倒影、体积光与柔光，显卡负载较高。';
    case 'high': return '轻量档减少粒子与草地风场细节，保留战斗提示。';
    case 'clouds': return '精细档增加云层采样，呈现日晕与月华。';
    case 'motion': return '降低冲刺时的视角变化、边缘动感与受击震动。';
    case 'fov': return '广角可看到更多两侧景物，观景模式保留固定构图。';
    case 'pointer': return s.pointer === 'context' ? '07 检修院点击场景后锁定鼠标，其他入口自动锁定。'
      : s.pointer === 'free' ? '不锁定指针。按住右键瞄准转向，按住 Tab 移动鼠标选相。' : '进入世界自动锁定视角，按 Esc 释放鼠标。';
    case 'steady': return '防抖会减弱攀爬和过坡时的镜头起伏。';
  }
}

/** Both entry points share one set of values. Game F is reserved for interactions. */
export class GraphicsPanel {
  private readonly panel = document.createElement('dialog');
  private readonly meter = document.createElement('output');
  private readonly trigger: HTMLButtonElement;
  private readonly pixels: HTMLButtonElement;
  private readonly gi: HTMLButtonElement;
  private readonly selects: HTMLSelectElement[];
  private fullscreenButtons: HTMLButtonElement[];
  onToggle?: (open: boolean) => void;
  get open() { return this.panel.open; }

  constructor(root: HTMLElement, private readonly settings: GraphicsSettings, defaults: GraphicsSettings,
              private readonly isTitle: () => boolean, apply: () => void, supportsGi: boolean, preferredPixels = settings.pixels) {
    const { panel, meter } = this;
    this.trigger = root.querySelector('#wa-fx')!;
    this.pixels = root.querySelector('#wa-pixels')!;
    this.gi = root.querySelector('#wa-gi-btn')!;
    panel.id = 'wa-fx-panel';
    panel.className = 'wa-glass';
    panel.setAttribute('aria-labelledby','wa-graphics-label');
    panel.innerHTML = `
      <header><div><small>PRTS / GRAPHICS</small><h2 id="wa-graphics-label">画质设置</h2></div>
        <button type="button" data-close aria-label="关闭画质设置" autofocus>×</button></header>
      <section class="wa-camera"><h3><small>01 / DISPLAY</small>显示</h3>
        <label>画面风格<select data-key="pixels" id="wa-pixel-mode">
          <option value="off">原画</option><option value="fine">堆叠 · 精细</option>
          <option value="bold">堆叠 · 粗粒</option><option value="table">堆叠 · 俯瞰（默认）</option>
        </select></label>
        <label>渲染分辨率<select data-key="resolution" id="wa-resolution">
          <option value="auto">自动 · 目标 60 FPS</option><option value="720">720p</option>
          <option value="1080">1080p</option><option value="native">原生分辨率</option>
        </select></label>
        <label>帧率上限<select data-key="fps" id="wa-fps">
          ${[30,60,90,120].map(n => `<option value="${n}">${n} FPS</option>`).join('')}<option value="0">不限</option>
        </select></label>
        <div>显示模式<button type="button" data-fullscreen></button></div>
      </section>
      <section><h3><small>02 / LIGHT</small>光影</h3>
        <label>GI+ 环境反射<select data-key="gi" id="wa-gi"><option value="0">关闭</option><option value="1">开启</option></select></label>
        <label>特效密度<select data-key="high" id="wa-density">${quality}</select></label>
        <label>云层细节<select data-key="clouds" id="wa-cloud-detail">${quality}</select></label>
      </section>
      <section class="wa-camera"><h3><small>03 / CAMERA</small>镜头</h3>
        <label>鼠标模式<select data-key="pointer" id="wa-pointer">
          <option value="context">随场景</option><option value="auto">自动锁定</option><option value="free">自由鼠标</option></select></label>
        <label>速度与震动<select data-key="motion" id="wa-motion">
          <option value="1">标准</option><option value="0.5">轻微</option><option value="0">关闭</option>
        </select></label>
        <label>视野角度<select data-key="fov" id="wa-fov">
          <option value="60">标准 · 60°</option><option value="72">广角 · 72°</option></select></label>
        <label>攀爬与坡地防抖<select data-key="steady" id="wa-steady">
          <option value="0">关闭</option><option value="1">开启</option></select></label>
      </section>
      <aside role="status"></aside>
      <footer><button data-reset>恢复默认</button><button data-close>完成</button></footer>`;
    panel.querySelector('header div')!.after(meter);
    meter.setAttribute('aria-label','实际渲染分辨率');
    const reset = panel.querySelector<HTMLButtonElement>('[data-reset]')!;
    reset.after(root.querySelector('#wa-preview-defeat')!);
    root.append(panel);
    this.selects = Array.from(panel.querySelectorAll('select'));
    if (!supportsGi) {
      this.gi.disabled = true;
      const gi = panel.querySelector<HTMLSelectElement>('#wa-gi')!;
      gi.disabled = true;
      gi.options[0].text = this.gi.title = '设备不支持 HDR';
    }
    const note = panel.querySelector('aside')!;
    const describe = (key: keyof GraphicsSettings) => {
      note.textContent = graphicsHint(key, settings);
    };
    describe('resolution');
    panel.onclose = () => describe('resolution');
    const commit = (styleChanged=false) => {
      // A manual style choice supersedes the preview link on subsequent reloads.
      if (styleChanged && (location.hash==='#stack' || location.hash==='#original')) {
        try { history.replaceState(history.state, '', location.href.split('#')[0]); } catch { /* file:// */ }
      }
      apply();
      if (styleChanged) preferredPixels=settings.pixels;
      saveGraphics({ ...settings, pixels:preferredPixels });
      this.sync();
    };
    let last: Exclude<GraphicsSettings['pixels'],'off'> = settings.pixels==='off'?'table':settings.pixels;
    this.pixels.onclick = () => {
      if(settings.pixels==='off') settings.pixels=last;
      else {last=settings.pixels;settings.pixels='off';}
      commit(true);
    };
    this.gi.onclick = () => { settings.gi = !settings.gi; commit(); };
    reset.onclick = () => { Object.assign(settings, defaults); last='table'; commit(true); describe('resolution'); };
    for (const select of this.selects) {
      const key = select.dataset.key as keyof GraphicsSettings;
      select.onfocus = select.onpointerenter = () => describe(key);
      select.onchange = () => {
        const current = settings[key];
        Object.assign(settings, { [key]: typeof current === 'boolean' ? select.value === '1'
          : typeof current === 'number' ? Number(select.value) : select.value });
        if (key==='pixels' && settings.pixels!=='off') last=settings.pixels;
        commit(key==='pixels');
        describe(key);
      };
    }

    this.fullscreenButtons = Array.from(root.querySelectorAll('[data-fullscreen]'));
    for (const button of this.fullscreenButtons) button.onclick = () => this.fullscreen();
    document.addEventListener('fullscreenchange', () => this.sync());
    this.trigger.onclick = () => this.toggle();
    panel.querySelectorAll<HTMLButtonElement>('[data-close]').forEach(b => b.onclick = () => this.close());
    panel.oncancel = e => { e.preventDefault(); this.close(); };
    panel.onclick = e => {
      if (e.target === panel && !panel.matches(':hover')) this.close();
    };
    document.addEventListener('keydown', e => {
      if (this.open) e.stopPropagation();
      else if (root.querySelector('dialog[open]')) return;
      if (e.isComposing || e.altKey || e.ctrlKey || e.metaKey) return;
      const fullscreen = e.code === 'KeyF' && (this.open || this.isTitle());
      if (!fullscreen && e.code !== 'KeyG' && !(this.open && e.code === 'Escape')) return;
      e.preventDefault();
      e.stopPropagation();
      if (!e.repeat) fullscreen ? this.fullscreen() : this.toggle();
    }, true);
    this.sync();
  }

  private sync() {
    const { settings, gi } = this;
    this.pixels.classList.toggle('active',settings.pixels!=='off');
    this.pixels.setAttribute('aria-pressed',String(settings.pixels!=='off'));
    const style={off:'原画',table:'堆叠 · 俯瞰',fine:'堆叠 · 精细',bold:'堆叠 · 粗粒'}[settings.pixels];
    this.pixels.title=style+' · '+(settings.pixels==='off'?'切换堆叠像素':'切回原画')+' · G 调整风格';
    gi.classList.toggle('active', settings.gi);
    gi.setAttribute('aria-pressed', String(settings.gi));
    for (const select of this.selects) {
      const value = settings[select.dataset.key as keyof GraphicsSettings];
      select.value = String(typeof value === 'boolean' ? Number(value) : value);
    }
    this.panel.querySelector<HTMLOptionElement>('[value="auto"]')!.text =
      `自动 · 目标 ${settings.fps === 30 ? 30 : 60} FPS`;
    for (const b of this.fullscreenButtons) {
      b.disabled = !document.fullscreenEnabled;
      b.textContent = b.disabled ? '不支持全屏' : document.fullscreenElement ? '退出全屏  F' : '全屏  F';
    }
  }

  private async fullscreen() {
    if (!document.fullscreenEnabled) return;
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {
      for (const b of this.fullscreenButtons) b.textContent = '无法全屏 · 重试';
    }
  }

  private toggle() {
    const open = !this.open;
    if (open) this.panel.showModal();
    else this.panel.close();
    this.trigger.setAttribute('aria-expanded',String(open));
    this.trigger.classList.toggle('active',open);
    this.onToggle?.(open);
  }

  close() { if (this.open) this.toggle(); }

  measure(canvas: HTMLCanvasElement, dpr: number) {
    const scale = this.settings.resolution === 'auto' ? ` · ${dpr.toFixed(2)}×` : '';
    const value = `${canvas.width} × ${canvas.height} PX${scale}`;
    if (this.meter.value !== value) this.meter.value = value;
  }
}
