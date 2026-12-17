import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MeadowReactions, meadowHeight } from '../src/physics/MeadowReactions';
import { cloudUniforms } from '../src/visuals/CloudLight';
import { FoliageField } from '../src/visuals/FoliageField';
import { meadowAspect, shadeGround } from '../src/visuals/MeadowShade';
import type { ProceduralMaterialSet } from '../src/visuals/ProceduralMaterials';

vi.mock('../src/visuals/HighlandTerrain', () => ({ addLandscape() {} }));
afterEach(() => vi.unstubAllGlobals());

function grass() {
  const ctx = { createLinearGradient: () => ({addColorStop(){}}), beginPath(){}, moveTo(){}, quadraticCurveTo(){}, fill(){} };
  vi.stubGlobal('document', {createElement: () => ({getContext: () => ctx})});
  const lake = {minX:-40, maxX:-12, minZ:-18, maxZ:14, surfaceY:.15};
  const field = new FoliageField(lake, {} as ProceduralMaterialSet, new MeadowReactions(lake));
  return field.group.children.filter((m): m is THREE.InstancedMesh<THREE.BufferGeometry, THREE.ShaderMaterial> =>
    m instanceof THREE.InstancedMesh && m.geometry.getAttribute('petal')?.getX(0) === -1);
}

describe('meadow slope lighting', () => {
  it('recovers the uphill and downhill facing of real grass banks regardless of card rotation', () => {
    const matrix = new THREE.Matrix4(), root = new THREE.Vector3();
    const xAxis = new THREE.Vector3(), zAxis = new THREE.Vector3(), up = new THREE.Vector3();
    let lit = 0, lee = 0, worst = 0;
    for (const tile of grass()) {
      for (let i = 0; i < tile.count; i += 7) {
        tile.getMatrixAt(i, matrix);
        const {x, y, z} = root.setFromMatrixPosition(matrix);
        if (y < .03) continue;
        matrix.extractBasis(xAxis, up, zAxis);
        const normal = zAxis.cross(xAxis).normalize();
        const slope = up.set(meadowHeight(x-.5,z)-meadowHeight(x+.5,z), 1,
          meadowHeight(x,z-.5)-meadowHeight(x,z+.5)).normalize();
        worst = Math.max(worst, normal.distanceTo(slope));
        if (normal.x < -.15) lit++;
        if (normal.x > .15) lee++;
      }
    }
    expect(Math.min(lit,lee)).toBeGreaterThan(10);
    expect(worst).toBeLessThan(.00001);
  });

  it('uses the same live daylight in both vertex shaders, before wetness and chemistry', () => {
    const blade = grass()[0].material;
    const mat = new THREE.MeshLambertMaterial();
    shadeGround(mat, {value:0}, {reactions:new THREE.DataTexture(), lean:new THREE.DataTexture()});
    const ground = {...THREE.ShaderLib.lambert, uniforms:{}} as THREE.WebGLProgramParametersWithUniforms;
    mat.onBeforeCompile(ground, {} as THREE.WebGLRenderer);
    for (const receiver of [blade, ground]) {
      expect(receiver.uniforms.waDeck).toBe(cloudUniforms.waDeck);
      expect(receiver.vertexShader).toContain(meadowAspect);
    }
    expect(ground.vertexShader).toContain('bankLight(normal,waDeck)');
    expect(blade.vertexShader).toContain('bankLight(bank,waDeck)');
    expect(blade.vertexShader.indexOf('bankLight(bank,waDeck)')).toBeLessThan(blade.vertexShader.indexOf('float moon'));
    expect(ground.fragmentShader.indexOf('sweep.z')).toBeLessThan(ground.fragmentShader.indexOf('float pool ='));
  });
});
