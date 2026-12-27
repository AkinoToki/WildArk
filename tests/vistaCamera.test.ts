import { Group, PerspectiveCamera } from 'three';
import { describe, expect, it } from 'vitest';
import { meadowHeight } from '../src/physics/MeadowReactions';
import { frameVista, ruinVistas, titleShots, vistas } from '../src/visuals/VistaCamera';

describe('highland compositions', () => {
  it.each([.45, .75, 1, 1.35, 16/9, 2.35])('keeps the traveller in frame at aspect %f', aspect => {
    const camera = new PerspectiveCamera(60,aspect,.1,320);
    const subject = new Group();
    for (const shot of [...Object.values(titleShots), ...vistas.map(v=>v.near)]) {
      for (const time of [0,21.5,64.5]) {
        frameVista(camera,subject,shot,time);
        camera.updateMatrixWorld();
        expect(subject.visible).toBe(true);
        const p = subject.position;
        const foot = p.x===125.72 ? 61.686 : p.x===95 ? 4.065 : p.x===167.5 || p.x===163 ? 13 : meadowHeight(p.x,p.z);
        expect(p.y).toBeCloseTo(foot,6);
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

  it.each([.45,.69,1,1.4,16/9,2.4])('frames the live operator over the six ruin floors at aspect %f',aspect=>{
    const camera=new PerspectiveCamera(60,aspect,.1,320), traveller=new Group();
    for (const {near,far} of ruinVistas) {
      frameVista(camera,traveller,near,0);
      camera.updateMatrixWorld();
      expect(traveller.visible).toBe(true);
      expect(traveller.position.y).toBeCloseTo(near.surfaceY,4);
      for (const dy of [0,1.98]){
        const p=traveller.position.clone();
        p.y+=dy;
        p.project(camera);
        expect(Math.abs(p.x),near.name).toBeLessThan(.69);
        expect(Math.abs(p.y),near.name).toBeLessThan(.77);
        expect(p.z,near.name).toBeLessThan(1);
      }
      frameVista(camera,traveller,far,12);
      expect(traveller.visible).toBe(false);
      expect(camera.position.toArray()).toEqual(far.position);
    }
  });

  it('keeps all preview actors clear of the desktop menu and portrait buttons during drift', () => {
    expect(new Set(Object.values(titleShots).map(s => s.position.join(','))).size).toBe(4);
    const subject = new Group();
    for (const aspect of [16/9, .46, 1]) {
      const camera = new PerspectiveCamera(60, aspect, .1, 320);
      for (const shot of Object.values(titleShots)) {
        for (const time of [0, 21.5, 64.5]) {
          frameVista(camera,subject,shot,time);
          camera.updateMatrixWorld();
          const p = subject.position.clone().project(camera);
          if (aspect > 1) {
            expect((p.x+1)/2).toBeGreaterThan(.54);
            expect((p.x+1)/2).toBeLessThan(.73);
          } else {
            expect((1-p.y)/2).toBeLessThan(.65);
          }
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

it('keeps the north relay out of the lake preview sightline',async()=>{
  const {relayBox}=await import('../src/recovery/sim/expedition');
  for(const t of [0,21.5,64.5]){
    const eye=new PerspectiveCamera(60,16/9,.1,320), actor=new Group();
    frameVista(eye,actor,titleShots.lake,t);
    eye.updateMatrixWorld();
    const contact=actor.position.clone().set(relayBox.x,relayBox.y+1,relayBox.z).project(eye);
    expect(Math.abs(contact.x-actor.position.clone().project(eye).x)).toBeGreaterThan(.22);
  }
});
