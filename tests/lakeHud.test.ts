import { describe, expect, it } from 'vitest';
import { lakeLabel } from '../src/ui/LakeHud';

describe('lake objective labels', () => {
  it('separates the three station readings at a shared bearing', () => {
    const placed: {x:number; y:number}[] = [];
    for (const x of [440, 448, 434]) {
      const label = lakeLabel(x, 300, 1280, 720, placed)!;
      expect(label.x).toBe(x);
      for (const other of placed) expect(Math.abs(label.y-other.y)).toBeGreaterThan(22);
      placed.push(label);
    }
  });

  it('keeps the charge circle and the right-hand skill cost clear', () => {
    for (const x of [640, 730]) {
      const label = lakeLabel(x,360,1280,720,[])!;
      expect(Math.abs(label.y-360)).toBeGreaterThan(40);
    }
  });

  it('allows compact numerals at narrow edges and avoids the mission and compass', () => {
    expect(lakeLabel(24, 268, 390, 844, [])?.x).toBe(24);
    expect(lakeLabel(10, 268, 390, 844, [])).toBeUndefined();
    expect(lakeLabel(180, 110, 390, 844, [])!.y).toBeGreaterThan(144);
    expect(lakeLabel(290, 76, 810, 390, [])!.y).toBeGreaterThan(84);
    expect(lakeLabel(52, 54, 810, 390, [])).toBeUndefined();
  });
});
