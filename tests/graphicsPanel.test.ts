import { describe, expect, it } from 'vitest';
import { defaultGraphics, type GraphicsSettings } from '../src/core/GraphicsSettings';
import { graphicsHint } from '../src/ui/GraphicsPanel';

describe('graphics guidance', () => {
  it('distinguishes the auto resolution target from a high refresh rate limit', () => {
    const settings = defaultGraphics(false, false);
    settings.fps = 120;
    expect(graphicsHint('resolution', settings)).toContain('60 FPS');
    expect(graphicsHint('fps', settings)).toContain('120 FPS');
    settings.fps = 30;
    expect(graphicsHint('resolution', settings)).toContain('30 FPS');
    settings.resolution = '1080';
    expect(graphicsHint('resolution', settings)).not.toContain('FPS');
    settings.resolution = 'native';
    expect(graphicsHint('resolution', settings)).toContain('像素密度');
  });

  it('covers every setting without changing stored preferences', () => {
    const settings = Object.freeze(defaultGraphics(true, true));
    const notes = Object.keys(settings).map(k => graphicsHint(k as keyof GraphicsSettings, settings));
    expect(notes.every(Boolean)).toBe(true);
    expect(new Set(notes).size).toBe(notes.length);
  });
});
