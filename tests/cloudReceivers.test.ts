import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { getBrushField } from '../src/visuals/BrushField';
import { cloudUniforms } from '../src/visuals/CloudLight';
import { HighlightBloom } from '../src/visuals/HighlightBloom';
import { InteractiveWater } from '../src/visuals/InteractiveWater';
import { shadeGround } from '../src/visuals/MeadowShade';
import { lightOperator } from '../src/visuals/OperatorLighting';
import { ValleyPlants } from '../src/visuals/ValleyPlants';

const lake = { minX: -40, maxX: -12, minZ: -18, maxZ: 14, surfaceY: .15 };

function checkField(uniforms: Record<string, THREE.IUniform>, name: string) {
  expect(uniforms[name].value).toBe(getBrushField());
  for (const [key, uniform] of Object.entries(cloudUniforms)) {
    expect(uniforms[key]).toBe(uniform);
  }
}

function shaderFor(material: THREE.Material, type: 'basic' | 'lambert' | 'standard') {
  const shader = { ...THREE.ShaderLib[type], uniforms: {} } as THREE.WebGLProgramParametersWithUniforms;
  material.onBeforeCompile(shader, {} as THREE.WebGLRenderer);
  return shader;
}

describe('cloud light receivers', () => {
  it('uses one live projection on sloped turf, road and plant roots without moving their brush marks', () => {
    const time = { value: 12 };
    const field = { reactions: new THREE.DataTexture(), lean: new THREE.DataTexture() };
    for (const meadow of [true, false]) {
      const mat = meadow ? new THREE.MeshLambertMaterial() : new THREE.MeshStandardMaterial();
      shadeGround(mat, time, meadow ? field : undefined);
      const shader = shaderFor(mat, meadow ? 'lambert' : 'standard');
      checkField(shader.uniforms, 'uPigment');
      expect(shader.uniforms.uWindTime).toBe(time);
      expect(shader.fragmentShader).toContain('meadowPigment(meadowWorld)');
      expect(shader.fragmentShader).toContain('cloudVisibility(uPigment, world)');
    }
    const plants = new ValleyPlants(lake, field.reactions, field.lean);
    const leaves = plants.group.children[0] as THREE.InstancedMesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
    checkField(leaves.material.uniforms, 'uPigment');
    expect(leaves.material.vertexShader).toContain('meadowPigment(root)');
  });

  it('projects after skinning and keeps local impact lighting independent of the sky clock', () => {
    const atlas = new THREE.MeshBasicMaterial();
    const flash = new THREE.PointLight(0xff0000, 2);
    lightOperator(atlas, new THREE.DirectionalLight(), flash, () => .7);
    const shader = shaderFor(atlas, 'basic');
    checkField(shader.uniforms, 'waCloudField');
    expect(shader.fragmentShader).toContain('cloudVisibility(waCloudField, waWorld)');
    expect(shader.vertexShader.indexOf('waWorld =')).toBeGreaterThan(shader.vertexShader.indexOf('<skinning_vertex>'));
    atlas.onBeforeRender({} as THREE.WebGLRenderer, new THREE.Scene(), new THREE.Camera(),
      new THREE.BufferGeometry(), new THREE.Mesh(), new THREE.Group());
    expect(shader.uniforms.waHit.value).toBe(.7);
    expect(shader.uniforms.waSpill.value.r).toBeCloseTo(.26);
  });

  it('uses displaced water for direct light and a reflected ray for the analytic sky', () => {
    const water = new InteractiveWater(lake);
    const mesh = water.group.children.find(m =>
      m instanceof THREE.Mesh && m.material.uniforms?.uCloudField) as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
    const { uniforms, vertexShader } = mesh.material;
    checkField(uniforms, 'uCloudField');
    expect(uniforms.uMirrorWeight).toBe(water.reflection.uniforms.uMirrorWeight);
    expect(vertexShader.indexOf('cloudVisibility(uCloudField, wp.xyz)')).toBeGreaterThan(vertexShader.indexOf('wp.y += waveHeight'));
    expect(vertexShader).toContain('cloudSkyGap(uCloudField, wp.xyz, ray)');
    water.reset();
    checkField(uniforms, 'uCloudField');
  });

  it('keeps both cloud probes outside the GI+ depth loop and adds no passes', () => {
    const bloom = new HighlightBloom();
    const passes: THREE.ShaderMaterial[] = [];
    const renderer = {
      getDrawingBufferSize: (size: THREE.Vector2) => size.set(400, 240),
      setRenderTarget() {},
      render(node: THREE.Object3D) { if (node instanceof THREE.Mesh) passes.push(node.material); },
    } as unknown as THREE.WebGLRenderer;
    try {
      bloom.render(renderer, new THREE.Scene(), new THREE.PerspectiveCamera(), new THREE.DirectionalLight());
      expect(passes).toHaveLength(4);
      checkField(passes[0].uniforms, 'uCloudField');
      const [before, loop] = passes[0].fragmentShader.split('for (int i = 0; i < 10; i++)');
      expect(before.match(/cloudVisibility\(uCloudField/g)).toHaveLength(2);
      expect(loop).not.toContain('cloudVisibility(');
    } finally {
      bloom.dispose();
    }
  });
});
