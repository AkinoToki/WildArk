import { BufferGeometry, Group, Mesh, MeshBasicMaterial, PerspectiveCamera, Scene, Vector3 as V } from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EnergyCircuit } from '../src/arts/EnergyCircuit';
import type { PhaseId } from '../src/arts/types';
import { SoundSynth } from '../src/core/SoundSynth';
import type { InputSnapshot } from '../src/core/InputManager';
import { buildOverpass } from '../src/east/Overpass';
import { StreetEscort, escortPost, type EscortOutcome } from '../src/escort/StreetEscort';
import { street } from '../src/escort/route';
import { PhysicsWorld, type SandboxBody } from '../src/physics/PhysicsWorld';
import { ArtsCaster } from '../src/player/ArtsCaster';
import { PlayerController } from '../src/player/PlayerController';
import { Traversal } from '../src/player/Traversal';
import type { ProceduralMaterialSet } from '../src/visuals/ProceduralMaterials';

let world:PhysicsWorld, player:PlayerController, escort:StreetEscort;
const dt=.05;
beforeEach(async()=>{
  const scene=new Scene();
  world=new PhysicsWorld(scene,{
    onSound:vi.fn(),onFloatingNumber:vi.fn(),onSpRefill:vi.fn(),onReactionLog:vi.fn(),
  });
  await world.init();
  world.addStaticBox(new V(120,-.5,23),new V(42,.5,23),new Group(),'东线旧城地基');
  const sound=new SoundSynth();
  sound.enabled=false;
  player=new PlayerController(scene,new PerspectiveCamera(),world,new EnergyCircuit(),sound);
  player.position.copy(escortPost);
  escort=new StreetEscort(world);
  world.world.updateSceneQueries();
});
afterEach(()=>world.world.free());

const enemies=()=>world.bodies.filter(body=>body.state.traits.has('CombatUnit'));
function step() {
  world.step(dt);
  return escort.update(dt,player,'ready');
}
function tick(n:number){
  let outcome:EscortOutcome|undefined;
  for(let i=0;i<n && !outcome;i++)outcome=step();
  return outcome;
}
function aim(target:SandboxBody, phase:PhaseId, heavy=false) {
  player.camera.position.copy(escort.cart).add(new V(0,2.1,4));
  player.camera.lookAt(world.getBodyPos(target));
  player.activePhase=phase;
  player.chargeRatio=heavy ? 1 : 0;
  new ArtsCaster(player).update(dt,{aimHeld:true,lmbReleased:true} as InputSnapshot);
}

