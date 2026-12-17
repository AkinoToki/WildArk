import { describe, it, expect, vi } from 'vitest';
import { ActionTimeline, track } from '../src/combat/ActionTimeline';
import { AstraBrain, flareRelease } from '../src/combat/AstraBrain';
import type { SandboxEntityState } from '../src/arts/types';

const state = { hp: 900, traits: new Set(['CombatUnit']) } as SandboxEntityState;
const player = { x: 0, y: .2, z: 6 };
describe('frame events', () => {
  it('sweeps short and overlapping cues, reports every pulse and closes before opening at a seam', () => {
    const seen: string[] = [];
    const clock = new ActionTimeline({
      onStart: cue => seen.push('+' + cue),
      onEnd: cue => seen.push('-' + cue),
      onPulse: cue => seen.push(cue),
    });
    clock.play(track(12, [
      ['sfx',0,-1], ['vfx',2,4], ['vfx',3,5], ['sfx',4], ['sfx',3], ['recover',5,12],
    ]));
    expect(clock.fired('sfx')).toBe(true);
    clock.advance(5/30);
    expect(seen).toEqual(['sfx','+vfx','sfx','sfx','-vfx','+recover']);
    expect(clock.has('vfx')).toBe(false);
    expect(clock.has('recover')).toBe(true);
    clock.advance(1);
    expect(clock.fired('sfx')).toBe(false);
    expect(seen.at(-1)).toBe('-recover');
    expect(clock.progress).toBe(1);
  });

  it('closes all windows once, even when interrupted by the first pulse in a long tick', () => {
    const end = vi.fn();
    const clock = new ActionTimeline({ onEnd: end, onPulse: (_, token) => clock.clearWindows(token) });
    const previous = clock.play(track(15,[['hitbox',0,8],['sfx',3],['release',4]]));
    clock.advance(1);
    expect(clock.playing).toBe(false);
    expect(clock.fired('release')).toBe(false);
    expect(end).toHaveBeenCalledExactlyOnceWith('hitbox',previous);
    const next = clock.play(track(9,[['telegraph',0,9]]));
    clock.clearWindows(previous);
    clock.advance(1,previous);
    expect(next).toBeGreaterThan(previous);
    expect(clock.has('telegraph')).toBe(true);
    expect(clock.progress).toBe(0);
  });

  it.each([.85, 1, 1.35])('locks both yaw and aim at frame 45 at %sx, and fires at 49.5', speed => {
    const brain = new AstraBrain(0,0);
    brain.update(.75,state,player,true,speed);
    brain.update(1.5/speed,state,player,true,speed);
    expect(brain.locked).toBe(true);
    expect(brain.fired).toBe(false);
    const moved = {x:6,y:3,z:0};
    brain.update(.15/speed,state,moved,true,speed);
    expect(brain.flareTime).toBeCloseTo(flareRelease,10);
    expect(brain.fired).toBe(true);
    expect(brain.telegraph).toBe(false);
    expect(brain.yaw).toBe(0);
    expect(brain.aim).toEqual(player);
    brain.update(.25/speed,state,moved,true,speed);
    expect(brain.locked).toBe(false);
    expect(brain.fired).toBe(false);
    brain.update(.01,state,moved,true,speed);
    expect(brain.yaw).toBeCloseTo(Math.PI/2);
  });
});
