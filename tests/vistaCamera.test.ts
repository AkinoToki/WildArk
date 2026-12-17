import { Group, PerspectiveCamera } from 'three';
import { describe, expect, it } from 'vitest';
import { meadowHeight } from '../src/physics/MeadowReactions';
import { frameVista, titleFrame, vistas } from '../src/visuals/VistaCamera';

describe('highland compositions', () => {
  it.each([.45, .75, 1, 1.35, 16/9, 2.35])('keeps the traveller in frame at aspect %f', aspect => {
    const camera = new PerspectiveCamera(60,aspect,.1,320);
    const subject = new Group();
    for (const shot of [titleFrame, ...vistas.map(v=>v.near)]) {
      for (const time of [0,21.5,64.5]) {
        frameVista(camera,subject,shot,time);
        camera.updateMatrixWorld();
        expect(subject.visible).toBe(true);
        const p = subject.position;
        expect(p.y).toBeCloseTo(meadowHeight(p.x,p.z),6);
        expect(camera.position.y).toBeGreaterThan(meadowHeight(camera.position.x,camera.position.z));
        for (const dy of [0,1.98]) {
          const projected = p.clone().setY(p.y+dy).project(camera);
          expect(Math.abs(projected.y)).toBeLessThan(.87);
          expect(Math.abs(projected.x)).toBeLessThan(.67);
          expect(projected.z).toBeLessThan(1);
        }
      }
    }
  });

  it('restores the original fixed camera and hides the actor on each landscape', () => {
    const camera = new PerspectiveCamera(60,16/9,.1,320);
    const subject = new Group();
    for (const {near,far} of vistas) {
      frameVista(camera,subject,near);
      frameVista(camera,subject,far,14);
      expect(subject.visible).toBe(false);
      expect(camera.position.toArray()).toEqual(far.position);
      expect(camera.fov).toBe(far.fov);
      const pose = camera.quaternion.clone();
      frameVista(camera,subject,far,37);
      expect(camera.quaternion.equals(pose)).toBe(true);
    }
  });
});
