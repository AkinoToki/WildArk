import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { treeSites, shelter } from '../src/visuals/Treeline';
import { buildEscarpments } from '../src/visuals/Escarpments';
import { ValleyFalls } from '../src/visuals/ValleyFalls';

describe('highland treeline', () => {
  it('keeps groves reproducible, outside the arena, and within one small batch', () => {
    const geo = buildEscarpments();
    const sites = treeSites(geo,false);
    expect(sites).toEqual(treeSites(buildEscarpments(),false));
    expect(sites.length/7).toBeGreaterThan(450);
    expect(sites.length/7).toBeLessThan(1600);
    const bounds = new THREE.Box3();
    const types = new Set<number>();
    for (let i=0; i<sites.length; i+=7) {
      const [x,y,z,h,w,kind] = sites.slice(i,i+6);
      expect(Math.max(Math.abs(x),Math.abs(z))).toBeGreaterThan(50);
      bounds.expandByPoint(new THREE.Vector3(x,y,z));
      expect(h*w).toBeGreaterThan(0);
      types.add(kind);
    }
    expect(types.size).toBe(4);
    expect(bounds.min.y).toBeGreaterThan(0);
    const {position,shelter:cover} = geo.attributes;
    for (let i=0; i<position.count; i+=13) {
      expect(cover.getX(i)).toBeCloseTo(shelter(position.getX(i),position.getZ(i)),4);
    }
  });

  it('anchors roots on the exact triangle plane and ignores vertical faces', () => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute([0,2,0, 40,22,0, 0,12,40, 0,12,0],3));
    geo.setAttribute('turf',new THREE.Float32BufferAttribute([1,1,1,1],1));
    geo.setIndex([0,1,2,0,1,3]);
    const sites = treeSites(geo,false);
    expect(sites.length).toBeGreaterThan(0);
    for (let i=0; i<sites.length; i+=7) {
      const [x,y,z] = sites.slice(i,i+3);
      expect(y).toBeCloseTo(2+x*.5+z*.25);
      expect(x+z).toBeLessThanOrEqual(40);
    }
    geo.setIndex([0,1,3]);
    expect(treeSites(geo,false)).toEqual([]);
  });

  it('leaves the waterfall chute and basin clear of branches', () => {
    const falls = new ValleyFalls(new THREE.Scene());
    const trees = treeSites(falls.shelf.geometry,true);
    expect(trees.length).toBeGreaterThan(0);
    for (let i=0; i<trees.length; i+=7) {
      const [x,y,z] = trees.slice(i,i+3);
      expect(z).toBeLessThan(-50);
      expect(Math.abs(x+32)).toBeGreaterThanOrEqual(y < 16 ? 10 : 5);
    }
  });
});
