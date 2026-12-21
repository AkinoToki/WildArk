import { Group, PerspectiveCamera } from 'three';
import { describe, expect, it } from 'vitest';
import { MineAperture } from '../src/visuals/MineAperture';
import { frameVista, ruinVistas } from '../src/visuals/VistaCamera';

describe('shaft visibility', () => {
  const cave = new MineAperture([]);
  it('only masks surface installations deep underground and forgets the old reset generation',()=>{
    const old=new Group(),lamp=new Group(),alreadyHidden=new Group(),cave=new MineAperture([]);
    alreadyHidden.visible=false;
    cave.setFixedSurface([old]);
    cave.hide();expect(old.visible).toBe(true);cave.restore();
    cave.hide(true);expect(old.visible).toBe(false);cave.restore();
    cave.setFixedSurface([lamp,alreadyHidden]);cave.hide(true);
    expect([old.visible,lamp.visible,alreadyHidden.visible]).toEqual([true,false,false]);
    cave.restore();
    expect([old.visible,lamp.visible,alreadyHidden.visible]).toEqual([true,true,false]);
  });
  it('retains the surface when looking back at the entrance or standing above it', () => {
    const view = new PerspectiveCamera(62,16/9,.1,320);
    view.position.set(52,-3.1,-18);
    view.lookAt(53,2,-8);
    expect(cave.enclosed(view)).toBe(false);
    view.lookAt(53,-6,-28);
    expect(cave.enclosed(view)).toBe(true);
    for (const [x,y,z] of [[53,.3,-18],[53,-1,-7],[46,-3,-18],[58,-3,-23],[62,-4,-34],[53,-4,-46]]) {
      view.position.set(x,y,z);
      view.lookAt(x,y,z-1);
      expect(cave.enclosed(view)).toBe(false);
    }
  });

  it('checks the edge of wide views, not only the central ray', () => {
    const view = new PerspectiveCamera(60,2.4,.1,320);
    view.position.set(53,-3.5,-21);
    // Aim off the cut. Its outer top corner still reaches a 0.45
    // portrait frame at x=62. At x=65 it is only in the broad frame.
    view.lookAt(65,-1,-15);
    expect(cave.enclosed(view)).toBe(false);
    view.aspect=.45;
    view.updateProjectionMatrix();
    expect(cave.enclosed(view)).toBe(true);
    view.lookAt(62,-1,-15);
    expect(cave.enclosed(view)).toBe(false);
  });

  it('can skip the landscape in both indoor spreads', () => {
    const view = new PerspectiveCamera(60,16/9,.1,320);
    for(const {near,far} of ruinVistas.slice(2,4)) {
      for (const shot of [near,far]) {
        frameVista(view,new Group(),shot);
        expect(cave.enclosed(view),shot.name).toBe(true);
      }
    }
  });

  it('restores just the static groups it hid, including a late-loaded district', () => {
    const grass=new Group(), distant=new Group(), east=new Group(), carried=new Group();
    distant.visible=false;
    const mask=new MineAperture([grass,distant]);
    mask.add(east);
    mask.hide();
    expect([grass.visible,distant.visible,east.visible,carried.visible]).toEqual([false,false,false,true]);
    mask.restore();
    expect([grass.visible,distant.visible,east.visible,carried.visible]).toEqual([true,false,true,true]);
  });
});
