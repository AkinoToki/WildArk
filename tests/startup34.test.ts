import { describe, expect, it, vi } from 'vitest';
import type { WebGLRenderer } from 'three';
import { FrameSample, Startup } from '../src/core/Startup';

function rig() {
  const canvas = Object.assign(new EventTarget(), { width: 720, height: 405 });
  let lost = false;
  const renderer = {
    domElement: canvas, getContext: () => ({ isContextLost: () => lost }),
    shadowMap: { needsUpdate: false }, info: { memory: { geometries: 44, textures: 16 }, render: { calls: 55 } },
  } as unknown as WebGLRenderer;
  return { canvas, renderer, lose: (value: boolean) => { lost = value; } };
}

describe('startup protection', () => {
  function start() {
    const shell = { begin: vi.fn(), show: vi.fn(), recover: vi.fn(), ready: vi.fn() };
    vi.stubGlobal('window', {waShell: shell});
    vi.stubGlobal('document', {pointerLockElement: null});
    vi.stubGlobal('location', {search: ''});
    const game = rig(), boot = new Startup();
    boot.stage('graphics');
    boot.bind(game.renderer);
    return {shell, boot, ...game};
  }

  it('pauses the actual canvas until Three recovers it, never unblocks a terminal failure', () => {
    try {
      const {canvas, shell, boot, lose, renderer} = start();
      boot.ready(false);
      expect(shell.ready).toHaveBeenCalledWith(false);
      expect(window.waPerformance).toBeUndefined();
      lose(true);
      expect(canvas.dispatchEvent(new Event('webglcontextlost', {cancelable:true}))).toBe(false);
      expect(boot.blocked).toBe(true);
      expect(shell.show).toHaveBeenCalledWith('lost');
      canvas.dispatchEvent(new Event('webglcontextrestored'));
      expect(boot.blocked).toBe(true);
      lose(false);
      canvas.dispatchEvent(new Event('webglcontextrestored'));
      expect(boot.blocked).toBe(false);
      expect(renderer.shadowMap.needsUpdate).toBe(true);
      expect(shell.recover).toHaveBeenCalledTimes(1);
      boot.stage('physics');
      boot.fail();
      expect(shell.show).toHaveBeenLastCalledWith('physics');
      canvas.dispatchEvent(new Event('webglcontextrestored'));
      expect(boot.blocked).toBe(true);
    } finally { vi.unstubAllGlobals(); }
  });

  it('excludes title and transition frames and reports capped time independently', () => {
    const sample = new FrameSample(), {renderer} = rig();
    sample.record(50, .05, .05, true, renderer);
    sample.record(1000, .95, .05, false, renderer);
    sample.record(1016, .016, .016, false, renderer, 102);
    sample.record(1166, .15, .05, false, renderer, 52);
    expect(sample.pulse.frames).toEqual([16,150]);
    expect(sample.pulse.maxAccumulatorMs).toBe(102);
    expect(sample.pulse.clampedMs).toBeCloseTo(100);
    expect(sample.pulse.firstFieldPaintMs).toBe(1016);
    expect(sample.pulse.renderer).toMatchObject({ textures:16, calls:55 });
  });
});
