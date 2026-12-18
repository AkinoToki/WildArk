import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MeadowReactions } from '../src/physics/MeadowReactions';
import { FoliageField } from '../src/visuals/FoliageField';
import { ValleyPlants } from '../src/visuals/ValleyPlants';
import { AtmosphereController } from '../src/visuals/AtmosphereController';
import type { ProceduralMaterialSet } from '../src/visuals/ProceduralMaterials';

vi.mock('../src/visuals/HighlandTerrain', () => ({
  addLandscape(group: THREE.Group) { group.add(new THREE.Group()); },
}));
vi.mock('../src/visuals/Windbreak', () => ({ createWindbreak: () => new THREE.Group() }));
vi.mock('../src/visuals/RuinedSkyline', () => ({ addRuinedSkyline: () => ({}) }));
afterEach(() => vi.unstubAllGlobals());

describe('east line camera cuts', () => {
  it('drops distant grass tiles and beds without hiding the terrain or rebuilding plants', () => {
    const ctx = {createLinearGradient:()=>({addColorStop(){}}),beginPath(){},moveTo(){},quadraticCurveTo(){},fill(){}};
    vi.stubGlobal('document',{createElement:()=>({getContext:()=>ctx})});
    const lake = {minX:-40,maxX:-12,minZ:-18,maxZ:14,surfaceY:.15};
    const field = new FoliageField(lake,{} as ProceduralMaterialSet,new MeadowReactions(lake));
    const plants = new ValleyPlants(lake,field.reactionTexture,field.wind.texture);
    const tiles = field.group.children.filter((mesh):mesh is THREE.InstancedMesh =>
      mesh instanceof THREE.InstancedMesh && mesh.geometry.hasAttribute('petal'));
    const matrices = tiles.map(t=>t.instanceMatrix);
    const focus = (x:number,z:number) => {
      const eye = new THREE.Vector3(x,2,z);
      field.focusView(eye);
      plants.focusView(eye);
      return tiles.filter(t=>t.visible).reduce((n,t)=>n+t.count,0);
    };
    expect(tiles).toHaveLength(17);
    const original = focus(0,0);
    expect(original).toBeGreaterThan(15200);
    const street = focus(76,12);
    expect(street).toBeGreaterThan(0);
    expect(street).toBeLessThan(original);
    expect(plants.group.visible).toBe(true);
    expect(focus(126,-25)).toBe(0);
    expect(plants.group.visible).toBe(false);
    expect(field.group.visible && field.group.children[0].visible).toBe(true);
    expect(focus(0,0)).toBe(original);
    expect(plants.group.visible).toBe(true);
    tiles.forEach((tile,i)=>expect(tile.instanceMatrix).toBe(matrices[i]));
  });

  it('keeps a fixed world point on the same shadow texel phase at each sun angle', () => {
    const sky = new AtmosphereController(new THREE.Scene(),{} as THREE.WebGLRenderer,new THREE.MeshStandardMaterial());
    const sun = sky.sunLight;
    const {shadow} = sun;
    // WebGLShadowMap does this once when it allocates the target.
    shadow.camera.updateProjectionMatrix();
    const project = (x:number) => {
      sky.focusShadows(x);
      sun.updateMatrixWorld();
      sun.target.updateMatrixWorld();
      shadow.updateMatrices(sun);
      const axis = sun.position.clone().sub(sun.target.position);
      expect(axis.distanceTo(sky.liveSunDir.clone().multiplyScalar(85))).toBeLessThan(1e-8);
      const point = new THREE.Vector3(76,10,15).applyMatrix4(shadow.matrix);
      return new THREE.Vector2(point.x,point.y).multiply(shadow.mapSize);
    };
    for (const mode of ['day','dusk','night'] as const) {
      sky.setMode(mode);
      sky.update(6);
      const base = project(0);
      expect(project(-35).equals(base)).toBe(true);
      for (const x of [23.01,45,72.14,72.19,100,126,170,193]) {
        const delta = project(x).sub(base);
        expect(delta.distanceTo(delta.clone().round())).toBeLessThan(1e-7);
        const ideal = new THREE.Vector3(x-23,0,0);
        expect(sun.target.position.distanceTo(ideal)).toBeLessThan(.06);
      }
    }
  });
});
