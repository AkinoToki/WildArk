import { describe, expect, it } from 'vitest';
import type { InputSnapshot } from '../src/core/InputManager';
import { LakeReveal } from '../src/visuals/LakeReveal';

const idle = {} as InputSnapshot;

describe('Ferry bridge reveal', () => {
  it('starts after the lens flash, adapts to resize and ends after the deck settles', () => {
    const shot = new LakeReveal();
    expect(shot.update(.5,idle,1,1)).toBeUndefined();
    shot.start();
    expect(shot.update(.05,{...idle,interactPressed:true},1,1)).toBeUndefined();
    const view = shot.update(.35,idle,1,1)!;
    expect(view.fov).toBe(70);
    const start = view.position.clone();
    expect(shot.update(2.8,idle,1,16/9)).toBe(view);
    expect(view.fov).toBe(53);
    expect(view.position.z).toBeGreaterThan(start.z);
    expect(shot.update(.65,idle,1,16/9)).toBeUndefined();
  });
  it('respects disabled motion and returns control immediately without restarting', () => {
    const shot = new LakeReveal();
    shot.start();
    expect(shot.update(.5,idle,0,1.7)).toBeUndefined();
    expect(shot.update(.5,idle,1,1.7)).toBeUndefined();
    for (const command of [{moveZ:-1},{mouseDX:1},{resetPressed:true},{aimHeld:true},{interactPressed:true}]) {
      shot.start();
      expect(shot.update(.5,idle,.4,1.7)).toBeDefined();
      expect(shot.update(.01,{...idle,...command},.4,1.7)).toBeUndefined();
      expect(shot.update(.5,idle,.4,1.7)).toBeUndefined();
    }
  });
});
