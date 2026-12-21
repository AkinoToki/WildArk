import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {Group,PerspectiveCamera,Scene,Vector3 as V} from 'three';
import {EnergyCircuit} from '../src/arts/EnergyCircuit';
import {canCombatUnitAct} from '../src/arts/ChemistryEngine';
import {FieldEnemies} from '../src/combat/FieldEnemies';
import {SoundSynth} from '../src/core/SoundSynth';
import {PhysicsWorld,type SandboxBody} from '../src/physics/PhysicsWorld';
import {PlayerController} from '../src/player/PlayerController';
import {Traversal} from '../src/player/Traversal';
import {ShoreChannel,shoreMouth,shorePatrol} from '../src/recovery/world/ShoreChannel';
import {createRecoveryWorld} from '../src/recovery/sim/engine';

let physics:PhysicsWorld, enemies:FieldEnemies, player:PlayerController, channel:ShoreChannel;
const front=new V(0,0,1);
const snapshot=()=>createRecoveryWorld();
beforeEach(async ()=>{
  const scene=new Scene();
  physics=new PhysicsWorld(scene,{
    onSound:vi.fn(),onReactionLog:vi.fn(),onFloatingNumber:vi.fn(),onSpRefill:vi.fn(),
    onImpact:vi.fn(),onBrittleFracture:body=>channel.record(body),
  });
  await physics.init();
  physics.addStaticBox(new V(0,-1,0),new V(48,1,55),new Group(),'ground');
  channel=new ShoreChannel(physics);
  channel.mount();
  enemies=new FieldEnemies(physics);
  enemies.reset(channel);
  physics.world.updateSceneQueries();
  const sound=new SoundSynth();sound.enabled=false;
  vi.spyOn(sound,'playCarapace');
  player=new PlayerController(scene,new PerspectiveCamera(),physics,new EnergyCircuit(),sound);
  player.position.set(shoreMouth.x,0,8.55);
});
afterEach(()=>physics.world.free());

