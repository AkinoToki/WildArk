import RAPIER from '@dimforge/rapier3d-compat';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PerspectiveCamera, Group, Quaternion, Scene, Vector3 } from 'three';
import { PhysicsWorld, type SandboxBody } from '../src/physics/PhysicsWorld';
import { BOWLING_LANE, BOWLING_RESET, BowlingTrial } from '../src/sandbox/BowlingTrial';
import { SoundSynth } from '../src/core/SoundSynth';
import type { InputSnapshot } from '../src/core/InputManager';
import { PlayerController } from '../src/player/PlayerController';
import { EnergyCircuit, PHASE_CONFIGS } from '../src/arts/EnergyCircuit';

let physics: PhysicsWorld, trial: BowlingTrial, actor: Parameters<BowlingTrial['reset']>[0];
let crates: SandboxBody[], targets: SandboxBody[], crystals: SandboxBody[];
const forward = new Vector3(0,0,1);
const {deckHeight,lipZ,run,rampAngle} = BOWLING_LANE;
const q = new Quaternion().setFromAxisAngle(new Vector3(1,0,0),rampAngle);

beforeEach(async () => {
  physics = new PhysicsWorld(new Scene(), {
    onReactionLog:vi.fn(), onSound:vi.fn(), onSpRefill:vi.fn(), onFloatingNumber:vi.fn()
  });
  await physics.init();
  physics.addStaticBox(new Vector3(24,-.5,-5), new Vector3(45,.5,45),new Group(),'草地',[]);
  physics.addStaticBox(new Vector3(24,deckHeight/2,lipZ-3), new Vector3(5,deckHeight/2,3),new Group(),'高台',[]);
  physics.addStaticBox(new Vector3(0,-.4,run/2).applyQuaternion(q).add(new Vector3(24,deckHeight,lipZ)),
    new Vector3(5,.4,run/2),new Group(),'斜坡',[],q);
  trial = new BowlingTrial(physics);
  trial.mount();
  actor = {position:new Vector3().copy(BOWLING_RESET),hp:5,locomotion:'grounded',lockedTarget:null};
  crates = physics.bodies.filter(b=>b.state.label === '重型源石箱');
  targets = physics.bodies.filter(b=>b.state.traits.has('CombatUnit'));
  crystals = physics.bodies.filter(b=>b.state.traits.has('VolatileOriginium'));
});
afterEach(()=>physics.world.free());

function advance(ticks: number) {
  for(let i=0;i<ticks;i++) physics.step(1/60);
}

