import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  defaultGraphics, FramePacer, loadGraphics, RenderScale, saveGraphics, type GraphicsSettings,
} from '../src/core/GraphicsSettings';

describe('graphics preferences', () => {
  afterEach(() => { vi.unstubAllGlobals(); });

  it('keeps GI opt-in, independently choosing light FX and reduced motion defaults', () => {
    expect(defaultGraphics(false, false)).toEqual({
      pixels: 'table', resolution: 'auto', fps: 0, gi: false, high: true, clouds: true,
      motion: 1, fov: 60, steady: false, pointer: 'context',
    });
    expect(defaultGraphics(true, true)).toMatchObject({ pixels: 'table', high: false, clouds: true, motion: 0 });
    expect(defaultGraphics(false, true)).toMatchObject({ high: true, motion: 0 });
  });

  it('round-trips valid settings and recovers individually from unknown or malformed values', () => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: store.get.bind(store), setItem: store.set.bind(store) });
    const defaults = defaultGraphics(false, false);
    const changed: GraphicsSettings = {
      pixels: 'off', resolution: '1080', fps: 90, gi: true, high: false, clouds: false, motion: .5, fov: 72, steady: true, pointer: 'free',
    };
    saveGraphics(changed);
    expect(loadGraphics(defaults)).toEqual(changed);
    const [key] = store.keys();
    store.set(key, JSON.stringify({ ...changed, resolution: 720, fps: '30', gi: 1, pointer: 'unknown', fov: 100, extra: 'unrelated' }));
    expect(loadGraphics(defaults)).toEqual({ ...defaults, pixels: 'off', high: false, clouds: false, motion: .5, steady: true });
    expect(defaults).toEqual(defaultGraphics(false, false));
    for (const raw of ['{', 'null', '[]', '"auto"']) {
      store.set(key, raw);
      expect(loadGraphics(defaults)).toEqual(defaults);
    }
  });

  it('keeps in-memory choices usable without local storage', () => {
    const denied = () => { throw new Error('denied'); };
    vi.stubGlobal('localStorage', { getItem: denied, setItem: denied });
    const defaults = defaultGraphics(true, true);
    expect(loadGraphics(defaults)).toEqual(defaults);
    expect(() => saveGraphics(defaults)).not.toThrow();
  });
});

describe('rAF pacing', () => {
  it('carries fractional refresh across frames without drift or exceeding the display rate', () => {
    const pacer = new FramePacer();
    for (const hz of [60, 75, 90, 120, 144, 165, 240]) {
      for (const cap of [0, 30, 60, 90, 120] as const) {
        pacer.reset();
        const rendered: number[] = [];
        for (let i=0; i<hz*10; i++) if (pacer.accept(i*1000/hz,cap)) rendered.push(i);
        const rate = Math.min(cap || hz,hz);
        expect(rendered).toHaveLength(rate*10);
        const gaps = rendered.slice(1).map((i,j) => i-rendered[j]);
        expect(Math.min(...gaps)).toBeGreaterThanOrEqual(Math.floor(hz/rate));
        expect(Math.max(...gaps)).toBeLessThanOrEqual(Math.ceil(hz/rate));
      }
    }
  });

  it('drops missed intervals and starts a fresh schedule when the cap changes', () => {
    const p = new FramePacer();
    expect(p.accept(0,30)).toBe(true);
    expect(p.accept(8,30)).toBe(false);
    expect(p.accept(16,60)).toBe(true);
    expect(p.accept(20,60)).toBe(false);
    expect(p.accept(60014,60)).toBe(true);
    expect(p.accept(60017,60)).toBe(false);
    expect(p.accept(60031,60)).toBe(true);
    expect(p.accept(60032,0)).toBe(true);
    expect(p.accept(60033,60)).toBe(true);
    p.reset();
    expect(p.accept(60034,60)).toBe(true);
  });
});