function frame(hz:number,between?:(body:SandboxBody)=>void,boss=false) {
  const dt=1/hz;
  player.damage.beginFrame(dt);
  enemies.beforeStep(dt,player,boss,false);
  physics.step(dt,player.damage);
  between?.(enemies.patrol.body);
  enemies.afterStep(dt,player);
}
function wind(hz:number,offset=0) {
  const ai=enemies.patrol.ai;
  player.position.x+=offset;
  for(let i=0;i<hz*.55;i++)frame(hz);
  expect(ai.action).toBe('telegraph');
  expect(ai.locked).toBe(true);
  expect(channel.gate?.fractured).toBeFalsy();
  player.position.x+=4.2;
  player.locomotion='rolling';
}
function run(hz:number,n=1){
  for(let i=0;i<hz*n;i++)frame(hz);
}
describe.each([30,60])('physical lunge at %i Hz',hz=>{
  it('locks the last heading, crosses a cleared lane and breaks only the real gate once',()=>{
    const {ai,body}=enemies.patrol;
    expect(physics.getBodyPos(body).z).toBeCloseTo(shorePatrol.z);
    wind(hz);
    const yaw=ai.yaw;
    run(hz,.8);
    expect(ai.yaw).toBeCloseTo(yaw);
    expect(channel.gate?.fractured).toBe(true);
    expect(player.sound.playCarapace).toHaveBeenCalledTimes(1);
    expect(player.sound.playCarapace).toHaveBeenCalledWith(false,true);
    expect(player.hp).toBe(player.maxHp);
    expect(ai.action).toBe('stumble');
    expect(canCombatUnitAct(body.state)).toBe(false);
    const save=snapshot();
    expect(channel.flush(save)).toBe(true);
    expect(channel.flush(save)).toBe(false);
    expect(save.homestead?.channelCleared).toBe(true);
    run(hz,1.6);
    expect(body.state.isStaggered).toBe(false);
    expect(ai.action).toBe('patrol');
  });
  it('recognizes a real edge contact but does not turn it into a head-on rock break',()=>{
    wind(hz,1.12);
    run(hz,.75);
    expect(channel.gate?.fractured).toBeFalsy();
    expect(enemies.patrol.ai.action).toBe('graze');
    expect(player.sound.playCarapace).toHaveBeenCalledWith(false,false);
    expect(enemies.patrol.body.state.isStaggered).toBeFalsy();
  });
  it('falls short when baited one step farther aside',()=>{
    player.position.z=7.6;
    wind(hz,1.57);
    run(hz,.65);
    expect(enemies.patrol.ai.action).toBe('recover');
    expect(player.sound.playCarapace).not.toHaveBeenCalled();
    expect(channel.gate?.fractured).toBeFalsy();
  });
  it.each(['shore','rift'] as const)('hits T2 ice once, opens a counter and recovers at %s',which=>{
    const unit=which==='shore'?enemies.patrol:enemies.riftGuards[0];
    const {body,ai}=unit, x=ai.homeX,z=ai.homeZ;
    player.position.set(x,0,z+4.18);
    const ice=physics.spawnIceCube(new V(x,0,z+2.7));
    physics.world.updateSceneQueries();
    for(let i=0;i<hz*1.34;i++)frame(hz);
    expect(ice.state.destroyed).toBe(false);
    expect(ai.action).toBe('stumble');
    expect(body.state.isStaggered).toBe(true);
    expect(player.sound.playCarapace).toHaveBeenCalledTimes(1);
    expect(player.sound.playCarapace).toHaveBeenCalledWith(true,true);
    expect(player.hp).toBe(player.maxHp);
    const hp=body.state.hp;
    physics.applyStimulusToBody(body,{phase:'thermal',tier:'t0',thermalDelta:0,kineticImpulse:0,baseDamage:10},front);
    expect(hp-body.state.hp).toBe(16);
    player.position.set(0,0,22);
    run(hz,1.55);
    expect(body.state.isStaggered).toBe(false);
    expect(canCombatUnitAct(body.state)).toBe(true);
  });
  it('cannot break rock through a solid wall',()=>{
    wind(hz);
    physics.addStaticBox(new V(shoreMouth.x,1,8.97),new V(1,1,.1),new Group(),'wall');
    run(hz,.85);
    expect(player.sound.playCarapace).not.toHaveBeenCalled();
    expect(channel.gate?.fractured).toBeFalsy();
  });
  it('does not grant a counter for a stasis-held water platform in the same lane',()=>{
    wind(hz);
    const floe=physics.spawnIceFloe(new V(shoreMouth.x,.16,7.5));
    physics.applyStimulusToBody(floe,{phase:'kinetic',tier:'t2',thermalDelta:0,kineticImpulse:0,baseDamage:0},front);
    expect(floe.state.isStasis).toBe(true);
    let touched=false;
    for (let i=0;i<hz*.8;i++) frame(hz,b=>{
      physics.world.contactPair(b.collider,floe.collider,m=>{if (m.numSolverContacts()) touched=true;});
    });
    expect(touched).toBe(true);
    expect(player.sound.playCarapace).not.toHaveBeenCalled();
    expect(enemies.patrol.body.state.isStaggered).toBeFalsy();
    expect(channel.gate?.fractured).toBeFalsy();
  });
  it('cannot borrow the charge from a slow shove during an open strike window',()=>{
    wind(hz);
    // Four centimetres of clearance to make sure even the capped speed
    // actually reaches the face before the hit window closes.
    enemies.patrol.body.body.setTranslation(new V(shoreMouth.x,.47,9.31),true);
    physics.world.updateSceneQueries();
    let touched=false;
    for (let i=0;i<hz*.7;i++) {
      const dt=1/hz;
      enemies.beforeStep(dt,player,false,false);
      const {ai,body}=enemies.patrol;
      if (ai.lunging && body.body.translation().z>8.55) {
        body.body.setLinvel(new V(0,0,4),true);
      }
      physics.step(dt,player.damage);
      physics.world.contactPair(body.collider,channel.gate!.collider,m=>{
        if (m.numSolverContacts() && body.prevVel.z<=4) touched=true;
      });
      enemies.afterStep(dt,player);
    }
    expect(touched).toBe(true);
    expect(channel.gate?.fractured).toBeFalsy();
    expect(player.sound.playCarapace).not.toHaveBeenCalled();
  });
  it('tracks only the first beat and accepts a bind at launch before damage',()=>{
    const {body,ai}=enemies.patrol;
    player.position.x+=1;
    run(hz,.12);
    expect(ai.locked).toBe(false);
    expect(ai.yaw).toBeGreaterThan(.15);
    player.position.x-=1;
    run(hz,.36);
    expect(ai.locked).toBe(true);
    expect(Math.abs(ai.yaw)).toBeLessThan(.05);
    let interrupted=false;
    for(let i=0;i<hz;i++) frame(hz,()=>{
      if (!ai.lunging || interrupted) return;
      interrupted=true;
      physics.applyStimulusToBody(body,{phase:'bio',tier:'t1',thermalDelta:0,kineticImpulse:0,baseDamage:0},front);
    });
    expect(interrupted).toBe(true);
    expect(ai.action).toBe('stopped');
    expect(player.hp).toBe(player.maxHp);
    expect(channel.gate?.fractured).toBeFalsy();
    expect(player.sound.playCarapace).not.toHaveBeenCalled();
  });
  it.each(['bound','dead','frozen','silent','pushed'] as const)('cancels same-step %s at a confirmed contact',stop=>{
    wind(hz);
    const rock=channel.gate!;
    let done=false;
    for(let i=0;i<hz && !done;i++)frame(hz,body=>{
      physics.world.contactPair(body.collider,rock.collider,m=>{if(m.numSolverContacts())done=true;});
      if (!done) return;
      if (stop==='bound') physics.applyStimulusToBody(body,{
        phase:'bio',tier:'t1',thermalDelta:0,kineticImpulse:0,baseDamage:0,
      },front);
      if (stop==='frozen') physics.applyStimulusToBody(body,{
        phase:'cryo',tier:'t1',thermalDelta:-100,kineticImpulse:0,baseDamage:0,
      },front);
      if (stop==='dead') physics.destroyBody(body);
      if (stop==='silent') physics.destroyBody(rock,true);
      if (stop==='pushed') body.prevVel.set(0,0,3);
    });
    expect(done).toBe(true);
    expect(rock.fractured).toBeFalsy();
    expect(channel.flush(snapshot())).toBe(false);
    expect(player.sound.playCarapace).not.toHaveBeenCalled();
  });
});

