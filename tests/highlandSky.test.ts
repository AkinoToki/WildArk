import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { AtmosphereController } from '../src/visuals/AtmosphereController';
import { buildRidges } from '../src/visuals/EnvironmentBackdrop';
import { vistas } from '../src/visuals/VistaCamera';

vi.mock('../src/visuals/Windbreak', () => ({createWindbreak: () => new THREE.Group()}));
vi.mock('../src/visuals/RuinedSkyline', () => ({addRuinedSkyline: () => ({})}));

describe('highland horizon', () => {
  it('leaves the setting sun clear of both mountain ranges from every traveller viewpoint', () => {
    const sky = new AtmosphereController(new THREE.Scene(), {} as THREE.WebGLRenderer, new THREE.MeshStandardMaterial());
    sky.setMode('dusk');
    sky.update(4.7);
    const ridges = new THREE.Mesh(buildRidges(), new THREE.MeshBasicMaterial({side:THREE.DoubleSide}));
    const up = new THREE.Vector3(0,1,0);
    for (const {near} of vistas) {
      const eye = new THREE.Vector3(...near.position);
      // Probe the lower edge as well as the centre, including both sides of the pass.
      for (const yaw of [-.025, 0, .025]) {
        const direction = sky.liveSunDir.clone().applyAxisAngle(up,yaw);
        if (yaw) direction.y -= .026;
        const ray = new THREE.Raycaster(eye,direction.normalize());
        expect(ray.intersectObject(ridges),near.name).toHaveLength(0);
      }
    }
  });

  it('keeps the snow line broken up, with lower foothills and no extra tessellation', () => {
    const ranges = buildRidges();
    expect(ranges.index!.count/3).toBeLessThanOrEqual(20480);
    const p = ranges.getAttribute('position');
    let peaks = 0, nearMax = -Infinity;
    const samples = 640;
    for (let i=0; i<samples; i++) {
      nearMax = Math.max(nearMax,p.getY(p.count/2-i-1));
      if (p.getY(p.count-i-1) > 55) peaks++;
    }
    expect(nearMax).toBeLessThan(50);
    expect(peaks/samples).toBeGreaterThan(.05);
    expect(peaks/samples).toBeLessThan(.4);
  });
});
