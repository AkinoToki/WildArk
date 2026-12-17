import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InputManager } from '../src/core/InputManager';
import { phaseCandidate } from '../src/ui/PhaseGesture';

let input: InputManager;
let canvas: EventTarget;
const frame = () => input.sample(1/60);
const key = (code:string, type='keydown', repeat=false) =>
  window.dispatchEvent(Object.assign(new Event(type), {code,repeat}));
const move = (movementX:number, movementY:number) =>
  window.dispatchEvent(Object.assign(new Event('mousemove'), {movementX,movementY}));
function lock(on:boolean) {
  Object.assign(document,{pointerLockElement:on ? canvas : null});
  document.dispatchEvent(new Event('pointerlockchange'));
}

beforeEach(() => {
  vi.stubGlobal('document',new EventTarget());
  vi.stubGlobal('window',new EventTarget());
  canvas = new EventTarget();
  input = new InputManager(canvas as HTMLElement);
  lock(true);
});
afterEach(() => vi.unstubAllGlobals());

describe('Tab phase selection', () => {
  it.each([
    [-36,-24,'thermal'], [36,-24,'cryo'], [-36,24,'kinetic'], [36,24,'bio'],
  ] as const)('previews %i,%i and releases %s exactly once', (x,y,phase) => {
    key('Tab');
    move(x/2, y/2);
    expect(phaseCandidate(frame().tabMotion)).toBeUndefined();
    move(x/2, y/2);
    const preview = frame();
    expect(preview.tabHeld).toBe(true);
    expect(phaseCandidate(preview.tabMotion)).toBe(phase);
    key('Tab','keyup');
    const release = frame();
    expect(release.tabHeld).toBe(false);
    expect(phaseCandidate(release.tabMotion)).toBe(phase);
    expect(frame().tabMotion).toBeUndefined();
  });

  it('rejects ambiguous motions, recentring and free-cursor movement', () => {
    key('Tab');
    move(0,56);
    expect(phaseCandidate(frame().tabMotion)).toBeUndefined();
    move(45,0);
    expect(phaseCandidate(frame().tabMotion)).toBe('bio');
    move(-45,-56);
    key('Tab','keyup');
    expect(phaseCandidate(frame().tabMotion)).toBeUndefined();
    lock(false);
    key('Tab');
    move(45,56);
    expect(frame()).toMatchObject({tabHeld:true,tabMotion:undefined});
  });

  it('keeps the final flick and wheel mouse buttons out of gameplay across a slow frame', () => {
    key('Tab');
    frame();
    for (const button of [0,1,2]) canvas.dispatchEvent(Object.assign(new Event('mousedown'),{button}));
    move(-40,29);
    key('Tab','keyup');
    move(7,3);
    for (const button of [0,1,2]) window.dispatchEvent(Object.assign(new Event('mouseup'),{button}));
    expect(frame()).toMatchObject({tabHeld:false, tabMotion:{x:-40,y:29}, mouseDX:7, mouseDY:3,
      lockOnPressed:false, lmbHeld:false, lmbPressed:false, lmbReleased:false, aimHeld:false});
  });

  it.each(['Digit2','KeyE','Backspace'])('gives %s priority through release', code => {
    key('Tab');
    move(53,-26);
    key(code);
    const snap = frame();
    expect(snap.tabMotion).toBeUndefined();
    expect(snap.selectSlot === 2 || snap.cyclePhasePressed || snap.resetPressed).toBe(true);
    move(52,30);
    key('Tab','keyup');
    expect(frame().tabMotion).toBeUndefined();
  });

  it.each(['blur','modal','unlock','Escape','cancel'])('drops the selection on %s', reason => {
    key('Tab');
    move(-32,-32);
    expect(phaseCandidate(frame().tabMotion)).toBe('thermal');
    if (reason === 'blur') window.dispatchEvent(new Event('blur'));
    if (reason === 'modal') input.clearHeldInputs();
    if (reason === 'unlock') lock(false);
    if (reason === 'Escape') key('Escape');
    if (reason === 'cancel') input.cancelWheel();
    key('Tab','keydown',true);
    expect(frame()).toMatchObject({tabHeld:false,tabMotion:undefined});
    key('Tab','keyup');
    expect(frame().tabMotion).toBeUndefined();
  });
});
