import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { AtmosphereController } from '../src/visuals/AtmosphereController';
import { planet } from '../src/visuals/Planet';
import { InteractiveWater } from '../src/visuals/InteractiveWater';
import { buildRidges } from '../src/visuals/EnvironmentBackdrop';
import { vistas } from '../src/visuals/VistaCamera';

vi.mock('../src/visuals/Windbreak', () => ({createWindbreak: () => new THREE.Group()}));
vi.mock('../src/visuals/RuinedSkyline', () => ({addRuinedSkyline: () => ({})}));

describe('highland horizon', () => {
  it('leaves the setting sun clear of the valley floor from every traveller viewpoint', () => {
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

  it('seals the terrain in flight with a low haze skirt below the ruined skyline', () => {
    const skirt = buildRidges();
    expect(skirt.index!.count/3).toBeLessThanOrEqual(512);
    skirt.computeBoundingBox();
    expect(skirt.boundingBox!.max.y).toBeLessThan(10);
    expect(skirt.boundingBox!.min.y).toBeLessThan(0);
    const mesh = new THREE.Mesh(skirt,new THREE.MeshBasicMaterial({side:THREE.DoubleSide}));
    for (let i=0; i<40; i++) {
      const a = .021+i*Math.PI/20;
      const eye = new THREE.Vector3(0,22,0);
      const dir = new THREE.Vector3(Math.sin(a),-.17,Math.cos(a)).normalize();
      expect(new THREE.Raycaster(eye,dir).intersectObject(mesh)).toHaveLength(1);
    }
  });

  it('fits the gas giant above the city in the landscape view with the same bearing in water and stars', () => {
    const scene = new THREE.Scene();
    const sky = new AtmosphereController(scene,{} as THREE.WebGLRenderer,new THREE.MeshStandardMaterial());
    const water = new InteractiveWater({minX:-40,maxX:-12,minZ:-18,maxZ:14,surfaceY:.15},sky.skyline,sky.optics);
    const materials = [...scene.children,...water.group.children].flatMap(o =>
      (o instanceof THREE.Mesh || o instanceof THREE.Points) && o.material instanceof THREE.ShaderMaterial
        && (o.material.vertexShader.includes('uPlanet') || o.material.fragmentShader.includes('uPlanet')) ? [o.material] : []);
    // The ground skirt now fades to the same sky ray as the dome.
    // It must also use the live planet bearing during that transition.
    const skirt = materials.filter(m=>m.fragmentShader.includes('intoSky(col,vWorld)'));
    expect(skirt).toHaveLength(1);
    expect(materials.filter(m=>!skirt.includes(m))).toHaveLength(3);
    const {x,y,z,w} = planet.value;
    const dir = new THREE.Vector3(x,y,z);
    const {far} = vistas[2];
    const camera = new THREE.PerspectiveCamera(far.fov,16/9,.1,320);
    camera.position.fromArray(far.position);
    camera.lookAt(new THREE.Vector3().fromArray(far.target));
    const center = dir.clone().applyQuaternion(camera.quaternion.clone().invert());
    expect(dir.length()).toBeCloseTo(1);
    const radius = Math.acos(w);
    expect(radius).toBeGreaterThan(.25);
    expect(Math.asin(center.y)+radius).toBeLessThan(THREE.MathUtils.degToRad(far.fov/2));
    sky.setMode('night');
    sky.update(4.7);
    for (const material of materials) expect(material.uniforms.uPlanet).toBe(planet);
    expect(planet.value.toArray()).toEqual([x,y,z,w]);
  });
});
