import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { LedgeIvy } from '../src/visuals/LedgeIvy';
import { buildHighlandRim } from '../src/visuals/HighlandRim';
import { createRuinBelt } from '../src/visuals/RuinBelt';
import { SurfacePaint } from '../src/visuals/Weathering';
import { fieldWeather } from '../src/visuals/WeatherGround';

function surface(ivy:LedgeIvy) {
  const geo = new THREE.BufferGeometry();
  const values:number[] = [], colors:number[] = [], codes:number[] = [];
  ivy.append(geo,values,colors,codes);
  const flex = geo.getAttribute('ivyFlex');
  expect(flex.count*3).toBe(values.length);
  expect(colors.length).toBe(values.length);
  expect(codes.every(v=>v===SurfacePaint.Growth)).toBe(true);
  return { flex, values, colors };
}

describe('Overgrown ledges', () => {
  it('anchors both sides of a deck and leaves a flexible tapered end below it', () => {
    for (const side of [-1,1]) {
      const ivy = new LedgeIvy();
      ivy.ledge(3,8,5,2.6,3.7,side);
      const {flex,values} = surface(ivy);
      const tips:number[] = [];
      for (let i=0;i<flex.count;i++) {
        if (flex.getX(i)>.98) tips.push(values[i*3+1]);
      }
      expect(flex.getX(0)).toBe(0);
      expect((values[2]-5)*side).toBeLessThan(0);
      expect((values[5]-5)*side).toBeGreaterThan(0);
      expect(Math.min(...tips)).toBeLessThan(4.32);
      expect(Math.max(...tips)).toBeLessThan(4.6);
    }
  });

  it('keeps a kinked cliff in register after the world is rebuilt', () => {
    function cliff() {
      const ivy = new LedgeIvy(true);
      ivy.cliff([[0,0,2],[0,5,1],[0,7,0]],[[5,0,2],[4,5,1],[4,7,0]],.1,.75);
      return surface(ivy);
    }
    const {values,colors,flex} = cliff();
    expect(cliff().values).toEqual(values);
    expect(colors.every(Number.isFinite)).toBe(true);
    let furthest = 0;
    for (let i=0;i<flex.count;i++) if (flex.getX(i)>.9) furthest = Math.max(furthest,values[i*3+2]);
    expect(furthest).toBeGreaterThan(1.4);
    expect(furthest).toBeLessThan(2.5);
  });

  it('shares one sway clock between the sun and main views without bending masonry', () => {
    const belt = createRuinBelt(new THREE.MeshStandardMaterial());
    expect(belt.children).toHaveLength(5);
    for (const obj of belt.children.slice(0,4)) {
      const mesh = obj as THREE.Mesh<THREE.BufferGeometry,THREE.MeshLambertMaterial>;
      const { surfacePaint, ivyFlex } = mesh.geometry.attributes;
      expect(ivyFlex.count).toEqual(surfacePaint.count);
      expect(ivyFlex.array.some(v=>v>0)).toBe(true);
      expect(ivyFlex.array.every((v,i)=>!v || surfacePaint.getX(i)===SurfacePaint.Growth)).toBe(true);
      for (const mat of [mesh.material,mesh.customDepthMaterial!]) {
        const template = mat instanceof THREE.MeshDepthMaterial ? THREE.ShaderLib.depth : THREE.ShaderLib.lambert;
        const shader = {...template,uniforms:{}} as THREE.WebGLProgramParametersWithUniforms;
        mat.onBeforeCompile(shader,{} as THREE.WebGLRenderer);
        expect(shader.uniforms.ivyWind).toBe(fieldWeather);
        expect(shader.vertexShader.match(/attribute float ivyFlex/g)).toHaveLength(1);
      }
    }
  });

  it('leaves the player side of the rim clear, with no extra foliage draw', () => {
    const rim = buildHighlandRim();
    expect(rim.children).toHaveLength(3);
    const {position,ivyFlex} = (rim.children[2] as THREE.Mesh).geometry.attributes;
    let changed=0, nearest=Infinity;
    for(let i=0;i<position.count;i++) if(ivyFlex.getX(i)>0) {
      nearest = Math.min(nearest,Math.max(Math.abs(position.getX(i)),Math.abs(position.getZ(i))));
      changed++;
    }
    expect(nearest).toBeGreaterThan(47);
    expect(changed).toBeGreaterThan(0);
    expect(changed/3).toBeLessThan(12000);
  });
});
