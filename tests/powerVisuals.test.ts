import { describe, expect, it } from 'vitest';
import * as T from 'three';
import { createRecoveryWorld, stepRecovery } from '../src/recovery/sim/engine';
import { sampleWorldHeight } from '../src/world/WorldTerrain';
import { connectGrid, ensureGrid, placeGrid, removeGrid, type Point3, type PowerNodeKind } from '../src/power/PowerGridSim';
import { CORE_POS, PUMP_POS } from '../src/power/PowerSites';
import { powerBody, socketY } from '../src/power/PowerKit';
import { HOP_SECONDS, PowerVisuals } from '../src/power/PowerVisuals';
import { WirePullController, type WireEvent } from '../src/power/WirePullController';

const east=(d:number):Point3=>[CORE_POS[0]+d,CORE_POS[1],CORE_POS[2]];

function fixture() {
  const scene=new T.Scene(), view=new PowerVisuals(scene), state=new WirePullController().state;
  const save=createRecoveryWorld(), grid=ensureGrid(save);
  const origin={x:-120,z:-260};
  const hand:Point3=[-107.34,.71,-268];
  const draw=(dt=0,event?:WireEvent,feet=CORE_POS)=>view.update(grid,state,feet,hand,origin,dt,event);
  const get=(name:string)=>view.root.getObjectByName(name) as T.Mesh;
  const spans=get('Power spans') as T.Mesh<T.InstancedBufferGeometry,T.ShaderMaterial>;
  return {view,save,grid,state,origin,hand,draw,get,spans};
}