describe('冰道保龄球', () => {
  it('keeps a pin lit once and retains the fastest first contact',()=>{
    // Hit the armoured middle target first, then hit the same pin again.
    const target = targets[1];
    const strike = (crate: SandboxBody,speed: number) => {
      const pos = physics.getBodyPos(target);
      crate.body.setTranslation(pos.add(new Vector3(0,0,-1.48)),true);
      crate.body.setLinvel({x:0,y:0,z:speed},true);
      advance(4);
    };
    strike(crates[0],8);
    expect(trial.pins).toEqual([false,true,false]);
    const first = trial.peakSpeed;
    expect(first).toBeGreaterThan(6);
    physics.retireBody(crates[0]);
    target.body.setLinvel({x:0,y:0,z:0},true);
    strike(crates[1],15);
    expect(trial.hits).toBe(1);
    expect(trial.peakSpeed).toBe(first);
    expect(trial.complete).toBe(false);
  });

  it.each([true,false])('sends three cases down the actual ramp with one spin, ice laid = %s',ice=>{
    advance(120);
    const sound = new SoundSynth();
    sound.enabled = false;
    const player = new PlayerController(physics.scene,new PerspectiveCamera(),physics,new EnergyCircuit(),sound);
    const tick = (buttons:Partial<InputSnapshot>,frames=1)=>{
      for(let i=0;i<frames;i++){
        player.update(1/60,{moveX:0,moveZ:0,mouseDX:0,mouseDY:0,selectSlot:null,...buttons} as InputSnapshot,false);
        physics.step(1/60);
      }
    };
    player.position.copy(BOWLING_RESET);
    player.yaw=Math.PI;
    tick({},5);
    tick({moveZ:-1,jumpPressed:true});
    tick({moveZ:-1},13);
    tick({},28);
    expect(player.locomotion).toBe('grounded');
    expect(player.position.y).toBeCloseTo(6,2);
    // From the central crate face south, cover the slope from far to near.
    if(ice) for (const pitch of [.316,.393,.449,.541,.715,1.01]) {
      player.pitch=pitch;
      tick({aimHeld:true,selectSlot:2},20);
      tick({aimHeld:true,lmbReleased:true});
    }
    expect(physics.patches).toHaveLength(ice ? 6 : 0);
    expect(trial.hits).toBe(0);
    expect(trial.motion).toBe('ready');
    tick({selectSlot:3,lmbHeld:true},28);
    tick({lmbReleased:true,lmbHoldDuration:.46});
    tick({},6);
    expect(trial.motion).toBe('sliding');
    tick({},174);
    expect(trial.hits).toBe(ice ? 3 : 0);
    expect(trial.complete).toBe(ice);
    expect(trial.pins).toEqual([ice,ice,ice]);
    if (ice) expect(trial.peakSpeed).toBeGreaterThan(9);
    else expect(crates.every(crate => crate.body.translation().z < -10)).toBe(true);
    expect(trial.reset(actor)).toBe('reset');
    expect(trial.hits).toBe(0);
    expect(trial.peakSpeed).toBe(0);
    expect(trial.complete).toBe(false);
  });

  it('selects minimum friction only for the marked cargo while crossing ice',()=>{
    const decoy = physics.addDynamicBox(new Vector3(21.5,5.2,-23.5),new Vector3(.8,.8,.8),new Group(),
      '重型源石箱',['MovableBody'],5,3);
    const { Min, Average } = RAPIER.CoefficientCombineRule;
    advance(1);
    expect(crates[0].collider.frictionCombineRule()).toBe(Average);
    physics.spawnSurfacePatch('ice_slide',new Vector3(21.5,4.4,-22.5),new Vector3(0,1,0));
    advance(1);
    expect(crates[0].collider.frictionCombineRule()).toBe(Min);
    expect(decoy.collider.frictionCombineRule()).toBe(Average);
    physics.patches[0].remainingSec = 0;
    advance(2);
    expect(crates[0].collider.frictionCombineRule()).toBe(Average);
  });

  it('rejects a fast near miss and a slow, real collision',()=>{
    // Inside the old 2.25m centre test but the box and the pin never touch.
    crates[0].body.setTranslation({x:20.5,y:.8,z:0},true);
    crates[0].body.setLinvel({x:0,y:0,z:16},true);
    crates[2].body.setTranslation({x:26,y:.8,z:1.65},true);
    crates[2].body.setLinvel({x:0,y:0,z:3.8},true);
    advance(25);
    expect(crates[0].body.translation().z).toBeGreaterThan(3);
    expect(targets[0].state.hp).toBe(targets[0].state.maxHp);
    expect(targets[2].body.translation().z).toBeGreaterThan(3.01);
    expect(trial.hits).toBe(0);
  });

  it('ignores a matching but foreign crate, a lethal direct blow and a nearby blast',()=>{
    const decoy = physics.addDynamicBox(new Vector3(22,.8,0),new Vector3(.8,.8,.8),new Group(),
      '重型源石箱',['MovableBody'],5,3);
    decoy.body.setLinvel({x:0,y:0,z:15},true);
    advance(18);
    expect(targets[0].state.hp).toBeLessThan(targets[0].state.maxHp);
    physics.applyStimulusToBody(targets[2],{...PHASE_CONFIGS.kinetic.t0,phase:'kinetic',tier:'t0',baseDamage:400},forward);
    expect(targets[2].state.destroyed).toBe(true);
    physics.triggerExplosion(new Vector3(24,1,5),6.2,34,'thermal');
    advance(30);
    expect(targets[1].state.hp).toBeLessThan(targets[1].state.maxHp);
    expect(trial.hits).toBe(0);
    expect(trial.peakSpeed).toBe(0);
  });

  it('requires a supported operator on the reset disc and never spawns inside foreign cargo',()=>{
    expect(trial.reset({...actor,locomotion:'airborne'})).toBe('away');
    expect(trial.reset({...actor,hp:0})).toBe('away');
    expect(trial.reset({...actor,position:new Vector3(24,4.4,-21.5)})).toBe('away');
    expect(trial.reset({...actor,position:new Vector3(24,0,-24.8)})).toBe('away');
    crates[0].body.setTranslation({x:18,y:2,z:0},true);
    const ice = physics.spawnIceCube(new Vector3(21.5,4.4,-21.5));
    expect(trial.reset(actor)).toBe('blocked');
    expect(physics.bodies).toContain(crates[0]);
    expect(ice.state.destroyed).toBe(false);
    ice.body.setTranslation({x:10,y:2,z:0},true);
    expect(trial.reset(actor)).toBe('reset');
    expect(physics.bodies).toContain(ice);
    expect(physics.bodies).not.toContain(crates[0]);
  });

  it('re-racks only this lane, clearing locks, links, stasis and local fields without leaking bodies or giving SP',()=>{
    const friend = physics.addDynamicBox(new Vector3(-12,.8,0),new Vector3(.8,.8,.8),new Group(),
      '木箱',['MovableBody'],5,3);
    const count = physics.bodies.length;
    physics.destroyBody(crystals[0]);
    physics.applyStimulusToBody(crates[0],{...PHASE_CONFIGS.kinetic.t2, phase:'kinetic', tier:'t2'},forward);
    expect(crates[0].stasisCage?.parent).toBe(physics.scene);
    physics.tryLinkBioTether(crates[1]);
    physics.tryLinkBioTether(friend);
    physics.tryLinkBioTether(targets[2]);
    actor.lockedTarget = targets[0];
    const up = new Vector3(0,1,0);
    physics.spawnSurfacePatch('repulsion_pad',new Vector3(24,4.4,-21.5),up);
    physics.spawnSurfacePatch('ice_slide',new Vector3(-10,0,5),up);
    for (let i=0;i<4;i++) {
      expect(trial.reset(actor)).toBe('reset');
      expect(physics.bodies).toHaveLength(count);
      expect(physics.bodyByHandle.size).toBe(count);
      expect(physics.world.bodies.len()).toBe(count);
      expect(physics.world.colliders.len()).toBe(count);
      expect(physics.bodies.filter(b=>b.state.traits.has('VolatileOriginium'))).toHaveLength(2);
      expect(physics.bodies.every(b=>!b.state.destroyed && !b.state.isStasis)).toBe(true);
      advance(3);
    }
    expect(physics.tethers).toHaveLength(0);
    expect(physics.pendingTetherTarget).toBeNull();
    expect(physics.patches.map(p=>p.kind)).toEqual(['ice_slide']);
    expect(physics.bodies).toContain(friend);
    expect(actor.lockedTarget).toBeNull();
    expect(physics.callbacks.onSpRefill).not.toHaveBeenCalled();
    expect(crates[0].stasisCage?.parent).toBeFalsy();
    expect(targets[0].onMomentumHit).toBeUndefined();
  });
});
