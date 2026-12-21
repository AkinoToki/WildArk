import {describe, expect, it} from 'vitest';
import {Group,Vector3} from 'three';
import {atCourtSeat,atOverlook,courtHint,CourtView} from '../src/east/CourtView';
import {canal,deck,jib,jibPoint} from '../src/east/CourtPlan';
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
  it('frames the standing visitor above the reservoir and returns to the same footing',()=>{
    for(const aspect of [.45,.75,1,1.25,16/9,2.4]){
      const p=visitor(),v=new CourtView();
      p.position.set(...jibPoint(8.4,.34));
      p.group.position.copy(p.position);
      const feet=p.position.clone(),rotation=p.group.quaternion.clone();
      expect(courtHint(p)).toContain('眺望');
      const frame=v.frame(p,enter,.01,aspect,true)!;
      expect(v.frame(p,idle,3.2,aspect,true)).toBe(frame);
      frame.updateMatrixWorld();
      expect(p.seated).toBe(false);
      expect(p.position.equals(feet)).toBe(true);
      expect(p.group.position.equals(feet)).toBe(false);
      expect(atOverlook({...p,position:p.group.position})).toBe(true);
      for(const point of [p.group.position,new Vector3(189,17.72,87),
        p.group.position.clone().add(new Vector3(0,2,0)),new Vector3(193,45.6,98)]){
        const uv=point.clone().project(frame);
        expect(Math.abs(uv.x)).toBeLessThan(.97);
        expect(Math.abs(uv.y)).toBeLessThan(.95);
      }
      expect(v.frame(p,{moveX:-1} as InputSnapshot,.02,aspect,true)).toBeUndefined();
      expect(p.group.position.equals(feet)).toBe(true);
      expect(p.group.quaternion.equals(rotation)).toBe(true);
      expect(v.frame(p,idle,.1,aspect,true)).toBeUndefined();
    }
  });
  it('only offers the second view on the outer part of the rotated beam at rest',()=>{
    const p=visitor(),v=new CourtView();
    for(const [u,v] of [[4,0],[8.3,1.09],[9,-1.18],[10.52,0]]) {
      p.position.set(...jibPoint(u,v));
      expect(atOverlook(p)).toBe(false);
    }
    p.position.set(...jibPoint(jib.length-1));
    for(const state of [{hp:0},{locomotion:'airborne' as const},{castTimer:.1},{swinging:true},{chargeRatio:.5}]){
      expect(atOverlook({...p,...state})).toBe(false);
    }
    expect(v.frame(p,enter,.01,1,false)).toBeUndefined();
    p.position.y-=.1;
    expect(v.frame(p,enter,.01,1,true)).toBeUndefined();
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