describe('暖窗首班 · real sandbox integration',()=>{
  it('keeps both lanes, the approach, and the over-the-shoulder camera clear of the actual east overpass',()=>{
    buildOverpass(new Group(),world,{} as ProceduralMaterialSet);
    world.world.updateSceneQueries();
    const walk=new Traversal(world);
    expect(escort.near(player.position)).toBe(true);
    expect(escort.near(new V(110,0,24))).toBe(false);
    expect(walk.canStand(player.position)).toBe(true);
    const feet=new V(street.bridge,0,street.z), velocity=new V(6,0,0);
    for(let i=0;i<370;i++)walk.move(feet,velocity,1/60,false);
    expect(feet.x).toBeCloseTo(street.alley);
    expect(feet.y).toBeCloseTo(0);
    for(const x of [street.from,110,115,street.to]){
      feet.set(x,0,street.z);
      const view=feet.clone().add(new V(0,2.1,4));
      walk.constrainCamera(feet,view,false);
      expect(view.z).toBeCloseTo(street.z+4);
    }
  });

  it('retires each leak once without kill credit, then retries at full lamps with no stale handles',()=>{
    expect(escort.start(false)).toBe(true);
    expect(escort.start(true)).toBe(false);
    tick(45);
    player.lockedTarget=enemies()[0];
    expect(tick(850)).toBe('loss');
    expect(player.lockedTarget).toBeNull();
    expect(escort.active).toBe(false);
    expect(escort.status.lamps).toBe(0);
    expect(world.callbacks.onSpRefill).not.toHaveBeenCalled();
    expect(enemies()).toEqual([]);
    expect(step()).toBeUndefined();
    escort.start(true);
    tick(45);
    expect(escort.status.lamps).toBe(3);
    const captured=enemies()[0];
    expect(captured.state.isBound).toBe(true);
    expect(captured.state.hp).toBe(40);
    expect(escort.status.guardRemaining).toBeGreaterThan(19);
    player.lockedTarget=captured;
    world.tryLinkBioTether(captured);
    escort.reset(player);
    expect(world.pendingTetherTarget).toBeNull();
    expect(player.lockedTarget).toBeNull();
    expect(world.bodyByHandle.size).toBe(1);
    expect(world.scene.getObjectByName('暖窗 · 末班车')?.visible).toBe(false);
  });

  it.each(['bio','cryo','kinetic','thermal'] as const)('aims %s at a winding-up attacker through the actual caster',phase=>{
    escort.start(false);
    for(let i=0;i<260 && !escort.status.striking;i++)step();
    expect(escort.status.striking).toBe(true);
    const enemy=enemies()[0];
    aim(enemy,phase,phase==='kinetic');
    if(phase==='thermal') {
      expect(enemy.state.isBurning).toBe(true);
      expect(enemy.state.hp).toBeLessThan(80);
    } else {
      expect(phase==='bio'?enemy.state.isBound:phase==='cryo'?enemy.state.isFrozen:enemy.state.isStasis).toBe(true);
      tick(32);
      expect(escort.status.striking).toBe(false);
      expect(escort.status.lamps).toBe(3);
    }
  });

  it('cannot reset a fired post by withdrawing and redeploying',()=>{
    expect(escort.togglePost()).toBeUndefined();
    escort.start(true);
    tick(45);
    const time=escort.status.guardRemaining;
    expect(time).toBeGreaterThan(19);
    expect(escort.togglePost()).toBe(false);
    expect(escort.togglePost()).toBe(true);
    expect(escort.status.guardRemaining).toBe(time);
    expect(enemies()[0].state.isBound).toBe(true);
  });

  it('cannot hit a lamp through a blocker during windup',()=>{
    escort.start(false);
    for(let i=0;i<260 && !escort.status.striking;i++)step();
    expect(escort.status.striking).toBe(true);
    world.addStaticBox(escort.cart.clone().add(new V(-.8,.95,0)),new V(.1,.95,1.2),new Group(),'临时掩体');
    tick(45);
    expect(escort.status.lamps).toBe(3);
    expect(escort.status.striking).toBe(false);
  });

  it('travels with the player, allows two leaks, and restores the parked cart from completed state alone',()=>{
    escort.start(false);
    let outcome:EscortOutcome|undefined;
    const seen=new Set<string>();
    // Use the same energy costs, shot rays, damage and kill refunds as play.
    world.callbacks.onSpRefill=(phase,value)=>player.energy.refill(phase,value);
    for(let i=0;i<3100 && !outcome;i++){
      player.position.copy(escort.cart);
      outcome=step();
      const e=enemies()[0];
      if(escort.status.lamps===1 && e && i%10===0){
        const at=world.getBodyPos(e);
        seen.add(e.state.traits.has('Armored') ? 'guard' : at.x<escort.cart.x ? 'bridge' : 'alley');
        aim(e,'thermal');
      }
    }
    expect(seen).toEqual(new Set(['guard','bridge','alley']));
    expect(outcome).toBe('success');
    expect(escort.status.lamps).toBe(1);
    expect(escort.status.wave).toBe(3);
    expect(enemies()).toHaveLength(0);
    escort.reset(player);
    escort.update(dt,player,'complete',1);
    const bulb=(n:number)=>(world.scene.getObjectByName('车灯 '+n) as Mesh<BufferGeometry,MeshBasicMaterial>).material.color.getHex();
    expect(bulb(1)).toBe(0xffe888);
    expect(bulb(2)).toBe(0x444c50);
    expect(bulb(3)).toBe(0x444c50);
    expect(world.scene.getObjectByName('三灯手推车')?.position.x).toBe(street.to);
    expect(world.scene.getObjectByName('旧城 · 候车牌 07')?.visible).toBe(false);
    escort.update(dt,player,'hidden');
    expect(world.scene.getObjectByName('暖窗 · 末班车')?.visible).toBe(false);
    expect(world.scene.children.filter(m=>m.name==='暖窗 · 末班车')).toHaveLength(1);
  });

  it('allows an empty-SP escort with the bridge post and timed melee spins',()=>{
    escort.start(true);
    for(let i=0;i<25;i++)player.energy.trySpend('thermal','t1');
    expect(player.energy.getSp('thermal')).toBe(0);
    player.activePhase='thermal';
    const caster=new ArtsCaster(player);
    let outcome:EscortOutcome|undefined;
    let swings=0;
    for(let i=0;i<3100 && !outcome;i++){
      player.position.copy(escort.cart).add(new V(0,0,1));
      outcome=step();
      if(i%14===0 && enemies().some(e=>world.getBodyPos(e).distanceTo(player.position)<4)){
        caster.update(dt,{lmbReleased:true,lmbHoldDuration:.5} as InputSnapshot);
        swings++;
      }
    }
    expect(swings).toBeGreaterThan(0);
    expect(outcome).toBe('success');
    expect(escort.status.lamps).toBe(3);
  });

  it('clears the field on defeat, walking out, and trial entry',()=>{
    escort.start(true);tick(43);
    player.hp=0;
    expect(step()).toBe('down');
    expect(enemies()).toHaveLength(0);
    player.hp=1;
    player.position.set(0,0,0);
    escort.start(false);
    expect(tick(202)).toBe('left');
    player.position.copy(escortPost);
    escort.start(false);tick(43);
    escort.update(dt,player,'hidden');
    expect(escort.active).toBe(false);
    expect(enemies()).toHaveLength(0);
  });
});

