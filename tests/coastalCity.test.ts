import { describe, expect, it } from 'vitest';
import { Frustum, PerspectiveCamera, Vector3, Group, Matrix4, Mesh, MeshLambertMaterial, ShaderLib, WebGLRenderer } from 'three';
import { vistas } from '../src/visuals/VistaCamera';
import { coastalCity, coastInView } from '../src/east/CoastalCity';
import { reservoirGarden } from '../src/east/ReservoirGarden';
import { skyUniforms } from '../src/visuals/SkyField';
import lots from '../src/east/CityLots.json';
import { buildOverpass } from '../src/east/Overpass';
import { EAST_WALL } from '../src/east/Bounds';
import type { PhysicsWorld } from '../src/physics/PhysicsWorld';
import type { ProceduralMaterialSet } from '../src/visuals/ProceduralMaterials';
import { fieldHorizon, fieldWeather } from '../src/visuals/WeatherGround';

describe('白汀湾',()=>{
  it('retains all three node layers and building profiles, with separated waterfront lots',()=>{
    expect(lots.length).toBeGreaterThan(150);
    for(const field of [5,6]) expect(new Set(lots.map(l=>l[field]))).toEqual(new Set([0,1,2]));
    const overlap=lots.some(([x,z,w,d],i)=>lots.slice(0,i).some(([a,b,c,e])=>
      Math.abs(a-x)<(w+c)/2+1.7 && Math.abs(b-z)<(d+e)/2+1.7));
    expect(overlap).toBe(false);
    for(const [x,z,w,d,floors] of lots){
      expect(x-w/2>EAST_WALL+30 || z-d/2>=78).toBe(true);
      expect(z-d/2).toBeGreaterThanOrEqual(-50);
      expect(Number.isInteger(floors) && floors>=4 && floors<=22).toBe(true);
    }
  });

  it('renders the entire offshore district as one stable, shadowless instance batch',()=>{
    const root=new Group(), lamps={value:0};
    const mesh=coastalCity(root,lamps);
    expect(root.children).toEqual([mesh]);
    expect(mesh.count*12).toBeLessThan(16000);
    expect(mesh.castShadow).toBe(false);
    const data=mesh.geometry.getAttribute('parcel');
    expect(data.count).toBe(mesh.count);
    expect(mesh.material.uniforms.sky).toBe(fieldHorizon);
    expect(mesh.material.uniforms.weather).toBe(fieldWeather);
    expect(mesh.material.uniforms.lamps).toBe(lamps);
    const transform=new Matrix4();
    for(let i=0;i<mesh.count;i++){
      mesh.getMatrixAt(i,transform);
      const m=transform.elements;
      if(!m.every(Number.isFinite)||transform.determinant()<=0) throw Error('Invalid building '+i);
      if(m[12]-m[0]*.5<=EAST_WALL && m[14]-m[10]*.5<=70) throw Error('Inside the walking area');
    }
    lamps.value=1;
    expect(mesh.material.uniforms.lamps.value).toBe(1);
    expect(mesh.instanceMatrix.version).toBe(0);
  });

  it('keeps the roof gardens inside the culled volume even at the tallest intake',()=>{
    const parent=new Group();
    reservoirGarden(parent,skyUniforms());
    const mesh=parent.children[0] as Mesh;
    const {position,kite}=mesh.geometry.attributes;
    const p=new Vector3();
    let highest=-Infinity, outside=0;
    for(let i=0;i<position.count;i++){
      if(kite.getX(i)>0)continue;
      p.fromBufferAttribute(position,i);
      highest=Math.max(highest,p.y);
      if(!mesh.geometry.boundingSphere!.containsPoint(p))outside++;
    }
    expect(highest).toBeGreaterThan(56.6);
    expect(outside).toBe(0);
  });

  it('keeps foliage and three kites in one stable batch only when the flight volume is visible',()=>{
    const parent=new Group(),sky=skyUniforms();
    const show=reservoirGarden(parent,sky);
    expect(parent.children).toHaveLength(1);
    const mesh=parent.children[0] as Mesh;
    const positions=mesh.geometry.getAttribute('position'),kite=mesh.geometry.getAttribute('kite');
    expect(positions.count).toBe(kite.count);
    expect(positions.array.every(Number.isFinite)).toBe(true);
    expect(new Set(kite.array)).toEqual(new Set([0,1,2,3]));
    for(let i=0;i<kite.count;i++)if(!kite.getX(i)&&positions.getZ(i)<=70)throw Error('Garden inside the walking area');
    const birdsOnly=new PerspectiveCamera(10,1,.1,42);
    birdsOnly.position.set(160,62,24);
    birdsOnly.lookAt(160,62,51);
    birdsOnly.updateMatrixWorld();
    show(birdsOnly.position,new Frustum().setFromProjectionMatrix(new Matrix4().multiplyMatrices(
      birdsOnly.projectionMatrix,birdsOnly.matrixWorldInverse)));
    const {start,count}=mesh.geometry.drawRange;
    expect(start).toBeGreaterThan(0);
    expect(count).toBeGreaterThan(0);
    expect(kite.getX(start-1)).toBe(0);
    expect(kite.getX(start)).toBe(1);
    expect(start+count).toBe(kite.count);
    const camera=new PerspectiveCamera(46,16/9,.1,320);
    camera.position.set(140,66,15);
    const look=(z:number)=>{
      camera.lookAt(184,40,z);
      camera.updateMatrixWorld();
      show(camera.position,new Frustum().setFromProjectionMatrix(new Matrix4().multiplyMatrices(
        camera.projectionMatrix,camera.matrixWorldInverse)));
      return mesh.visible;
    };
    expect(look(89)).toBe(true);
    expect(look(-100)).toBe(false);
    expect(look(89)).toBe(true);
  });

  it('skips the southern lots when looking through the white arch and restores the bay on a turn',()=>{
    const mesh=coastalCity(new Group(),{value:0}),visible=coastInView(mesh);
    function aim(index:number){
      const shot=vistas[index].near;
      const camera=new PerspectiveCamera(shot.fov,16/9,.1,320);
      camera.position.fromArray(shot.position);
      camera.lookAt(new Vector3().fromArray(shot.target));
      camera.updateMatrixWorld();
      return visible(new Frustum().setFromProjectionMatrix(new Matrix4().multiplyMatrices(
        camera.projectionMatrix,camera.matrixWorldInverse)));
    }
    expect(aim(7)).toBe(true);
    expect(aim(5)).toBe(false);
    expect(aim(7)).toBe(true);
  });

  it('shares the street detail and ivy batch with deterministic windows, vents and blinds',()=>{
    const root=new Group(), lamps={value:1};
    buildOverpass(root,{addStaticBox(){}} as unknown as PhysicsWorld,{} as ProceduralMaterialSet,lamps);
    const detail=root.getObjectByName('断环高架 · 温室与垂藤') as Mesh;
    const paint=detail.geometry.getAttribute('surfacePaint'), colors=detail.geometry.getAttribute('color');
    const types=new Set<number>();
    for(let i=0;i<paint.count;i++){
      if(paint.getX(i)<6) continue;
      types.add(paint.getX(i));
      const u=colors.getX(i),v=colors.getY(i),r=colors.getZ(i);
      if((u!==0&&u!==1)||(v!==0&&v!==1)||!(r>=0&&r<=1)) throw Error('Invalid room UV or seed');
    }
    expect(types).toEqual(new Set([6,7,8]));
    const mat=detail.material as MeshLambertMaterial;
    const shader={...ShaderLib.lambert,uniforms:{...ShaderLib.lambert.uniforms}};
    mat.onBeforeCompile(shader as Parameters<typeof mat.onBeforeCompile>[0],{} as WebGLRenderer);
    expect(shader.uniforms.houseLamps).toBe(lamps);
    expect(shader.uniforms.houseWeather).toBe(fieldWeather);
    expect(shader.vertexShader).toContain('ivyFlex');
    expect(shader.fragmentShader).toContain('outgoingLight=ink');
  });
});
