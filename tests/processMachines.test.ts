import { Box3,Mesh,Raycaster,Scene,Vector3 } from 'three';
import { afterEach,beforeEach,expect,it,vi } from 'vitest';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { createFactoryState,deployTwinLines,dismantleMachine,stepFactory,
  verifyFactoryConservation,type MachineKind } from '../src/recovery/sim/factory';
import { createRecoveryWorld,stepRecovery } from '../src/recovery/sim/engine';
import { FactoryYard } from '../src/recovery/world/FactoryYard';
import { ServiceYard } from '../src/recovery/world/ServiceYard';
import { buildDropPileMesh } from '../src/recovery/world/MineCave';

let world:PhysicsWorld,yard:FactoryYard,state:ReturnType<typeof createFactoryState>;
beforeEach(async()=>{
  world=new PhysicsWorld(new Scene(),{onReactionLog(){},onFloatingNumber(){},onSound(){},onSpRefill(){}});
  await world.init();
  state=createFactoryState(true);
  expect(deployTwinLines(state)).toBe(24);
  yard=new FactoryYard(world);
  yard.mount(state);
});
afterEach(()=>world.world.free());

const machine=(kind:MachineKind)=>world.scene.getObjectByName(kind)!;
const part=(kind:MachineKind,id:string)=>machine(kind).getObjectByName(id) as Mesh;

it('fits each orientation in one cell, with a socket directly under every lens',()=>{
  const kinds=[...new Set(state.machines.map(m=>m.kind))];
  expect(kinds).toHaveLength(9);
  for(const rot of [0,90,180,270] as const){
    for(const m of state.machines)m.rot=rot;
    yard.update(state,0,0);
    for(const kind of kinds){
      const root=machine(kind);
      const bounds=new Box3().setFromObject(root,true).translate(root.position.clone().negate());
      expect(Math.max(-bounds.min.x,bounds.max.x,-bounds.min.z,bounds.max.z),kind).toBeLessThanOrEqual(.50001);
      const bulb=part(kind,'lamp'),shaft=part(kind,'chassis');
      const pos=bulb.getWorldPosition(new Vector3());
      const contact=new Raycaster(pos,new Vector3(0,-1,0),0,.085);
      expect(contact.intersectObject(shaft).length,kind).toBeGreaterThan(0);
    }
  }
});

it('selects nested mechanisms with a horizontal ray, previews every rotation and isolates disposal',()=>{
  const wheel=part('mill','flywheel');
  const p=wheel.getWorldPosition(new Vector3());
  const direction=new Vector3(-1,0,0).applyQuaternion(machine('mill').quaternion);
  const ray=new Raycaster(p.clone().addScaledVector(direction,-.55),direction,0,.2);
  expect(ray.intersectObject(wheel).length).toBeGreaterThan(0);
  expect(yard.pickEditorCell(ray,true)).toEqual({gx:3,gz:2});
  const peers=world.scene.getObjectsByProperty('name','flywheel') as Mesh[];
  expect(peers).toHaveLength(2);
  const release=vi.spyOn(peers[0].geometry,'dispose');
  const survive=vi.spyOn(peers[1].geometry,'dispose');
  const mat=vi.spyOn(peers[1].material as import('three').Material,'dispose');
  yard.setEditorActive(true);
  for(const kind of ['mill','wash','waterPump'] as const)for(const rot of [0,90,180,270] as const)
    yard.setEditorCursor({gx:0,gz:0,kind,rot,color:0x55e3cc,occupied:false});
  yard.setEditorActive(false);
  expect(dismantleMachine(state,'loan:mill').ok).toBe(true);
  yard.update(state,.033,5);
  expect(release).toHaveBeenCalledOnce();
  expect(survive).not.toHaveBeenCalled();
  expect(mat).not.toHaveBeenCalled();
  expect(verifyFactoryConservation(state).ok).toBe(true);
});

it('drives each line from its own process status and respects all three interlocks without producing anything',()=>{
  const mill=part('mill','flywheel'),needle=part('waterPump','pressure'),jet=part('wash','spray');
  for(let i=0;i<240;i++){
    stepFactory(state);
    yard.update(state,.1,i/10);
    if(jet.visible)break;
  }
  expect(jet.visible).toBe(true);
  expect(mill.rotation.x).toBeGreaterThan(0);
  const stop=mill.rotation.x,colors=new Set<number>();
  for(const status of ['POWER_SHED','NO_WATER','TAILINGS_FULL'] as const){
    for(const m of state.machines)if(m.id.startsWith('loan:'))m.status=status;
    const snapshot=structuredClone(state);
    yard.update(state,1,30);
    expect(state).toEqual(snapshot);
    expect(mill.rotation.x).toBe(stop);
    expect(jet.visible).toBe(false);
    expect(needle.rotation.z).toBeGreaterThan(1.5);
    colors.add((part('wash','lamp').material as import('three').MeshStandardMaterial).color.getHex());
  }
  expect(colors.size).toBe(3);
  expect(verifyFactoryConservation(state).ok).toBe(true);
});

it('shows both repair slots independently and stops its impeller when the inlet is shut',()=>{
  const service=new ServiceYard(world),s=createRecoveryWorld({seed:202607});
  service.mount();
  const root=world.scene.getObjectByName('recovery_service_yard')!;
  const rotor=root.getObjectByName('impeller')!;
  const run=()=>service.update(s,.1,3,stepRecovery(s).pumpedMl);
  s.pump.pipeConnected=s.pump.valveOpen=s.pump.powerOn=s.battery.switchOn=true;
  for(let n=0;n<=2;n++){
    s.pump.installedKits=n;
    run();
    expect(root.getObjectByName('kit-0')!.visible).toBe(n>=1);
    expect(root.getObjectByName('kit-1')!.visible).toBe(n===2);
    expect(rotor.rotation.x>0).toBe(n===2);
  }
  const x=rotor.rotation.x;
  s.pump.valveOpen=false;run();
  expect(rotor.rotation.x).toBe(x);
  service.dispose();
});

it('distinguishes flat iron and tall copper without moving or multiplying pickup rings',()=>{
  const sizes=['feOre','cuOre'].map(id=>{
    const g=buildDropPileMesh(id as 'feOre'|'cuOre',4);
    expect(g.children).toHaveLength(2);
    expect(g.getObjectByName('drop_ring')!.position.y).toBe(.04);
    return new Box3().setFromObject(g.children[0],true).getSize(new Vector3());
  });
  expect(sizes[1].y).toBeGreaterThan(sizes[0].y*1.4);
});