describe('R42 · actual escort commands',()=>{
  it('holds one hit in reserve without granting a kill or duplicating a charge',()=>{
    escort.startSecond('solo');
    const h=escort.crew!;
    expect(escort.command('counter',player)).toBe(false);
    h.credit();h.credit();h.credit();
    expect(escort.command('counter',player)).toBe(false);
    expect(escort.command('rescue',player)).toBe(true);
    expect(escort.command('rescue',player)).toBe(false);
    for(let i=0;i<500 && h.reserve;i++)step();
    expect(h.linked).toBe('rescue');
    expect(h.reserve).toBe(false);
    expect(h.charge).toBe(0);
    expect(escort.status.lamps).toBe(3);
    expect(world.callbacks.onSpRefill).not.toHaveBeenCalled();
    escort.reset(player);
    expect(escort.crew).toBeUndefined();
    expect(enemies()).toEqual([]);
  });
  it('counter requires a visible, reachable target and commits the gauge exactly once',()=>{
    escort.startSecond('solo');
    const h=escort.crew!;
    h.credit();h.credit();h.credit();
    tick(45);
    player.position.x=118;
    expect(escort.command('counter',player)).toBe(false);
    player.position.copy(escortPost);
    const wall=world.addStaticBox(new V(98,1,23),new V(.25,1,4),new Group(),'挡板');
    world.world.updateSceneQueries();
    expect(escort.command('counter',player)).toBe(false);
    world.retireBody(wall);
    world.world.updateSceneQueries();
    expect(escort.command('counter',player)).toBe(true);
    expect(h.charge).toBe(0);
    expect(escort.command('counter',player)).toBe(false);
    tick(3);
    expect(enemies()).toEqual([]);
    expect(h.charge).toBe(1);
  });
  it.each(['solo','astra','guide'] as const)('escorts the mechanic and cart through both approaches with %s',partner=>{
    escort.startSecond(partner);
    const h=escort.crew!;
    h.order('shield','bridge');h.order('watch','alley');
    let outcome:EscortOutcome|undefined,post=false,assist=false;
    const caster=new ArtsCaster(player);
    for(let i=0;i<2650 && !outcome;i++){
      if(h.waiting){
        player.position.copy(h.rivet);
        expect(h.check(player.position)).toBe(true);
      }
      player.position.copy(escort.cart).add(new V(0,0,1));
      outcome=step();
      post ||= !!h.duties.shield.cooldown && !!h.duties.watch.cooldown;
      assist ||= !!h.support;
      if(i%14===0 && enemies().some(e=>world.getBodyPos(e).distanceTo(player.position)<4))
        caster.update(dt,{lmbReleased:true,lmbHoldDuration:.5} as InputSnapshot);
    }
    expect(post).toBe(true);
    expect(assist).toBe(partner!=='solo');
    expect(h.rivet.x).toBe(121.5);
    expect(outcome).toBe('success');
    expect(enemies()).toEqual([]);
  });
});

