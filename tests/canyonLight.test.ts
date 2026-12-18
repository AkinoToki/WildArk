import { describe,expect,it } from 'vitest';
import { CustomBlending, OneFactor, OneMinusDstColorFactor, Group, Mesh, PerspectiveCamera, ShaderMaterial, Vector3 } from 'three';
import { EAST_WALL } from '../src/east/Bounds';
import { canyonAir } from '../src/east/CanyonAir';
import { fieldWeather } from '../src/visuals/WeatherGround';

function street() {
  const group=new Group();
  const tick=canyonAir(group,()=>.5);
  const exchange=group.getObjectByName('断环高架 · 旧城交换局') as Mesh;
  const opening=group.getObjectByName('断环高架 · 光隙') as Mesh;
  return {group,tick,exchange,opening};
}

describe('view through the overpass',()=>{
  it('puts a compact, shadowless skyline beyond the physical wall and in the opening',()=>{
    const {group,exchange}=street();
    const geometry=exchange.geometry;
    geometry.computeBoundingBox();
    expect(geometry.boundingBox!.min.x).toBeGreaterThan(EAST_WALL);
    expect(exchange.castShadow).toBe(false);
    expect(group.children).toHaveLength(4);
    const p=geometry.getAttribute('position');
    expect(p.count/3).toBeLessThan(560);
    const camera=new PerspectiveCamera(56,16/9,.1,320);
    camera.position.set(97.5,1.95,22.7);
    camera.lookAt(123,5.3,23.3);
    camera.updateMatrixWorld();
    const v=new Vector3();
    let left=false,right=false;
    for(let i=0;i<p.count;i++){
      v.fromBufferAttribute(p,i).project(camera);
      if(v.y<.05 || v.y>.5 || Math.abs(v.x)>.13)continue;
      if(v.x<-.03)left=true;
      if(v.x>.03)right=true;
    }
    expect(left && right).toBe(true);
  });

  it('batches the backlight beyond the flock, rising through the north side of the gap',()=>{
    const {opening}=street();
    const p=opening.geometry.getAttribute('position'), coord=opening.geometry.getAttribute('v');
    const low=new Vector3(), high=new Vector3();
    let count=0;
    for(let i=0;i<p.count;i++){
      if(coord.getZ(i)!==3) continue;
      expect(p.getX(i)).toBeGreaterThan(138.45); // easternmost bare trunk
      expect(p.getX(i)).toBeLessThan(EAST_WALL);
      if(coord.getX(i)===0){
        (coord.getY(i)===0 ? low : high).fromBufferAttribute(p,i);
      }
      count++;
    }
    expect(count).toBe(6);
    expect(high.z).toBeLessThan(low.z);
    expect(high.y-low.y).toBeGreaterThan(20);
    const material=opening.material as ShaderMaterial;
    expect(material.forceSinglePass).toBe(true);
    // Screen blending keeps the white cliffs visible under overlapping rays.
    expect(material.blending).toBe(CustomBlending);
    expect(material.blendSrc).toBe(OneMinusDstColorFactor);
    expect(material.blendDst).toBe(OneFactor);
  });

  it('shares the weather response with the ground glow while leaving the walking surface untouched',()=>{
    const {tick,opening,exchange}=street();
    const shaft=opening.material as ShaderMaterial;
    const town=exchange.material as ShaderMaterial;
    expect(shaft.depthWrite).toBe(false);
    expect(shaft.uniforms.light).toBe(town.uniforms.light);
    const p=opening.geometry.getAttribute('position'),coord=opening.geometry.getAttribute('v');
    let corners=0;
    for(let i=0;i<p.count;i++)if(coord.getZ(i)===2){
      expect(p.getY(i)).toBeGreaterThan(0);
      expect(p.getY(i)).toBeLessThan(.07);
      corners++;
    }
    expect(corners).toBe(6);
    const wet=fieldWeather.value.z;
    try{
      fieldWeather.value.z=0;
      tick(2,1);
      expect(shaft.uniforms.light.value).toBe(1);
      fieldWeather.value.z=1;
      tick(4,1);
      expect(shaft.uniforms.light.value).toBeLessThan(.1);
      tick(5,0);
      expect(shaft.uniforms.light.value).toBe(0);
    }finally{fieldWeather.value.z=wet;}
  });
});
