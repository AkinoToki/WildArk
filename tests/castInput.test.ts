import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InputManager } from '../src/core/InputManager';

const left = 0, right = 2;
let canvas: EventTarget, input: InputManager;
let now: number;

function down(button: number) {
  canvas.dispatchEvent(Object.assign(new Event('mousedown'), { button }));
}
function up(button: number) {
  window.dispatchEvent(Object.assign(new Event('mouseup'), { button }));
}
function frame(ms = 16) {
  now += ms;
  return input.sample(ms/1000);
}

beforeEach(() => {
  now = 0;
  vi.spyOn(performance,'now').mockImplementation(() => now);
  vi.stubGlobal('window', new EventTarget());
  vi.stubGlobal('document', new EventTarget());
  canvas = new EventTarget();
  input = new InputManager(canvas as HTMLElement);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('Two-button cast input', () => {
  it('ignores delayed pointer recentering on deploy but allows a subsequent turn', () => {
    Object.assign(document,{pointerLockElement:canvas});
    document.dispatchEvent(new Event('pointerlockchange'));
    frame(400);
    window.dispatchEvent(Object.assign(new Event('mousemove'),{movementX:-620,movementY:-400}));
    expect(frame()).toMatchObject({mouseDX:0,mouseDY:0});
    window.dispatchEvent(Object.assign(new Event('mousemove'),{movementX:120,movementY:20}));
    expect(frame()).toMatchObject({mouseDX:120,mouseDY:20});
  });

  it.each([0, 3, 40])('retains the aim of a tap or charge held for %i frames, even when both buttons lift before sampling', n => {
    down(right);
    down(left);
    for (let i = 0; i < n; i++) expect(frame()).toMatchObject({aimHeld:true,lmbHeld:true});
    up(left);
    up(right);
    // Slow rendering after release must not turn a cast into a melee swing.
    expect(frame(200)).toMatchObject({aimHeld:true,lmbReleased:true,lmbHeld:false});
    expect(frame()).toMatchObject({aimHeld:false,lmbReleased:false});
  });

  it('holds aim without adding charge when the right button lifts just before the left', () => {
    down(right);
    down(left);
    frame();
    up(right);
    expect(frame(35)).toMatchObject({aimHeld:true,lmbHeld:false,lmbReleased:false});
    up(left);
    expect(frame(100)).toMatchObject({aimHeld:true,lmbReleased:true});
    down(left);
    up(left);
    expect(frame()).toMatchObject({aimHeld:false,lmbReleased:true});
  });

  it('leaves a cancelled aim and fresh melee attacks unmodified', () => {
    down(right);
    up(right);
    down(left);
    expect(frame()).toMatchObject({aimHeld:false,lmbHeld:true});
    down(right);
    frame();
    up(right);
    expect(frame(150)).toMatchObject({aimHeld:false,lmbHeld:true});
    up(left);
    // The next right-click cannot change the previous release.
    down(right);
    expect(frame()).toMatchObject({aimHeld:false,lmbReleased:true});
    expect(frame()).toMatchObject({aimHeld:true,lmbReleased:false});
  });

  it('discards queued releases, motion and pressed keys if the window loses focus', () => {
    down(right);
    down(left);
    up(left);
    window.dispatchEvent(Object.assign(new Event('keydown'),{code:'KeyW'}));
    window.dispatchEvent(Object.assign(new Event('mousemove'),{movementX:18,movementY:-15}));
    window.dispatchEvent(new Event('blur'));
    expect(frame()).toMatchObject({aimHeld:false,lmbPressed:false,lmbReleased:false,moveZ:0,mouseDX:0,mouseDY:0});
  });

  it('clears a pending cast on pointer unlock, without suppressing the next click', () => {
    Object.assign(document,{pointerLockElement:canvas});
    document.dispatchEvent(new Event('pointerlockchange'));
    down(right);
    down(left);
    up(right);
    Object.assign(document,{pointerLockElement:null});
    document.dispatchEvent(new Event('pointerlockchange'));
    up(left);
    expect(frame()).toMatchObject({aimHeld:false,lmbHeld:false,lmbReleased:false});
    down(left);
    up(left);
    expect(frame()).toMatchObject({aimHeld:false,lmbReleased:true});
  });
});

describe('PRTS overlay controls', () => {
  it('allows a single preview from the FX panel and ignores the former K hotkey', () => {
    window.dispatchEvent(Object.assign(new Event('keydown'),{code:'KeyK'}));
    expect(frame().previewDefeatPressed).toBe(false);
    input.queueDefeatPreview();
    expect(frame().previewDefeatPressed).toBe(true);
    expect(frame().previewDefeatPressed).toBe(false);
  });

  it('ignores key repeat and discards queued actions when entering the codex', () => {
    input.onCodexPressed = vi.fn(() => input.clearHeldInputs());
    window.dispatchEvent(Object.assign(new Event('keydown'),{code:'KeyF'}));
    down(left);
    for (const repeat of [false,true,true]) {
      window.dispatchEvent(Object.assign(new Event('keydown'),{code:'KeyJ',repeat}));
    }
    expect(input.onCodexPressed).toHaveBeenCalledTimes(1);
    expect(frame()).toMatchObject({interactPressed:false,lmbHeld:false,lmbPressed:false});
  });
});