it('keeps the shore patrol out of the fields and distinct from Astra’s live range fighters',()=>{
  const unit=enemies.patrol;
  for(const [x,z] of [[0,22],[-8.5,20.5],[-7.1,6.55],[-3.8,12.55]]){
    player.position.set(x,0,z);
    for(let i=0;i<150;i++)frame(60,undefined,true);
    expect(unit.ai.action).toBe('patrol');
    expect(unit.body.state.destroyed).toBe(false);
    expect(physics.getBodyPos(unit.body).z).toBeLessThan(6);
  }
  player.position.set(shoreMouth.x,0,8.5);
  frame(60,undefined,true);
  expect(unit.ai.action).toBe('telegraph');
});

it('raises the boom at the low gate but never goes through a low roof',()=>{
  const motion=new Traversal(physics);
  const feet=new V(shoreMouth.x,0,9.42);
  const eye=feet.clone().add(new V(.28,5.7,7));
  motion.constrainCamera(feet,eye,false);
  expect(eye.z).toBeGreaterThan(14);
  physics.addStaticBox(new V(feet.x,2.34,11),new V(3,.15,4),new Group(),'ceiling');
  physics.world.updateSceneQueries();
  eye.set(feet.x+.28,5.7,feet.z+7);
  motion.constrainCamera(feet,eye,false);
  expect(eye.y).toBeLessThan(2.15);
  expect(eye.z).toBeLessThan(9.93);
});

it('finds headroom when backing into the pump tower and stays outside the high wall',()=>{
  const motion=new Traversal(physics);
  const feet=new V(-35,0,-4.296);
  physics.addStaticBox(new V(-35,2.3,-2),new V(1.9,2.3,1.9),new Group(),'tower');
  physics.world.updateSceneQueries();
  const eye=feet.clone().add(new V(.35,3.1,7.8));
  for(let i=0;i<30;i++){
    eye.lerp(new V(feet.x+.35,3.1,feet.z+7.8),.27);
    motion.constrainCamera(feet,eye,false);
    expect(eye.y).toBeGreaterThan(2.7);
    expect(eye.z).toBeLessThan(-4.04);
  }
});

it('changes patrol occupancy on import and never revives a defeated unit in place',()=>{
  const unit=enemies.patrol;
  const old=player.lockedTarget=unit.body;
  channel.patrolAvailable=false;
  frame(60);
  expect(old.removedSilently).toBe(true);
  expect(player.lockedTarget).toBeNull();
  channel.patrolAvailable=true;
  frame(60);
  expect(unit.body).not.toBe(old);
  expect(unit.body.state.destroyed).toBe(false);
  physics.destroyBody(unit.body);
  run(60,1);
  expect(unit.body.state.destroyed).toBe(true);
});
