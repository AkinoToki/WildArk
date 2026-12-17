import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { fbm, masks, soft, streak, voronoi } from '../scripts/bake-vfx-textures.mjs';

describe('offline VFX masks', () => {
  it.each([['fbm',fbm],['voronoi',voronoi]])('tiles the %s field across both seams', (_,sample) => {
    // Include crack edges as well as the nearly black cell interiors.
    for (let j=0;j<16;j++) {
      const u = j*.13289-.36, v = j*.231-.91;
      const value = sample(u,v);
      expect(sample(u+1,v)).toBeCloseTo(value,8);
      expect(sample(u,v-1)).toBeCloseTo(value,8);
    }
  });

  it('keeps broad dissolve ramps and sparse bright fracture lines', () => {
    const n = 64;
    let sum = 0, squares = 0, cracks = 0, clear = 0;
    for (let y=0;y<n;y++) for (let x=0;x<n;x++) {
      const u = (x+.5)/n, v = (y+.5)/n;
      const noise = fbm(u,v), vein = voronoi(u,v);
      sum += noise;
      squares += noise*noise;
      if (vein>.9) cracks++;
      if (vein<.02) clear++;
    }
    const mean = sum/(n*n);
    expect(mean).toBeCloseTo(.5,1);
    expect(Math.sqrt(squares/(n*n)-mean*mean)).toBeCloseTo(.14,1);
    expect(cracks).toBeGreaterThan(.02*n*n);
    expect(clear).toBeGreaterThan(.60*n*n);
  });

  it('centres both sprites and tapers the spark along the vertical axis', () => {
    for (const sample of [soft,streak]) {
      expect(sample(.5,.5)).toBe(1);
      for (const [x,y] of [[.5,0],[.5,1],[0,.5],[1,.5]]) expect(sample(x,y)).toBe(0);
    }
    expect(soft(.75,.5)).toBe(soft(.5,.75));
    expect(streak(.75,.5)).toBe(0);
    expect(streak(.5,.75)).toBeGreaterThan(.5);
  });

  it('ships all four WebP files within the combined 200 kB budget', () => {
    expect(masks).toHaveLength(4);
    let bytes = 0;
    for (const [name,size] of masks) {
      const data = readFileSync('src/assets/vfx/'+name+'.webp');
      bytes += data.length;
      expect(data.toString('ascii',0,4)).toBe('RIFF');
      expect(data.readUInt32LE(4)+8).toBe(data.length);
      expect(data.toString('ascii',8,16)).toBe('WEBPVP8 ');
      expect(data.readUInt16LE(26)&0x3fff).toBe(size);
      expect(data.readUInt16LE(28)&0x3fff).toBe(size);
    }
    expect(bytes).toBeLessThanOrEqual(200_000);
  });
});
