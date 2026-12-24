import {it,expect} from 'vitest';
import * as T from 'three';
import {preset} from '../src/recovery/sim/studio';
import {windowLight} from '../src/recovery/world/WindowLight';
it('lights the work area without crossing a partition or leaving residual light',()=>{
  const tex=new T.DataTexture(new Uint8Array(16*16*4),16,16);
  const run=windowLight(new T.Group(),{...preset(),dividers:[
    {level:0,a:{x:0,z:-2},b:{x:0,z:2},door:false}
  ]},[],0,4,4,tex,[]);
  const sky={day:0,dir:{x:0,y:1,z:0},rain:1,inspection:true};
  const p={x:-.4,z:.2};
  run(sky,p);
  const data=tex.image.data as Uint8Array;
  expect(data[4*(8*16+6)]).toBeGreaterThan(100);
  expect(data[4*(8*16+9)]).toBe(0);
  const v=tex.version;
  run(sky,p);
  expect(tex.version).toBe(v);
  run({...sky,inspection:false},p);
  expect(data.some(Boolean)).toBe(false);
});
