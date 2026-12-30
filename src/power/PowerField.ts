import { Vector3 } from 'three';
import type { InputSnapshot } from '../core/InputManager';
import type { SoundSynth } from '../core/SoundSynth';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import type { PlayerController } from '../player/PlayerController';
import type { RecoveryController } from '../recovery/world/RecoveryController';
import type { ImpactFeedback } from '../visuals/ImpactFeedback';
import { PowerBodies } from './PowerBodies';
import { ensureGrid, type Point3, type PowerGrid } from './PowerGridSim';
import { HOP_SECONDS, PowerVisuals } from './PowerVisuals';
import { WirePullController, type WireEvent } from './WirePullController';
import { WireHud } from './WireHud';

/** Route only contextual actions. Never clear movement, look, roll, jump or
 * glide. A held click must be consumed through mouse-up, even after snapping. */
export class WireButtons {
  private left=false;
  private right=false;
  route(s:InputSnapshot,taken:boolean) {
    if(taken) {
      this.left=true;
      this.right=true;
      s.interactPressed=s.cyclePhasePressed=false;
      if(s.withdrawPressed)s.withdrawPressed=false;
    }
    if(this.left) {
      this.left=s.lmbHeld;
      s.lmbPressed=s.lmbHeld=s.lmbReleased=false;
      s.lmbHoldDuration=0;
    }
    if(this.right) {
      this.right=s.aimHeld;
      s.cancelTool=s.aimHeld=false;
    }
  }
}

export class PowerField {
  private readonly pull=new WirePullController();
  private readonly buttons=new WireButtons();
  private readonly colliders:PowerBodies;
  private readonly scene:PowerVisuals;
  private readonly hud:WireHud;
  private readonly reel=new Vector3();
  private grid?:PowerGrid;
  private pending?:WireEvent;
  private escape=false;
  private interactive=false;
  private readonly feet:Point3=[0,0,0];
  private readonly forward:[number,number]=[0,-1];
  get state(){return this.pull.state;}
  get telemetry(){return this.scene.telemetry;}
  get busy(){return this.state.active || this.state.reclaim>0;}
  constructor(app:HTMLElement,private readonly physics:PhysicsWorld,
              private readonly recovery:RecoveryController,private readonly player:PlayerController,
              private readonly sound:SoundSynth,private readonly feedback:ImpactFeedback) {
    this.colliders=new PowerBodies(physics);
    this.scene=new PowerVisuals(physics.scene);
    this.scene.root.visible=false;
    this.hud=new WireHud(app);
  }

  requestCancel(){this.escape=this.busy;}
  reset(){
    this.escape=false;
    this.pending=undefined;
    this.pull.cancel();
    this.hud.hide();
  }

  // The player and camera are in the active region's local frame. Only the
  // view and Rapier proxies change coordinates at a seam, never the graph.
  private locate() {
    const origin=this.physics.frame!.origin, p=this.player;
    this.feet[0]=p.position.x+origin.x;
    this.feet[1]=p.position.y;
    this.feet[2]=p.position.z+origin.z;
    this.forward[0]=-Math.sin(p.yaw);
    this.forward[1]=-Math.cos(p.yaw);
    this.colliders.sync(this.grid,origin,this.feet);
    return origin;
  }

  input(s:InputSnapshot,dt:number,formal:boolean,allowed:boolean) {
    const g=formal ? ensureGrid(this.recovery.state) : undefined;
    if(this.grid!==g) {
      this.reset();
      this.grid=g;
    }
    this.scene.root.visible=!!g;
    this.locate();
    this.interactive=allowed && !!g;
    const held=this.busy;
    if(!allowed || !g) {
      if(held || this.state.nearId || this.pending)this.reset();
      this.hud.hide();
      this.buttons.route(s,held);
      return;
    }
    const p=this.player;
    const event=this.pull.update(g,dt,{
      feet:this.feet,forward:this.forward,validSite:this.colliders.validSite,
      start:s.cyclePhasePressed,place:s.lmbPressed,snap:s.interactPressed,
      cancel:this.escape || !!s.cancelTool,reclaim:!!s.starHeld,
      grounded:p.locomotion==='grounded'||p.locomotion==='crouching',
    });
    this.escape=false;
    this.pending=event;
    this.buttons.route(s,held || this.busy || !!event);
    if(!event)return;
    if(event==='place'||event==='connect'||event==='remove') {
      this.locate();
      this.recovery.saveNow();
      this.feedback.relayClick();
      const depth=g.nodes.reduce((d,n)=>Math.max(d,n.hopDistance),0);
      this.sound.playRelay(depth,HOP_SECONDS,event==='remove');
    } else if(event==='start'||event==='cancel'||event==='break') {
      this.sound.playRelay(0,HOP_SECONDS,event!=='start');
    } else if(event==='switch')this.sound.playUiSwitch();
  }

  render(dt:number) {
    if(!this.grid)return;
    const origin=this.locate();
    const hand=this.player.group.localToWorld(this.reel.set(-.36,.7,.15));
    const g=this.grid;
    this.scene.update(g,this.state,this.feet,[hand.x+origin.x,hand.y,hand.z+origin.z],origin,dt,this.pending);
    if(this.interactive)this.hud.update(g,this.state,this.feet,this.forward,dt,this.pending,this.scene.motorRunning);
    this.pending=undefined;
  }
}
