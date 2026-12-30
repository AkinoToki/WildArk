import { afterEach, describe, expect, it, vi } from 'vitest';
import { LookEase } from '../src/core/LookEase';
import { InputManager } from '../src/core/InputManager';

function sample(look: LookEase, dt: number) {
  const out = {mouseDX:0,mouseDY:0};
  look.sample(dt,out);
  return out;
}

describe('LookEase', () => {
  it('smooths individual slow events by elapsed time, even when the frame sum exceeds 6 px', () => {
    for (const steps of [[.02], [.01,.01], [.004,.006,.01]]) {
      const look = new LookEase();
      look.move(4,-2);
      look.move(4,-2);
      const total = {mouseDX:0,mouseDY:0};
      for (const dt of steps) look.sample(dt,total);
      expect(total.mouseDX).toBeCloseTo(8*(1-Math.exp(-1.2)),10);
      expect(total.mouseDY).toBeCloseTo(-total.mouseDX/2,10);
      look.sample(.03,total);
      expect(total).toEqual({mouseDX:8,mouseDY:-4});
      expect(sample(look,.016)).toEqual({mouseDX:0,mouseDY:0});
    }
  });

  it('passes exact-threshold and diagonal flicks immediately, independently of opposing slow input', () => {
    const look = new LookEase();
    look.move(-3,-2);
    const slow = sample(look,.01);
    look.move(6,0);
    look.move(4,5);
    look.move(-1,1);
    expect(sample(look,0)).toEqual({mouseDX:10,mouseDY:5});
    const rest = sample(look,.05);
    expect(slow.mouseDX + rest.mouseDX).toBeCloseTo(-4);
    expect(slow.mouseDY + rest.mouseDY).toBeCloseTo(-1);
  });

  it.each([30,60,90,144])('conserves slow movement and stops within one sample of 50 ms at %i Hz', hz => {
    const look = new LookEase();
    look.move(.5,1);
    const total = sample(look,1/hz);
    expect(total.mouseDY).toBeGreaterThan(0);
    expect(total.mouseDY).toBeLessThan(1);
    for (let i=1;i<Math.ceil(.05*hz);i++) look.sample(1/hz,total);
    expect(total.mouseDX).toBeCloseTo(.5,12);
    expect(total.mouseDY).toBeCloseTo(1,12);
    expect(sample(look,1/hz)).toEqual({mouseDX:0,mouseDY:0});
  });
});

describe('camera mouse event routing', () => {
  afterEach(()=>vi.unstubAllGlobals());
  it.each(['blur','unlock','clear','Tab','Escape'])('clears both a remaining tail and an unsampled flick on %s', action => {
    vi.stubGlobal('window',new EventTarget());
    vi.stubGlobal('document',new EventTarget());
    const canvas = new EventTarget();
    const input = new InputManager(canvas as HTMLElement);
    const lock = (on: boolean) => {
      Object.assign(document,{pointerLockElement:on ? canvas : null});
      document.dispatchEvent(new Event('pointerlockchange'));
    };
    const move = (movementX:number, movementY:number) =>
      window.dispatchEvent(Object.assign(new Event('mousemove'),{movementX,movementY}));
    lock(true);
    move(1,1);
    const frame = input.sample(.01);
    expect(frame.mouseDX).toBeGreaterThan(0);
    expect(frame.mouseDX).toBeLessThan(1);
    move(7,1);
    if (action==='blur') window.dispatchEvent(new Event('blur'));
    else if (action==='unlock') lock(false);
    else if (action==='clear') input.clearHeldInputs();
    else window.dispatchEvent(Object.assign(new Event('keydown'),{code:action}));
    if (action==='Tab') {
      move(2,3);
      window.dispatchEvent(Object.assign(new Event('keyup'),{code:'Tab'}));
    }
    const snap = input.sample(.016);
    if (action==='Tab') expect(snap.tabMotion).toEqual({x:2,y:3});
    expect(snap).toMatchObject({mouseDX:0,mouseDY:0});
    expect(input.sample(.05)).toMatchObject({mouseDX:0,mouseDY:0});
  });
});
