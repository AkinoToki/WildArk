import { expect,it } from 'vitest';
import { Group, PerspectiveCamera } from 'three';
import { releaseTour, tourPower } from '../src/review/ReleaseTour';
import { frameVista } from '../src/visuals/VistaCamera';
import { minePowered } from '../src/recovery/sim/mineCircuit';
import { stepRecovery } from '../src/recovery/sim/engine';
import { interlockDials } from '../src/recovery/world/MineMachinery';
import { stationNames } from '../src/recovery/world/MineGuide';

it('uses fixed release cameras at both desktop sizes without inheriting title pan',()=>{
  expect(Object.keys(releaseTour)).toEqual(['highland','lakeside','yard07','oldTown','board04']);
  for(const shot of Object.values(releaseTour)){
    const camera=new PerspectiveCamera(),hero=new Group();
    for (const [w,h,time] of [[1280,720,0],[1920,1080,23]]) {
      camera.aspect=w/h;
      frameVista(camera,hero,shot,time);
      expect(camera.position.toArray()).toEqual(shot.position);
      expect(camera.fov).toBe(shot.fov);
      expect(hero.visible).toBe(true);
    }
  }
});

it('isolates interlock and pump lighting states with unchanged prerequisites',()=>{
  const a=tourPower(true),b=tourPower(false);
  expect(a.pump.installedKits).toBe(b.pump.installedKits);
  expect(minePowered(a)).toBe(true);
  expect(minePowered(b)).toBe(false);
  expect(stepRecovery(a).pumpedMl).toBeGreaterThan(0);
  expect(stepRecovery(b).pumpedMl).toBe(0);
});

it('pairs each raised letter with its physical sensor, from left to right at the reset lever',()=>{
  expect(interlockDials.map(d=>d.symbol)).toEqual(stationNames.map(title=>title[0]));
  expect(interlockDials.map(d=>d.z)).toEqual([-10,-9,-8]);
  const state=tourPower(false);
  expect(interlockDials.map(d=>!!state[d.flag])).toEqual([false,true,true]);
  state.sample04=true;
  state.drain04=false;
  expect(interlockDials.map(d=>!!state[d.flag])).toEqual([true,true,false]);
});