describe('drawing buffer budget', () => {
  it('honors real target heights, native DPR and GPU caps without changing CSS aspect', () => {
    const scale = new RenderScale();
    for (const mode of ['720', '1080'] as const) {
      for (const height of [571,720,1070,1080,1440]) {
        const ratio = scale.resize(mode, 1920, height, 2, 8192);
        expect(Math.floor(ratio*height)).toBe(Number(mode));
        expect(ratio*1920).toBeCloseTo(1920*Number(mode)/height,8);
      }
    }
    expect(scale.resize('native',1280,720,2,4096)).toBe(2);
    expect(scale.resize('native',2500,1440,2,4096)*2500).toBeCloseTo(4096);
    expect(scale.resize('1080',3840,720,1,4096)*3840).toBeCloseTo(4096);
    for (let i=0; i<180; i++) expect(scale.sample(.04,60)).toBeUndefined();
  });

  it('smooths frame load, rejects isolated stalls and holds the dead band', () => {
    const scale = new RenderScale();
    expect(scale.resize('auto',1280,720,2,4096)).toBe(1.5);
    expect(scale.maxDpr).toBe(1.5);
    for (let i=0; i<300; i++) expect(scale.sample(i%60 ? 1/60 : .14,0)).toBeUndefined();
    for (const invalid of [0,-1,.8,Number.NaN]) expect(scale.sample(invalid,0)).toBeUndefined();
    const changes = Array.from({length:24},()=>scale.sample(.03,0)).filter(v=>v!==undefined);
    expect(changes).toEqual([1.45]);
    for (let i=0; i<180; i++) expect(scale.sample(.019,0)).toBeUndefined();
    const recovery = Array.from({length:120},()=>scale.sample(.015,0)).filter(v=>v!==undefined);
    expect(recovery).toHaveLength(1);
    expect(recovery[0]).toBeCloseTo(1.475);
  });

  it('rate-limits Auto in both directions and stays within [0.75, maxDpr]', () => {
    const scale = new RenderScale();
    let ratio = scale.resize('auto',1920,1080,2,8192);
    expect(scale.maxDpr).toBeCloseTo(Math.sqrt(2_400_000/(1920*1080)));
    for (const dt of [.04,1/60]) {
      let elapsed = 0;
      for (let i=0; i<1400; i++) {
        elapsed += dt;
        const next = scale.sample(dt,60);
        if (next === undefined) continue;
        expect(next).toBeGreaterThanOrEqual(.75);
        expect(next).toBeLessThanOrEqual(scale.maxDpr);
        expect(elapsed).toBeGreaterThanOrEqual(dt===.04 ? .45 : 1.24);
        expect(Math.sign(next-ratio)).toBe(dt===.04 ? -1 : 1);
        expect(Math.abs(next-ratio)).toBeLessThanOrEqual(.050001);
        ratio = next;
        elapsed = 0;
      }
      expect(ratio).toBe(dt===.04 ? .75 : scale.maxDpr);
    }
  });

  it('keeps the Auto floor on 4K displays, subject only to the hardware limit', () => {
    const scale = new RenderScale();
    expect(scale.resize('auto',3840,2160,2,8192)).toBe(.75);
    for (let i=0; i<180; i++) expect(scale.sample(.04,0)).toBeUndefined();
    expect(scale.resize('auto',7680,2160,2,4096)).toBeCloseTo(4096/7680);
    for (let i=0; i<180; i++) expect(scale.sample(.015,0)).toBeUndefined();
  });

  it('ignores intentional cap delays across mixed display rates and resets partial windows on mode changes', () => {
    const scale = new RenderScale();
    scale.resize('auto',1280,720,1,4096);
    const pacer = new FramePacer();
    let last = 0;
    for (const cap of [30,60,90,120] as const) {
      for (let i=1; i<=720; i++) {
        const now = i*1000/144;
        if (!pacer.accept(now,cap)) continue;
        expect(scale.sample((now-last)/1000,cap)).toBeUndefined();
        last = now;
      }
      last = 0;
    }
    for (let i=0; i<10; i++) expect(scale.sample(.05,60)).toBeUndefined();
    for (let i=0; i<10; i++) expect(scale.sample(.05,30)).toBeUndefined();
    scale.resetTiming();
    for (let i=0; i<10; i++) expect(scale.sample(.05,30)).toBeUndefined();
    scale.resize('auto',800,600,1,4096);
    for (let i=0; i<10; i++) expect(scale.sample(.05,30)).toBeUndefined();
    const changes = Array.from({length:10},()=>scale.sample(.05,30)).filter(v=>v!==undefined);
    expect(changes).toEqual([.95]);
    scale.resize('native',800,600,1,4096);
    for (let i=0; i<180; i++) expect(scale.sample(.05,30)).toBeUndefined();
  });
});
