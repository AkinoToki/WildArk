import * as T from 'three';
import { serviceWay } from './PowerWay';
import { sampleWorldBiome, sampleWorldHeight } from '../world/WorldTerrain';
import type { Point3, PowerGrid, PowerNode, PowerNodeKind } from './PowerGridSim';
import type { WireEvent, WirePullState } from './WirePullController';
import { portableReel, protocolHalo, powerBody, socketY } from './PowerKit';
import { PowerCables, HOP_SECONDS } from './PowerCables';
import { PowerMotor } from './PowerMotor';

export { HOP_SECONDS };

const paint=()=>new T.MeshStandardMaterial({vertexColors:true,roughness:.74,metalness:.16});
const overlay=(color:number,opacity:number)=>new T.MeshBasicMaterial({
  color,transparent:true,opacity,depthWrite:false,toneMapped:false,
});
const green=0x44f3c8, amber=0xffbe23, warning=0xff4e39, cyan=0x39dcff;
const glint=new T.Color(0xd6fffc);
const radius: Record<PowerNodeKind,number> = {
  protocolCore:3.52,relayTower:1.17,subPylon:.91,stationBox:2.49,generator:1.13,
};

// Bake one terrain-following annulus per live substation into a shared draw.
// These are regular metre coordinates, not a decal attached to the camera.
function coverage(grid:PowerGrid) {
  const positions:number[]=[], indices:number[]=[];
  for (const n of grid.nodes) {
    if (n.kind!=='subPylon' || !n.powered) continue;
    for (let i=0;i<=128;i++) {
      const a=i*Math.PI/64, index=positions.length/3;
      for (const r of [n.supplyRadiusM-.111,n.supplyRadiusM+.111]) {
        const x=n.pos[0]+Math.cos(a)*r, z=n.pos[2]+Math.sin(a)*r;
        positions.push(x,sampleWorldHeight(x,z)+.083,z);
      }
      if (i) indices.push(index-2,index,index-1,index-1,index,index+1);
    }
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  g.setIndex(indices);
  return g;
}

function instances(geometry:T.BufferGeometry,material:T.Material,capacity:number,name:string) {
  const mesh=new T.InstancedMesh(geometry,material,capacity);
  mesh.name=name;
  mesh.count=0;
  mesh.visible=false;
  return mesh;
}

const lampHeight:Record<PowerNodeKind,number> = {
  protocolCore:10.95,relayTower:8.226,subPylon:2.989,stationBox:3.089,generator:1.435,
};

/** The view owns no electrical state. Rebase once at the root so a chunk
 * transition cannot detach the reel, its hot end, or the pulse path. */
export class PowerVisuals {
  readonly root=new T.Group();
  private readonly paint=paint();
  private readonly way=serviceWay(this.paint);
  private readonly cables=new PowerCables();
  private readonly motor=new PowerMotor(this.paint);
  private readonly halo=new T.Mesh(protocolHalo(),new T.MeshBasicMaterial({vertexColors:true,toneMapped:false}));
  private readonly reel=new T.Mesh(portableReel(),this.paint);
  private readonly area=new T.Mesh(new T.BufferGeometry(),overlay(cyan,.53));
  private readonly ghost=new T.Mesh(powerBody('relayTower'),overlay(cyan,.19));
  private readonly stake=powerBody('subPylon');
  private readonly tower=this.ghost.geometry;
  private readonly preview=new T.Mesh(new T.RingGeometry(.91,1,48),overlay(cyan,.9));
  private readonly contacts=instances(new T.TorusGeometry(1,.043,6,40),overlay(0xffffff,.95),256,'Power contacts');
  private readonly lights=instances(new T.BoxGeometry(),new T.MeshBasicMaterial({toneMapped:false}),260,'Power signals');
  private readonly batches=new Map<string,T.InstancedMesh>();
  private readonly nodes=new Map<string,PowerNode>();
  private readonly up=new T.Vector3(0,0,1);
  private readonly normal=new T.Vector3();
  private readonly tint=new T.Color();
  private readonly matrix=new T.Matrix4();
  private readonly scale=new T.Matrix4();
  private grid?:PowerGrid;
  private revision=-1;
  private lastX=0;
  private lastZ=0;
  // Leave time before the first event for previously energised save games.
  private time=64;
  private epoch=0;
  private pumping=false;

  get motorRunning(){return this.pumping;}

  get telemetry() {
    return {pulseHop:this.cables.pulseHop,pumping:this.pumping,rotor:this.motor.angle} as const;
  }

  constructor(scene:T.Scene) {
    this.root.name='Power network';
    this.preview.name='Power footprint';
    this.preview.rotation.x=-Math.PI/2;
    this.area.name='Power coverage';
    this.reel.name='Cable reel';
    this.ghost.name='Placement ghost';
    this.ghost.renderOrder=3;
    this.contacts.renderOrder=4;
    this.contacts.frustumCulled=false;
    this.lights.frustumCulled=false;
    this.root.add(this.way,this.motor.root,this.cables.mesh,this.halo,this.reel,this.area,this.ghost,
      this.preview,this.contacts,this.lights);
    scene.add(this.root);
  }

  private layout(grid:PowerGrid, feet:Point3) {
    this.lastX=feet[0];
    this.lastZ=feet[2];
    for (const batch of this.batches.values()) batch.count=0;
    for (const n of grid.nodes) {
      const [x,y,z]=n.pos;
      const d2=(x-feet[0])**2+(z-feet[2])**2;
      if (d2>650**2) continue;
      const far=d2>280**2, key=n.kind+(far ? ' distant' : '');
      let batch=this.batches.get(key);
      if (!batch) {
        const geometry=!far && n.kind==='relayTower' ? this.tower :
          !far && n.kind==='subPylon' ? this.stake : powerBody(n.kind,far);
        batch=instances(geometry,this.paint,256,key);
        batch.castShadow=batch.receiveShadow=!far;
        this.batches.set(key,batch);
        this.root.add(batch);
      }
      const matrix=this.matrix.makeRotationY(n.kind==='stationBox' ? -Math.PI/2 : 0);
      batch.setMatrixAt(batch.count++,matrix.setPosition(x,y,z));
    }
    for (const batch of this.batches.values()) {
      batch.visible=batch.count>0;
      if (!batch.visible) continue;
      batch.instanceMatrix.needsUpdate=true;
      batch.computeBoundingSphere();
    }
  }

  private signals(grid:PowerGrid, state:WirePullState, feet:Point3) {
    const {lights,contacts,time,tint,matrix}=this;
    lights.count=contacts.count=0;
    for (const n of grid.nodes) {
      const [x,y,z]=n.pos;
      const d2=(x-feet[0])**2+(z-feet[2])**2;
      if (d2>650**2) continue;
      const age=time-this.epoch-n.hopDistance*HOP_SECONDS;
      const lit=n.powered && age>=0;
      const trouble=lit && grid.overloaded;
      tint.setHex(!lit ? 0x8b292a : trouble ? warning : green);
      if (lit) {
        const flash=1-T.MathUtils.smoothstep(age,0,.32);
        if (trouble) tint.multiplyScalar(.55+.45*Math.sin(time*9));
        else tint.lerp(glint,flash);
      }
      const isCore=n.kind==='protocolCore', mast=n.kind==='relayTower';
      const w=isCore ? .5+.059*Math.sin(time*3.2) : mast ? .6 : n.kind==='stationBox' ? .78 : .43;
      const h=isCore ? 1.68 : mast ? .23 : n.kind==='stationBox' ? .1 : .13;
      matrix.makeScale(w,h,w).setPosition(x,y+lampHeight[n.kind],z);
      lights.setMatrixAt(lights.count,matrix);
      lights.setColorAt(lights.count++,tint);
      // Repeat the core gauge on its four reachable waist-high faceplates.
      if (isCore) for (let i=0;i<4;i++) {
        const a=i*Math.PI/2;
        matrix.makeScale(i%2 ? .068 : .47,.135,i%2 ? .47 : .068);
        lights.setMatrixAt(lights.count,matrix.setPosition(x+2.48*Math.sin(a),y+1.25,z+2.48*Math.cos(a)));
        lights.setColorAt(lights.count++,tint);
      }
      const reclaim=n.id===state.nearId && state.reclaim>0;
      const snap=state.active && state.snapTargetNodeId===n.id;
      if (!reclaim && !snap && !(state.active && state.newlyPoweredPreviewIds.includes(n.id))) continue;
      const r=(snap ? isCore ? 1.59 : .84 : radius[n.kind])*(1+.04*Math.sin(time*6));
      matrix.makeRotationX(Math.PI/2);
      matrix.multiply(this.scale.makeScale(r,r,r));
      const level=snap ? socketY[n.kind] : reclaim ? .29+state.reclaim*socketY[n.kind] : .38;
      contacts.setMatrixAt(contacts.count,matrix.setPosition(x,y+level,z));
      contacts.setColorAt(contacts.count++,tint.setHex(reclaim || (snap && !state.previewValid) ? warning : snap ? amber : cyan));
    }
    for (const mesh of [lights,contacts]) {
      mesh.visible=mesh.count>0;
      if (!mesh.visible) continue;
      mesh.instanceMatrix.needsUpdate=true;
      mesh.instanceColor!.needsUpdate=true;
    }
  }
  update(grid:PowerGrid,state:WirePullState,feet:Point3,hand:Point3,origin:{x:number,z:number},dt:number,event?:WireEvent) {
    this.time+=dt;
    this.root.position.set(-origin.x,0,-origin.z);
    if (grid!==this.grid || grid.revision!==this.revision) {
      if (this.grid!==grid) this.pumping=false;
      this.grid=grid;
      this.revision=grid.revision;
      this.epoch=event==='place' || event==='connect' ? this.time : 0;
      this.nodes.clear();
      for (const n of grid.nodes) this.nodes.set(n.id,n);
      this.cables.rebuild(grid,this.nodes,this.epoch);
      this.area.geometry.dispose();
      this.area.geometry=coverage(grid);
      this.area.visible=!!this.area.geometry.index?.count;
      this.layout(grid,feet);
    } else if ((feet[0]-this.lastX)**2+(feet[2]-this.lastZ)**2>8**2) this.layout(grid,feet);

    this.way.visible=Math.abs(feet[0])<395 && Math.abs(feet[2]+266)<285;
    const {time,halo,motor,preview,ghost,reel}=this;
    const core=this.nodes.get('core'), pump=this.nodes.get('pump');
    halo.visible=!!core && (feet[0]-core.pos[0])**2+(feet[2]-core.pos[2])**2<280**2;
    if (core && halo.visible) {
      halo.position.fromArray(core.pos);
      halo.position.y+=10.92+.094*Math.sin(time*2.22);
      halo.rotation.y=time*.49;
    }
    motor.root.visible=!!pump && (feet[0]-pump.pos[0])**2+(feet[2]-pump.pos[2])**2<280**2;
    if (pump) {
      this.pumping=grid.pumpRunning && pump.powered &&
        (this.pumping || time>=this.epoch+pump.hopDistance*HOP_SECONDS);
      motor.root.position.fromArray(pump.pos);
      motor.update(dt,this.pumping);
    }

    const source=state.active && state.sourceNodeId ? this.nodes.get(state.sourceNodeId) : undefined;
    this.cables.update(time,source,hand,state.currentLengthM,state.currentLengthM>state.maxLengthM);
    reel.visible=!!source;
    if (source) {
      reel.position.fromArray(hand);
      reel.rotation.y=Math.atan2(hand[0]-feet[0],hand[2]-feet[2]);
      reel.rotation.z=state.currentLengthM*3;
    }
    ghost.visible=preview.visible=!!source && !!state.previewPos && !state.snapTargetNodeId;
    if (ghost.visible && state.previewPos) {
      ghost.geometry=state.kind==='subPylon' ? this.stake : this.tower;
      ghost.position.fromArray(state.previewPos);
      ghost.material.color.setHex(state.previewValid ? cyan : warning);
      preview.material.color.copy(ghost.material.color);
      preview.position.copy(ghost.position);
      const site=sampleWorldBiome(state.previewPos[0],state.previewPos[2]);
      preview.quaternion.setFromUnitVectors(this.up,this.normal.set(site.normalX,site.normalY,site.normalZ));
      preview.position.y+=.104;
      preview.scale.setScalar(radius[state.kind]);
    }
    this.signals(grid,state,feet);
  }
}
