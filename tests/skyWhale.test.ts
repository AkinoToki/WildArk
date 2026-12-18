import { Box3, Group, Mesh, ShaderMaterial, Vector3, type BufferAttribute } from 'three';
import { describe, expect, it } from 'vitest';
import { skyWhale } from '../src/east/SkyWhale';

describe('星潮云鲸',()=>{
  it('fits a single three-batch silhouette in the opening sky',()=>{
    const root=new Group();
    const swim=skyWhale(root);
    const whale=root.children[0];
    const [body,dust,silk]=whale.children as Mesh[];
    expect(whale.children).toHaveLength(3);
    const size=new Box3().setFromBufferAttribute(body.geometry.attributes.position as BufferAttribute).getSize(new Vector3());
    expect(size.x).toBeGreaterThan(33);
    expect(size.x).toBeLessThan(36);
    expect(size.z).toBeGreaterThan(19);
    expect(body.geometry.index!.count/3).toBeLessThan(10000);
    expect(whale.position.x).toBeCloseTo(171);
    expect(whale.position.z).toBeLessThan(-40);
    expect(whale.position.y).toBeGreaterThan(27);
    expect(whale.position.y).toBeLessThan(30);
    const buffers=whale.children.map(o=>(o as Mesh).geometry);
    swim(16,0);
    for(const part of [body,dust,silk]){
      expect((part.material as ShaderMaterial).uniforms.light.value).toBe(0);
      expect((part.material as ShaderMaterial).uniforms.clock.value).toBe(16);
    }
    swim(0,1);
    expect(whale.children.map(o=>(o as Mesh).geometry)).toEqual(buffers);
    expect(whale.position.x).toBeCloseTo(171);
  });
  it('banks through a complete circuit above the cliffs, clear of both survey rings',()=>{
    const root=new Group();
    const swim=skyWhale(root);
    const pod=root.children[0];
    const position=(pod.children[0] as Mesh).geometry.attributes.position;
    const q=new Vector3();
    let clearance=Infinity, floor=Infinity;
    const rings=[
      {x:172,z:-57,y:20,r:15,tilt:-.18,turn:.19},
      {x:211,z:-22,y:21,r:23,tilt:.34,turn:-1.24}
    ];
    const previous=pod.quaternion.clone();
    for(let i=0;i<=200;i++){
      swim(i*.5,1);
      expect(pod.quaternion.angleTo(previous)).toBeLessThan(.3);
      previous.copy(pod.quaternion);
      pod.updateMatrix();
      for(let j=0;j<position.count;j+=3){
        q.fromBufferAttribute(position,j).applyMatrix4(pod.matrix);
        floor=Math.min(floor,q.y);
        for(const {x,y,z,r,tilt,turn} of rings){
          const u=(q.x-x)*Math.cos(turn)-(q.z-z)*Math.sin(turn);
          const d=(q.x-x)*Math.sin(turn)+(q.z-z)*Math.cos(turn)-tilt*(q.y-y);
          const radial=Math.hypot(u,q.y-y);
          clearance=Math.min(clearance,Math.hypot(d,Math.max(0,.85*r-radial,radial-r)));
        }
      }
    }
    expect(floor).toBeGreaterThan(20);
    expect(clearance).toBeGreaterThan(2.8);
  });
});
