import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { DRY } from '../src/core/Weather';
import { STEAM_SECONDS } from '../src/physics/FieldClimate';
import { WeatherBursts } from '../src/visuals/WeatherBursts';

const rain = { ...DRY, rain:1, wet:1 };
const wind = { ...DRY, wind:1 };

function fixture() {
  const scene = new THREE.Scene();
  const fx = new WeatherBursts(scene);
  const mesh = scene.children[0] as THREE.Mesh<THREE.InstancedBufferGeometry>;
  const geo = mesh.geometry;
  const positions = geo.getAttribute('centerSize');
  const brush = geo.getAttribute('brush');
  const samples = () => Array.from({length:geo.instanceCount}, (_,i) => ({
    x:positions.getX(i), y:positions.getY(i), z:positions.getZ(i),
    kind:brush.getX(i), opacity:brush.getY(i),
  }));
  return { scene, fx, mesh, geo, samples };
}

describe('weather reaction bursts', () => {
  it('anchors the rising steam at contact and bends it along the valley wind', () => {
    const { fx, samples } = fixture();
    const point = new THREE.Vector3(0,.15,0);
    fx.trigger('thermal',point,2);
    point.setScalar(100);
    fx.update(.65,DRY,true);
    const top = () => Math.max(...samples().map(p => p.y));
    const start = top();
    expect(start).toBeLessThan(2);
    fx.update(.35,DRY,true);
    const calm = samples()[0];
    expect(top()).toBeGreaterThan(start);
    fx.update(0,wind,true);
    expect(samples()[0].x).toBeGreaterThan(calm.x);
    expect(samples()[0].z).toBeLessThan(calm.z);
    fx.update(STEAM_SECONDS-1.4,wind,true);
    expect(samples().length).toBeGreaterThan(0);
    fx.update(.41,wind,true);
    expect(samples()).toHaveLength(0);
  });

  it('spreads frost from the center out and staggers the returning fireflies', () => {
    const { fx, samples, mesh } = fixture();
    const reach = () => Math.max(...samples().map(p => Math.hypot(p.x,p.z)));
    fx.trigger('cryo',new THREE.Vector3(),3);
    fx.update(.18,rain,true);
    const start = reach();
    expect(start).toBeGreaterThan(0);
    fx.update(.52,rain,true);
    expect(reach()).toBeGreaterThan(2*start);
    fx.trigger('bio',new THREE.Vector3(),3);
    fx.update(2,DRY,true);
    const lights = samples();
    expect(lights.every(p => p.kind === 4)).toBe(true);
    expect(new Set(lights.map(p => p.opacity)).size).toBeGreaterThan(3);
    fx.update(4,DRY,true);
    expect(mesh.visible).toBe(false);
  });

  it('keeps airborne leaves intact when rain starts and deflects drops on the next impulse', () => {
    const { fx, samples } = fixture();
    fx.trigger('kinetic',new THREE.Vector3(),3);
    fx.update(.2,wind,true);
    fx.trigger('kinetic',new THREE.Vector3(),3);
    fx.update(.2,rain,true);
    expect(new Set(samples().map(p => p.kind))).toEqual(new Set([2,3]));
  });

  it('kicks up drops on open water even under clear skies', () => {
    const { fx, samples } = fixture();
    fx.trigger('kinetic',new THREE.Vector3(-21,.15,8),3,true);
    fx.update(.27,DRY,true);
    expect(new Set(samples().map(p => p.kind))).toEqual(new Set([2]));
  });

  it('caps rapid repeats at one pooled draw, halves the low-quality budget and clears on reset', () => {
    const { scene, fx, geo, mesh } = fixture();
    for (let i=0;i<64;i++) fx.trigger('kinetic',new THREE.Vector3(),3);
    fx.update(.42,rain,true);
    expect(scene.children).toHaveLength(1);
    expect(geo.instanceCount).toEqual(8*24);
    for (const attr of Object.values(geo.attributes)) {
      expect(attr.array.every(Number.isFinite)).toBe(true);
    }
    fx.update(0,rain,false);
    expect(geo.instanceCount).toEqual(8*12);
    fx.reset();
    fx.update(.02,rain,true);
    expect(mesh.visible).toBe(false);
    expect(geo.instanceCount).toBe(0);
  });
});
