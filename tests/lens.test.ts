import { describe, expect, it } from 'vitest';
import { Group, PerspectiveCamera } from 'three';
import { focalLengthToFov, fovToFocalLength, HERO_FOCAL_MM } from '../src/cinematic/Lens';
import { frameVista, ruinVistas, vistas, withVistaLens } from '../src/visuals/VistaCamera';

describe('full-frame vertical lens', () => {
  it('uses 24 mm sensor height and round-trips the physical focal length', () => {
    expect(focalLengthToFov(12)).toBeCloseTo(90);
    expect(HERO_FOCAL_MM).toBe(28);
    expect(focalLengthToFov(HERO_FOCAL_MM)).toBeCloseTo(46.39718,4);
    for (const mm of [12,24,28,35,50,85,200])
      expect(fovToFocalLength(focalLengthToFov(mm))).toBeCloseTo(mm,10);
    for (const invalid of [0,-1,Infinity,NaN]) {
      expect(()=>focalLengthToFov(invalid)).toThrow(RangeError);
      expect(()=>fovToFocalLength(invalid)).toThrow(RangeError);
    }
    expect(()=>fovToFocalLength(180)).toThrow(RangeError);
  });

  it.each([.38,.7,1,16/9,21/9])('keeps the actor and original eye point at 28 mm (aspect %f)', aspect => {
    const camera = new PerspectiveCamera(60,aspect,.1,320), actor = new Group();
    for (const {near,far} of [...vistas,...ruinVistas]) {
      frameVista(camera,actor,withVistaLens(near));
      camera.updateMatrixWorld();
      expect(camera.fov).toBeCloseTo(46.39718,4);
      expect(camera.position.toArray()).toEqual(near.position);
      for (const dy of [0,1.98]) {
        const p=actor.position.clone();
        p.y+=dy;
        p.project(camera);
        expect(Math.abs(p.x),near.name).toBeLessThan(.8);
        expect(Math.abs(p.y),near.name).toBeLessThan(.8);
      }
      frameVista(camera,actor,withVistaLens(far));
      expect(actor.visible).toBe(false);
      expect(camera.position.toArray()).toEqual(far.position);
    }
  });
});
