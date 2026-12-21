import * as T from 'three';
import { describe, expect, it } from 'vitest';
import { newHomestead } from '../src/recovery/sim/homestead';
import { silt } from '../src/recovery/sim/lakeChannel';
import { ChannelView } from '../src/recovery/world/ChannelView';
import { distanceOnBed, soilStart } from '../src/visuals/ChannelCourse';

function shader(material:T.Material,type:'lambert'|'basic'='lambert') {
  const s={...T.ShaderLib[type],uniforms:{}} as T.WebGLProgramParametersWithUniforms;
  material.onBeforeCompile(s,{} as T.WebGLRenderer);
  return s;
}
const mouth={x:-5.95,z:10.65};

describe('lake paint follows the live channel',()=>{
  it('ends the farm wash at the irrigation ellipse and keeps the transition lip outside it',()=>{
    const [bed]=new ChannelView().bed.children as T.Mesh[];
    const p=bed.geometry.getAttribute('position');
    const uv=bed.geometry.getAttribute('channelCoord');
    let rim=0, lip=0;
    for(let i=0;i<p.count;i++) {
      if(uv.getZ(i)<.5) continue;
      const x=(p.getX(i)-silt.x)/silt.rx, z=(p.getZ(i)-silt.z)/silt.rz;
      expect(x).toBeCloseTo(uv.getX(i),5);
      expect(z).toBeCloseTo(uv.getY(i),5);
      if(Math.hypot(x,z)>1.001) {
        expect(p.getY(i)).toBeLessThan(.01);
        lip++;
      } else if(Math.hypot(x,z)>.999) {
        expect(p.getY(i)).toBeGreaterThan(.02);
        rim++;
      }
    }
    expect(rim).toBeGreaterThanOrEqual(48);
    expect(lip).toBe(rim);
  });

  it('drives the stones, stream and reeds with one front, including pause, load and reset',()=>{
    const view=new ChannelView(), home=newHomestead();
    const [bed,bank,reeds]=view.bed.children as T.Mesh<T.BufferGeometry,T.MeshLambertMaterial>[];
    const front=shader(bed.material).uniforms.waRillFront;
    expect(shader(bank.material).uniforms.waStoneFront).toBe(front);
    const mark=bank.geometry.getAttribute('flowMark');
    const p=bank.geometry.getAttribute('position');
    expect(mark.count).toBe(p.count);
    let min=Infinity,max=-Infinity, mismatch=0;
    for(let i=0;i<p.count;i++) {
      min=Math.min(min,mark.getX(i));
      max=Math.max(max,mark.getX(i));
      if(p.getZ(i)<=18.3) mismatch=Math.max(mismatch,Math.abs(
        mark.getX(i)-distanceOnBed({x:p.getX(i),z:p.getZ(i)})));
    }
    expect(mismatch).toBeLessThan(.00001);
    expect(min).toBeLessThan(distanceOnBed(mouth));
    expect(max).toBeGreaterThan(soilStart+2);
    home.stops[0].restored=true;
    view.reset(home,mouth);
    const blocked=front.value;
    expect(blocked).toBeLessThan(distanceOnBed(mouth));
    home.channelCleared=true;
    const snapshot=JSON.stringify(home);
    view.update(home,false,0);
    expect(front.value).toBe(blocked);
    view.update(home,false,.2);
    expect(front.value).toBeGreaterThan(blocked);
    expect(reeds.visible).toBe(false);
    view.update(home,false,20);
    const arrived=front.value;
    expect(arrived).toBeGreaterThan(max);
    expect(reeds.scale.y).toBe(1);
    view.reset(undefined,mouth);
    expect(front.value).toBeLessThan(blocked);
    expect(reeds.visible).toBe(false);
    view.reset(home,mouth);
    expect(front.value).toBe(arrived);
    expect(reeds.visible).toBe(true);
    expect(JSON.stringify(home)).toBe(snapshot);
  });

  it('cuts both face and seams in the same view without removing the solid shadow or frost tint',()=>{
    const view=new ChannelView(), {core,crack,feet,chill}=view.rock;
    const face=shader(core.material), fault=shader(crack.material,'basic');
    expect(face.uniforms.waFeet).toBe(feet);
    expect(fault.uniforms.waFeet).toBe(feet);
    expect(face.uniforms.waChill).toBe(chill);
    view.update(undefined,true,.1);
    expect(chill.value).toBe(1);
    expect(core.castShadow).toBe(true);
    expect(core.material.transparent).toBe(false);
    expect(crack.material.transparent).toBe(false);
  });
});
