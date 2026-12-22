import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InputManager } from '../src/core/InputManager';
import { defaultGraphics, loadGraphics } from '../src/core/GraphicsSettings';

beforeEach(() => {
  vi.stubGlobal('window',new EventTarget());
  vi.stubGlobal('document',new EventTarget());
});
afterEach(() => vi.unstubAllGlobals());

function setup() {
  const settings = defaultGraphics(false,false);
  const canvas = Object.assign(new EventTarget(),{requestPointerLock:vi.fn()});
  const input = new InputManager(canvas as unknown as HTMLElement, settings);
  const down = (button: number) => canvas.dispatchEvent(Object.assign(new Event('mousedown'),{button}));
  const move = () => window.dispatchEvent(Object.assign(new Event('mousemove'),{movementX:31,movementY:39}));
  return { settings, input, lock:canvas.requestPointerLock, down, move };
}
describe('Service yard pointer preference', () => {
  it('waits for a scene click in the yard but locks immediately for other entries', () => {
    const {input,lock,down} = setup();
    input.enterWorld(true);
    expect(lock).not.toHaveBeenCalled();
    down(0);
    expect(lock).toHaveBeenCalledTimes(1);
    input.enterWorld(false);
    expect(lock).toHaveBeenCalledTimes(2);
  });
  it('honours automatic capture on 07 and a change to free mode before returning from a menu', () => {
    const {input,settings,lock,down} = setup();
    settings.pointer = 'auto';
    input.enterWorld(true);
    expect(lock).toHaveBeenCalledTimes(1);
    settings.pointer = 'free';
    input.requestLock();
    input.enterWorld(false);
    down(0);
    expect(lock).toHaveBeenCalledTimes(1);
    expect(input.sample(.016).lmbPressed).toBe(true);
  });
  it('supports free-cursor aiming and intentional Tab motion without moving the view on hover', () => {
    const {input,settings,down,move} = setup();
    settings.pointer = 'free';
    move();
    expect(input.sample(.016).mouseDX).toBe(0);
    down(2); move();
    expect(input.sample(.016)).toMatchObject({aimHeld:true,mouseDX:31,mouseDY:39});
    input.clearHeldInputs();
    window.dispatchEvent(Object.assign(new Event('keydown'),{code:'Tab'}));
    move();
    expect(input.sample(.016)).toMatchObject({tabMotion:{x:31,y:39},mouseDX:0,mouseDY:0});
  });
  it('keeps the contextual default and all older valid preferences without a pointer field', () => {
    vi.stubGlobal('localStorage',{getItem:()=>JSON.stringify({fov:72,gi:true})});
    expect(loadGraphics(defaultGraphics(false,false))).toMatchObject({pointer:'context',fov:72,gi:true});
  });
});