describe('power network rendering',()=>{
  const kit:[PowerNodeKind,number,number,number][]=[
    ['protocolCore',5.6,5.6,12],['relayTower',1.65,1.65,8.5],
    ['subPylon',1.2,1.2,3.2],['stationBox',3,4,3.24],
  ];
  it.each(kit)('matches the grounded pad and top of the %s', (kind,width,depth,height)=>{
    const body=powerBody(kind);
    if (kind==='stationBox') body.rotateY(-Math.PI/2);
    const p=body.attributes.position;
    const below=new T.Box3();
    for (let i=0;i<p.count;i++) {
      if (p.getY(i)<0) below.expandByPoint(new T.Vector3().fromBufferAttribute(p,i));
    }
    body.computeBoundingBox();
    expect(below.max.x-below.min.x).toBeCloseTo(width,4);
    expect(below.max.z-below.min.z).toBeCloseTo(depth,4);
    expect(body.boundingBox!.max.y).toBeCloseTo(height,4);
    expect(socketY[kind]).toBeLessThan(height);
    expect(body.index!.count/3).toBeLessThan(6000);
    expect(powerBody(kind,true).index!.count).toBeLessThan(body.index!.count/4);
    for (const attribute of Object.values(body.attributes)) expect(attribute.array.every(Number.isFinite)).toBe(true);
  });

  it('batches the permanent spans and hot end without rebuilding them on pointer motion or a seam',()=>{
    const {grid,state,hand,origin,view,draw,get,spans}=fixture();
    const a=placeGrid(grid,'core','relayTower',east(60))!;
    const b=placeGrid(grid,a.id,'relayTower',east(120))!;
    Object.assign(state,{active:true,sourceNodeId:b.id,previewPos:east(124),previewValid:true,currentLengthM:12});
    draw(.03,'place');
    const {geometry,material}=spans, {aFrom,aTo}=geometry.attributes;
    expect((get('relayTower') as T.InstancedMesh).count).toBe(2);
    expect(geometry.instanceCount).toBe(3);
    expect(aFrom.getY(0)).toBeCloseTo(CORE_POS[1]+socketY.protocolCore);
    expect(aFrom.getW(1)).toBeCloseTo(grid.links[1].sagM);
    expect(aTo.getW(1)-aTo.getW(0)).toBeCloseTo(HOP_SECONDS,4);
    expect(aFrom.getW(2)).toBeLessThan(0);
    const version=(aFrom as T.InstancedBufferAttribute).version;
    const time=material.uniforms.uTime.value;
    origin.x+=200;
    hand[1]+=1.38;
    draw(.1);
    expect(spans.geometry).toBe(geometry);
    expect((aFrom as T.InstancedBufferAttribute).version).toBe(version);
    expect(material.uniforms.uTime.value).toBeCloseTo(time+.1);
    expect(material.uniforms.uReel.value.toArray()).toEqual(hand);
    expect(get('Cable reel').position.toArray()).toEqual(hand);
    expect(view.root.position.toArray()).toEqual([-origin.x,0,-origin.z]);
    expect(get('Placement ghost').position.toArray()).toEqual(east(124));
    const ghost=get('Placement ghost').material as T.MeshBasicMaterial;
    const tint=ghost.color.getHex();
    state.currentLengthM=76;
    state.previewValid=false;
    draw();
    expect(ghost.color.getHex()).not.toBe(tint);
    expect(material.uniforms.uAlert.value).toBe(1);
    state.active=false;
    draw(0,'cancel');
    expect(spans.geometry.instanceCount).toBe(2);
    expect(get('Placement ghost').visible||get('Cable reel').visible).toBe(false);
  });

  it('synchronises the simulated pump with the fourth hop and stops the impeller and water on a cut',()=>{
    const {view,save,grid,state,draw,get,spans}=fixture();
    const a=placeGrid(grid,'core','relayTower',east(60))!;
    const b=placeGrid(grid,a.id,'relayTower',east(120))!;
    const c=placeGrid(grid,b.id,'relayTower',east(180))!;
    Object.assign(state,{active:true,sourceNodeId:c.id,snapTargetNodeId:'pump',previewValid:true});
    draw();
    expect(get('Power contacts').visible).toBe(true);
    expect(get('Placement ghost').visible).toBe(false);
    expect(view.telemetry.pulseHop).toBe(-1);
    state.active=false;
    connectGrid(grid,c.id,'pump');
    draw(0,'connect');
    stepRecovery(save);
    expect(grid.pumpRunning).toBe(true);
    const snapshot=structuredClone(grid);
    const rotor=get('Pump impeller'), stream=get('Pump discharge');
    draw(HOP_SECONDS*3.9);
    expect(rotor.rotation.z).toBe(0);
    expect(view.telemetry.pulseHop).toBeCloseTo(3.9);
    expect(stream.visible).toBe(false);
    draw(HOP_SECONDS*.2);
    expect(rotor.rotation.z).not.toBe(0);
    expect(stream.visible).toBe(true);
    const running=rotor.rotation.z;
    expect(view.telemetry).toEqual({pulseHop:-1,pumping:true,rotor:running});
    draw();
    expect(rotor.rotation.z).toBe(running);
    expect(grid).toEqual(snapshot);
    removeGrid(grid,b.id);
    draw(.8,'remove');
    expect(stream.visible).toBe(false);
    expect(rotor.rotation.z).toBe(running);
    expect(spans.geometry.attributes.aTo.getW(1)).toBeLessThan(0);
  });

  it('projects the live 24 m footprint on the survey heightfield and retires distant geometry',()=>{
    const {grid,draw,get}=fixture();
    const node=placeGrid(grid,'core','subPylon',east(55))!;
    const end=placeGrid(grid,node.id,'subPylon',east(130))!;
    draw();
    const area=get('Power coverage');
    const p=area.geometry.attributes.position;
    expect(area.visible).toBe(true);
    for (let i=0;i<p.count/2;i+=16) {
      const x=p.getX(i), z=p.getZ(i);
      expect(Math.hypot(x-node.pos[0],z-node.pos[2])).toBeCloseTo(24-.111,3);
      expect(p.getY(i)).toBeCloseTo(sampleWorldHeight(x,z)+.083,3);
    }
    expect(grid.links[1].sagM).toBe(3.2);
    expect(get('Power spans').geometry.attributes.aFrom.getW(1)).toBeLessThan(socketY[end.kind]);
    draw(0,undefined,[PUMP_POS[0]+400,0,PUMP_POS[2]]);
    expect(get('subPylon').visible).toBe(false);
    expect(get('subPylon distant').visible).toBe(true);
    draw(0,undefined,[699,0,599]);
    expect(get('subPylon distant').visible).toBe(false);
    removeGrid(grid,node.id);
    draw(0,'remove');
    expect(area.visible).toBe(false);
  });
});
