import {describe, expect, it} from 'vitest';
import {Group,Vector3} from 'three';
import {atCourtSeat,courtHint,CourtView} from '../src/east/CourtView';
import {canal,deck} from '../src/east/CourtPlan';
import type {InputSnapshot} from '../src/core/InputManager';

function visitor():Parameters<typeof atCourtSeat>[0] {
  const position=new Vector3(126,deck.y,13.6),group=new Group();
  group.position.copy(position);
  group.rotation.y=.52;
  return {group,position,seated:false,locomotion:'grounded',hp:5,castTimer:0,swinging:false,chargeRatio:0};
}
const enter={interactPressed:true} as InputSnapshot;
const idle={} as InputSnapshot;
describe('空中水庭 · 休息',()=>{
  it('gives route hints without seating the visitor on another floor or during combat',()=>{
    const p=visitor(),v=new CourtView();
    p.position.set(136.9,.8,15.4);
    expect(courtHint(p)).toContain('攀');
    p.position.y=deck.y;
    p.position.z=13.6;
    expect(courtHint(p)).toContain('向西');
    expect(v.frame(p,enter,.01,1,true)).toBeUndefined();
    p.position.set(126,.01,13.6);
    expect(atCourtSeat(p)).toBe(false);
    p.position.y=deck.y;
    expect(courtHint(p)).toContain('坐下');
    expect(v.frame(p,enter,.01,1,false)).toBeUndefined();
    expect(v.frame(p,idle,.01,1,true)).toBeUndefined();
    for(const state of [{hp:0},{locomotion:'airborne' as const},{castTimer:.1},{swinging:true},{chargeRatio:.5}]){
      expect(atCourtSeat({...p,...state})).toBe(false);
    }
  });
  it('stages only the mesh and keeps the inlet, lip and operator visible on tall and wide screens',()=>{
    for(const aspect of [.45,.75,1,1.25,16/9,2.4]){
      const v=new CourtView(),p=visitor();
      const feet=p.position.clone();
      const frame=v.frame(p,enter,.02,aspect,true)!;
      const fov=frame.fov;
      expect(v.frame(p,{cycleTimePressed:true} as InputSnapshot,4,aspect,true)).toBe(frame);
      frame.updateMatrixWorld();
      expect(frame.fov).toBeGreaterThanOrEqual(fov);
      expect(p.seated).toBe(true);
      expect(p.position.equals(feet)).toBe(true);
      expect(p.group.position.z).toBe(deck.edge);
      for(const point of [p.group.position,new Vector3(canal.x,canal.water,canal.lip),
                         new Vector3(canal.x,canal.water,canal.inlet)]){
        const uv=point.clone().project(frame);
        expect(Math.abs(uv.x)).toBeLessThan(.97);
        expect(Math.abs(uv.y)).toBeLessThan(.95);
      }
    }
  });
  it('restores the saved pose on another F, movement, actions, reset or closing a menu',()=>{
    const p=visitor(),v=new CourtView();
    const facing=p.group.quaternion.clone();
    for(const event of [enter,{moveZ:1},{jumpPressed:true},{tabHeld:true},{operatorPressed:true},
      {lmbPressed:true},{ridePressed:true},{resetPressed:true},undefined]){
      v.frame(p,enter,.1,1,true);
      expect(p.seated).toBe(true);
      if(event)v.frame(p,event as InputSnapshot,.1,1,true);
      else v.close();
      expect(p.seated).toBe(false);
      expect(p.group.position.equals(p.position)).toBe(true);
      expect(p.group.quaternion.equals(facing)).toBe(true);
    }
  });
});
