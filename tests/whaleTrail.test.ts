import { afterEach, describe, expect, it, vi } from 'vitest';
import { Vector3 } from 'three';
import type { InputSnapshot } from '../src/core/InputManager';
import { WhaleTrail, stations, windRing, trailGuide } from '../src/east/WhaleTrail';
import { WhaleView } from '../src/east/WhaleView';
import { whalePosition } from '../src/east/WhaleOrbit';

afterEach(()=>vi.unstubAllGlobals());
const off={temperature:0,isBurning:false,destroyed:false};
const lit={...off,isBurning:true,temperature:65};
const ice={...off,temperature:-65};
const input=(p:Partial<InputSnapshot>={})=>p as InputSnapshot;
const flyer=()=>({hp:100,locomotion:'airborne' as const,position:new Vector3(windRing.x,windRing.y-1.1,windRing.z),velocity:new Vector3(0,8,0)});

describe('候鲸航线',()=>{
  it('only latches real reactions held for a continuous 0.4 seconds, once per site',()=>{
    const trail=new WhaleTrail(),actor=flyer();
    actor.position.copy(stations[0]);
    for(let i=0;i<100;i++)trail.step(.02,actor,off,off);
    expect(trail.count).toBe(0);
    trail.step(.25,actor,lit,ice);
    trail.step(.04,actor,{...lit,destroyed:true},{...ice,temperature:-59});
    expect(trail.charge).toEqual([0,0,0]);
    expect(trail.step(.25,actor,lit,ice)).toBe(0);
    expect(trail.step(.16,actor,lit,ice)).toBe(5);
    expect(trail.step(.5,actor,lit,ice)).toBe(0);
    expect(trail.count).toBe(2);
    expect(trailGuide(trail,actor.position).name).toBe(stations[1].name);
  });

  it('rejects hovering, downward travel, standing, death, teleport and a skim outside the aperture',()=>{
    const trail=new WhaleTrail();
    for(const kind of ['hover','descend','stand','dead','teleport','edge']){
      const actor=flyer();
      if(kind==='edge')actor.position.x+=windRing.radius+.1;
      if(kind==='descend')actor.position.y+=1;
      trail.reset();
      trail.step(.04,actor,off,off);
      actor.position.y+=kind==='descend'?-1:kind==='teleport'?9:.53;
      if(kind==='dead')actor.hp=0;
      if(kind==='hover')actor.velocity.y=0;
      trail.step(.04,kind==='stand'?{...actor,locomotion:'grounded'}:actor,off,off);
      expect(trail.count,kind).toBe(0);
    }
  });

  it('uses the intersection of the movement segment and ring, independently of update rate',()=>{
    for(const dt of [1/30,1/60,1/120]){
      const actor=flyer(),trail=new WhaleTrail();
      actor.position.x+=1.7;
      actor.position.y-=1;
      let events=0;
      for(let i=0;i<50;i++){
        events+=trail.step(dt,actor,off,off);
        actor.position.addScaledVector(actor.velocity,dt);
      }
      expect(events).toBe(2);
      expect(trail.complete).toBe(false);
    }
  });

  it('archives only the sighting, not puzzle progress, including private sessions',()=>{
    for(const denied of [false,true]){
      const store=new Map<string,string>();
      vi.stubGlobal('localStorage',{
        getItem:(key:string)=>store.get(key),
        setItem:(key:string,val:string)=>{if(denied)throw new Error('disabled');store.set(key,val);}
      });
      const trail=new WhaleTrail(),actor=flyer();
      trail.step(.04,actor,off,off);
      actor.position.y+=.4;
      trail.step(.04,actor,off,off);
      trail.step(.41,actor,lit,ice);
      expect(trail.complete).toBe(true);
      expect(trail.unlocked).toBe(true);
      trail.reset();
      expect(trail.count).toBe(0);
      expect(trail.unlocked).toBe(true);
      expect(new WhaleTrail().unlocked).toBe(!denied);
      expect(new WhaleTrail().complete).toBe(false);
    }
  });
});

describe('观鲸镜头',()=>{
  it('requires explicit consent and yields as soon as gameplay, reset or loss of eligibility resumes',()=>{
    const viewer=new WhaleView();
    const press=input({watchPressed:true});
    expect(viewer.frame(press,.01,1,false)).toBeUndefined();
    expect(viewer.frame(input(),.01,1,true)).toBeUndefined();
    for(const stop of [press,input({resetPressed:true}),input({moveZ:1}),input({aimHeld:true}),input({tabHeld:true})]){
      expect(viewer.frame(press,.02,1,true)).toBeDefined();
      expect(viewer.frame(stop,.02,1,true)).toBeUndefined();
      expect(viewer.time).toBe(0);
    }
    viewer.frame(press,.02,1,true);
    expect(viewer.frame(input(),.02,1,false)).toBeUndefined();
  });
  it('resumes the ongoing flight instead of restarting the orbit when the player reopens the view',()=>{
    const viewer=new WhaleView();
    const press=input({watchPressed:true});
    viewer.frame(press,.02,1,true,33);
    expect(viewer.time).toBeCloseTo(33.02);
    viewer.frame(press,.02,1,true,33.02);
    viewer.frame(press,.02,1,true,43);
    expect(viewer.time).toBeCloseTo(43.02);
  });
  it('follows a full circuit without losing the head or flukes in narrow or wide windows',()=>{
    for(const aspect of [.46,1,16/9,2.2]){
      const viewer=new WhaleView();
      for(let i=0;i<195;i++){
        const camera=viewer.frame(input({watchPressed:i===0}),.5,aspect,true)!;
        camera.updateMatrixWorld();
        const p=whalePosition(new Vector3(),viewer.time);
        const a=viewer.time*.065;
        const dir=new Vector3(Math.cos(a)*(17-14*Math.sin(a)),0,5.5*Math.sin(a)).normalize();
        for(const offset of [-15,0,16]){
          const projection=p.clone().addScaledVector(dir,offset).project(camera);
          expect(Math.abs(projection.x)).toBeLessThan(.99);
          expect(Math.abs(projection.y)).toBeLessThan(.97);
          expect(projection.z).toBeLessThan(1);
        }
      }
    }
  });
});
