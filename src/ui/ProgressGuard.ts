import './progressGuard.css';

interface Prompt {
  title: string;
  detail: string;
  confirm: string;
  commit: () => void;
  save?: () => string | undefined;
}

/** No pending decision is persisted. Escape, cancellation and failed writes
 * always keep the live world. Dialogs also pause the main simulation. */
export class ProgressGuard {
  private modal?: HTMLDialogElement;
  private dirty = false;
  private accepted = false;
  get open() { return !!this.modal?.open; }

  begin(activeEncounter: boolean) {
    this.dirty = activeEncounter;
    // Repositioning, spell casts and world interactions can all change a
    // transient scene; looking around or browsing the journal cannot.
    window.addEventListener('keydown', e => {
      if (!e.defaultPrevented && !document.querySelector('dialog[open]') &&
          /^(Key[WASDFRZX]|Space)$/.test(e.code)) this.dirty = true;
    });
    window.addEventListener('mousedown', e => {
      if (e.button === 0 && e.target instanceof HTMLCanvasElement) this.dirty = true;
    });
  }

  consumeReset(requested:boolean) {
    if (this.accepted) {
      this.accepted = this.dirty = false;
      return true;
    }
    if (!requested || this.open) return false;
    if (!this.dirty) return true;
    this.ask({
      title:'重置本局野外？',
      detail:'散件、战斗与当前位置会重置。正式档保留寒湖机关、栈桥、高原信标、谐振核心、东线探索及复苏进度。倒地后可按 N 复归。',
      confirm:'重置野外',
      commit:()=> { this.accepted = true; }
    });
    return false;
  }

  ask(prompt:Prompt) {
    if (this.open) return;
    const dialog = this.modal = document.createElement('dialog');
    dialog.className = 'wa-glass wa-progress-guard';
    dialog.setAttribute('aria-labelledby','wa-guard-label');
    dialog.setAttribute('aria-describedby','wa-guard-detail');
    dialog.innerHTML = `<header><div><small>PRTS　/　PROGRESS</small>
      <h2 id="wa-guard-label"></h2></div></header><p id="wa-guard-detail"></p>
      <div role="alert"></div><footer><button data-guard="cancel" autofocus>取消</button>
      <button data-guard="discard"></button><button data-guard="save">暂存并退出</button></footer>`;
    const action = (id:string) => dialog.querySelector<HTMLButtonElement>(`button[data-guard="${id}"]`)!;
    dialog.querySelector('h2')!.textContent = prompt.title;
    dialog.querySelector('p')!.textContent = prompt.detail;
    action('discard').textContent = prompt.confirm;
    action('save').hidden = !prompt.save;
    const canvas = document.pointerLockElement;
    if (canvas) document.exitPointerLock();
    const finish = (commit:boolean) => {
      dialog.close();
      dialog.remove();
      this.modal = undefined;
      if (commit) prompt.commit();
      if (canvas?.isConnected && !document.querySelector('dialog[open]')) {
        void Promise.resolve(canvas.requestPointerLock()).catch(()=>{});
      }
    };
    action('cancel').onclick = () => finish(false);
    action('discard').onclick = () => finish(true);
    action('save').onclick = () => {
      if (!prompt.save) return;
      const error = prompt.save();
      if (!error) finish(true);
      else dialog.querySelector('[role="alert"]')!.textContent = error;
    };
    dialog.onkeydown = e => e.stopPropagation();
    dialog.oncancel = e => { e.preventDefault(); finish(false); };
    document.body.append(dialog);
    dialog.showModal();
  }
}
export const progressGuard = new ProgressGuard();
