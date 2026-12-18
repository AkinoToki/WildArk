import { it,expect } from 'vitest';
import * as T from 'three';
import { streetFloor as floor } from '../src/east/CityVolumes';
import { Tenement } from '../src/east/Tenement';
import { CanyonBatch } from '../src/east/CanyonBatch';
import { buildOverpass } from '../src/east/Overpass';
import { getBrushField } from '../src/visuals/BrushField';
import { StructureLight } from '../src/visuals/CloudLight';
import { fieldWeather } from '../src/visuals/WeatherGround';

it('keeps masonry and recessed panes on the same brush tile after applying street lighting',()=>{
  const scene=new T.Group(),lamps={value:0},time={value:21};
  buildOverpass(scene,{addStaticBox(){}} as unknown as Parameters<typeof buildOverpass>[1],
    {} as Parameters<typeof buildOverpass>[2],lamps);
  new StructureLight(time,new T.Vector3(0,1,0)).apply(scene);
  function compile(name:string) {
    const mesh=scene.getObjectByName(name) as T.Mesh<T.BufferGeometry,T.MeshLambertMaterial>;
    const shader={...T.ShaderLib.lambert, uniforms:{}} as T.WebGLProgramParametersWithUniforms;
    mesh.material.onBeforeCompile(shader,{} as T.WebGLRenderer);
    expect(shader.uniforms.uPigment.value).toBe(getBrushField());
    expect(shader.uniforms.waCloudTime).toBe(time);
    expect(shader.fragmentShader.match(/struct WallWash/g)).toHaveLength(1);
    return shader;
  }
  const wall=compile('断环高架 · 主体');
  const pane=compile('断环高架 · 温室与垂藤');
  expect(wall.fragmentShader).toContain('wallWash(vWeatherPosition)');
  expect(pane.fragmentShader).toContain('wallWash(site)');
  expect(pane.uniforms.houseWeather).toBe(fieldWeather);
  expect(pane.uniforms.houseLamps).toBe(lamps);
});

it('cuts a joined, widening corner wound while keeping the roof posts, inhabited rooms and slumped slab in two batches',()=>{
  const width=12.9, bay=width/5, floors=6;
  function frontage(){
    const fine=new CanyonBatch(),shell=new CanyonBatch(),group=new T.Group();
    new Tenement(fine,{value:1}).elevation(shell,(u,y,v)=>[u,y,v],true,-1,width,floors,true);
    shell.finish(group,'wall',true);
    fine.finish(group,'detail',false);
    return group.children as T.Mesh[];
  }
  const [wall,detail]=frontage();
  const geometry=detail.geometry;
  const paint=geometry.getAttribute('surfacePaint'),pos=geometry.getAttribute('position');
  const color=geometry.getAttribute('color');
  const glazed=new Set<number>();
  let lit=false;
  for(let i=0;i<pos.count;i++){
    if(paint.getX(i)!==6 && paint.getX(i)!==7)continue;
    const row=Math.floor(pos.getY(i)/floor);
    glazed.add(row);
    if(row===2 || row===3)expect(pos.getX(i)).toBeGreaterThan(-width*.5+row*bay);
    if(color.getZ(i)>.816)lit=true;
  }
  expect(glazed.size).toBe(floors);
  expect(lit).toBe(true);
  const shell=wall.geometry.getAttribute('position');
  const deck:number[]=[];
  let posts=0;
  for(let i=0;i<shell.count;i++){
    if(shell.getZ(i)>1 && shell.getY(i)<floor*4)deck.push(shell.getY(i));
    if(Math.abs(shell.getY(i)-floor*floors)<.001 && shell.getZ(i)>.32)posts++;
  }
  expect(posts).toBeGreaterThan(0);
  expect(Math.max(...deck)-Math.min(...deck)).toBeGreaterThan(1.5);
  const [sameWall,sameDetail]=frontage();
  expect(shell.array).toEqual(sameWall.geometry.getAttribute('position').array);
  expect(pos.array).toEqual(sameDetail.geometry.getAttribute('position').array);
});
