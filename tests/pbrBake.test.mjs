import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { materials, normalMap, sampleMaterial } from '../scripts/pack-pbr-orm.mjs';

describe('painted tile baker', () => {
  it.each(materials)('wraps every %s field across both boundaries', name => {
    for (const [u,v] of [[0,0],[.823,.019],[-.012,.99],[.37,.62]]) {
      const p = sampleMaterial(name,u,v);
      expect(p.every(Number.isFinite)).toBe(true);
      for (const value of p.slice(4)) {
        expect(value).toBeGreaterThanOrEqual(0);
        expect(value).toBeLessThanOrEqual(1);
      }
      for (const [x,y] of [[u+1,v],[u,v+1]]) {
        sampleMaterial(name,x,y).forEach((value,i) => expect(value).toBeCloseTo(p[i],7));
      }
    }
  });

  it('uses a toroidal central difference and tangent-space +Y', () => {
    const height = new Float32Array(512*512);
    height[511] = 1; // West neighbour of the top left texel.
    height[512] = 1; // Higher ground in the next row makes the normal point up.
    const normal = normalMap(height,512);
    expect([...normal.subarray(0,3)]).toEqual([180,180,232]);
    expect([...normal.subarray(6,9)]).toEqual([128,128,255]);
  });

  it('ships complete 512px WebP triplets within the material budget', () => {
    let bytes = 0;
    for (const name of materials) for (const map of ['albedo','normal','orm']) {
      const image = readFileSync('src/assets/textures/pbr/'+name+'/'+map+'.webp');
      bytes += image.length;
      expect(image.toString('ascii',0,4)).toBe('RIFF');
      expect(image.readUInt32LE(4)+8).toBe(image.length);
      expect(image.toString('ascii',8,16)).toBe('WEBPVP8 ');
      expect(image.readUInt16LE(26)&0x3fff).toBe(512);
      expect(image.readUInt16LE(28)&0x3fff).toBe(512);
    }
    expect(bytes).toBeLessThanOrEqual(3_000_000);
  });
});
