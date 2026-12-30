import {expect,it} from 'vitest';
import {advance,departure,detour,relayWaves,result,stopBudget,street,warningSeconds} from '../src/escort/route';
import {Study} from '../src/story/Study';
import {closingWaves,shiftWaves} from '../src/escort/Handover';

it('bend warns eight seconds before each switch and admits the complete final wave',()=>{
  const s=departure(true,'bend');
  expect(relayWaves[6]).toEqual([68,'bridge','guard']);
  advance(s,29,0);expect(s.warning).toBe('alley');expect(warningSeconds(s)).toBe(8);
  advance(s,8,0);expect(s.warning).toBe(null);
  advance(s,23,0);expect(s.warning).toBe('both');expect(warningSeconds(s)).toBe(8);
  advance(s,8,0);expect(s.wave).toBe(3);expect(s.warning).toBe(null);
  advance(s,20,0);expect(result(s,1)).toBeUndefined();
  advance(s,17,0);s.lamps=1;expect(result(s,1)).toBe('success');
  expect(closingWaves.length).toBeLessThan(shiftWaves.length);
});
it('can no longer cover the whole route from its midpoint',()=>{
  const s=departure(true,'bend');
  expect(detour(0)).toBe(street.z);expect(detour(1)).toBe(street.z);
  expect(detour(.5)).toBeLessThan(street.z-2);
  advance(s,30,10);expect(s.progress).toBe(0);expect(stopBudget(s)).toBe(0);
  const late={...s};
  advance(late,.02,7);expect(result(late,1)).toBe('timeout');
  advance(s,105,6.5);expect(result(s,1)).toBe('success');
  const classic=departure(false,'classic');
  advance(classic,150,10);expect(result(classic,1)).toBe('success');
});
it('logs only opt-in results with hysteresis around the cart',()=>{
  const study=new Study(),s=departure(false,'bend');
  study.startTrip('bend',false);expect(study.report()).toBeUndefined();
  study.start();study.startTrip('bend',false);
  advance(s,2,8);study.trackTrip(s,-2);
  advance(s,10,0);study.trackTrip(s,.5);
  advance(s,18,0);study.trackTrip(s,2);
  study.endTrip('left',s);
  expect(study.report()?.trips).toEqual([{pace:'bend',guard:false,seconds:30,stopped:2,lamps:3,result:'left',
    changes:[{at:30,wave:2,to:'head'}],longestInputGap:30}]);
});
