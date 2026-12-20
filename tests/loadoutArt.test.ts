import { describe, expect, it } from 'vitest';
import { loadoutArt } from '../src/recovery/view/LoadoutArt';

const gear = ['surveyor', 'botany', 'relay', 'boots', 'irrigator', 'shears'];
const cargo = ['wood', 'grain', 'metal', 'brick', 'seed', 'ore', 'water'];
const items = [...gear, ...cargo];

describe('Loadout illustrations', () => {
  it('provides distinct, scalable offline artwork for every equipment and cargo slot', () => {
    const silhouettes = new Set<string>();
    for (const id of items) {
      const svg = loadoutArt(id);
      expect(svg).toMatch(/^<svg .*viewBox="0 0 240 240".*aria-hidden="true"/);
      expect(svg).toMatch(/<\/svg>$/);
      expect(svg).not.toMatch(/<image|<script|href=|url\((?!#)|NaN|undefined/);
      const paths = Array.from(svg.matchAll(/<path d="([^"]+)"/g), match => match[1]);
      expect(paths.length).toBeGreaterThan(0);
      silhouettes.add(paths.join(' '));
    }
    expect(silhouettes.size).toBe(items.length);
  });

  it('keeps every paint reference local when a card and multiple previews are mounted', () => {
    const documentIds = new Set<string>();
    for (const item of [...items, ...items, ...gear]) {
      const svg = loadoutArt(item);
      const ids = Array.from(svg.matchAll(/ id="([^"]+)"/g), match => match[1]);
      const refs = Array.from(svg.matchAll(/url\(#([^)]+)\)/g), match => match[1]);
      expect(new Set(refs)).toEqual(new Set(ids));
      for (const id of ids) {
        expect(documentIds.has(id)).toBe(false);
        documentIds.add(id);
      }
    }
  });

  it('does not interpolate unknown inventory keys into HTML', () => {
    for (const id of ['', '__proto__', 'toString', '<svg onload="x">']) expect(loadoutArt(id)).toBe('');
  });
});