it('pools the visible squad and removes duty figures on recall, retreat and trial entry',()=>{
  escort.startSecond('guide');
  const h=escort.crew!;
  h.order('watch','alley'); h.order('shield','bridge');
  tick(5);
  const watch=world.scene.getObjectByName('夜班 · 瞭望岗')!;
  expect(watch.position.x).toBe(126);
  expect(watch.visible).toBe(true);
  h.order('watch',null);step();
  expect(watch.visible).toBe(false);
  escort.reset(player);
  escort.update(dt,player,'complete',1,true);
  expect(watch.parent!.visible).toBe(false);
  expect(world.scene.getObjectByName('旧城 · 候车牌 07')!.visible).toBe(true);
  escort.startSecond('solo');step();
  expect(world.scene.getObjectByName('夜班 · 瞭望岗')).toBe(watch);
  escort.update(dt,player,'hidden');
  expect(world.scene.getObjectByName('暖窗 · 末班车')!.visible).toBe(false);
});

describe('R43 staffed crossings',()=>{
  it.each(['steps','crate','bypass'] as const)('uses physical gates and resolves %s with a rested crew',route=>{
    escort.startSecond('solo',{route,meal:true,crew:{kitchen:'baker',inspect:'rivet',east:'patrol'}});
    const h=escort.crew!,caster=new ArtsCaster(player);
    expect(h.charge).toBe(2);
    let outcome:EscortOutcome|undefined,stops=0;
    for(let i=0;i<2300&&!outcome;i++){
      if(h.waiting){
        stops++;
        if(route==='bypass')expect(h.check(h.rivet)).toBe(false);
        player.position.copy(h.meeting);
        expect(h.check(player.position)).toBe(true);
      }else player.position.copy(escort.cart).add(new V(0,0,1));
      outcome=step();
      if(i===2)expect(world.scene.getObjectByName('东巷 · 防撞挡板')!.visible).toBe(route==='crate');
      if(i%13===0&&enemies().some(e=>world.getBodyPos(e).distanceTo(player.position)<4))
        caster.update(dt,{lmbReleased:true,lmbHoldDuration:.5} as InputSnapshot);
    }
    expect(h.shattered).toBe(route==='crate');
    expect(stops).toBe(route==='steps'?0:1);
    expect(outcome).toBe('success');
    expect(enemies()).toEqual([]);
  });
});

it('R47 detour installs real cover only for its own trip and cleans it up across retries',()=>{
  const before=world.bodyByHandle.size;
  for(const pace of ['bend','classic','bend'] as const){
    escort.start(false,pace);step();
    expect(world.bodyByHandle.size).toBe(before+Number(pace==='bend'));
    expect(!!world.scene.getObjectByName('施工围挡 · 北侧绕行')).toBe(pace==='bend');
    escort.reset(player);
    expect(world.bodyByHandle.size).toBe(before);
    expect(world.scene.getObjectByName('施工围挡 · 北侧绕行')).toBeUndefined();
  }
});
it('R47 the resident actually intercepts a pursuer, then the line waits for an answer',()=>{
  escort.startSecond('solo',{last:true,route:'steps',meal:false,crew:{kitchen:'baker',inspect:'rivet',east:'patrol'}});
  const h=escort.crew!,caster=new ArtsCaster(player);
  let outcome:EscortOutcome|undefined,answered=false;
  for(let i=0;i<2200&&!outcome;i++){
    player.position.copy(escort.cart).add(new V(0,0,1));
    outcome=step();
    if(h.atDoor){
      expect(h.relieved).toBe(true);
      expect(h.rivet.x).toBeLessThan(escort.cart.x);
      expect(h.rivet.x).toBeLessThan(121.13);
      expect(h.reliefShots).toBeGreaterThan(0);
      expect(world.scene.getObjectByName('收工班 · 东巷接防')!.visible).toBe(true);
      expect(outcome).toBeUndefined();
      h.door='waited';answered=true;
    }
    if(i%13===0&&enemies().some(e=>world.getBodyPos(e).distanceTo(player.position)<4))
      caster.update(dt,{lmbReleased:true,lmbHoldDuration:.5} as InputSnapshot);
  }
  expect(answered).toBe(true);expect(outcome).toBe('success');
  expect(h.rivet.x).toBe(121.5);
});
