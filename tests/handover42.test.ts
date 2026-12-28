import {it,expect} from 'vitest';
import {Handover,seam,allowed} from '../src/escort/Handover';
import {departure} from '../src/escort/route';

it('permits solo and only recruited companions, swapping the watch on direct control',()=>{
 expect(allowed('solo',false,false)).toBe(true);
 expect(allowed('guide',false,true)).toBe(false);
 expect(allowed('astra',true,false)).toBe(false);
 const h=new Handover('guide');
 expect(h.backup).toBe('guide');
 h.controlled='guide';expect(h.backup).toBe('amiya');
});
it('spends finite DP, cannot duplicate a post or reset its attack by reassigning',()=>{
 const h=new Handover('solo'),s=departure(false);
 expect(h.order('shield','bridge')).toBe(true);
 expect(h.order('shield','alley')).toBe(false);
 h.order('watch','alley');
 expect(h.dp).toBe(0);
 h.duties.shield.cooldown=15;
 expect(h.order('shield',null)).toBe(true);
 expect(h.order('shield',null)).toBe(false);
 expect(h.dp).toBe(1);
 for(let i=0;i<239;i++)h.advance(s,.05,seam,seam);
 expect(h.order('shield','alley')).toBe(false);
 h.advance(s,.05,seam,seam);
 expect(h.order('shield','alley')).toBe(true);
 expect(h.dp).toBe(1);
 expect(h.duties.shield.cooldown).toBeCloseTo(3);
 for(let i=0;i<1200;i++)h.advance(s,.05,seam,seam);
 expect(h.dp).toBe(9);
});
it('requires actual return and arrival of both people and does not refill a reserved rescue',()=>{
 const h=new Handover('solo'),s=departure(false);
 expect(h.check(seam)).toBe(false);
 const far={...seam,x:111};
 for(let i=0;i<540;i++)h.advance(s,.05,far,far);
 expect(h.waiting).toBe(true);
 expect(h.check(far)).toBe(false);
 const above={...seam,y:2.8};
 h.advance(s,.05,above,far); h.advance(s,.05,above,far);
 expect(h.charge).toBe(1);
 expect(h.check(above)).toBe(false);
 expect(h.check(seam)).toBe(true);
 expect(h.check(seam)).toBe(false);
 expect(h.link('counter')).toBe(false);
 h.credit();expect(h.link('rescue')).toBe(true);h.credit();
 expect(h.charge).toBe(0);
 const end={...seam,x:122};
 s.progress=1;
 expect(h.result(s,1,end,end)).toBeUndefined();
 for(let i=0;i<310;i++)h.advance(s,.05,h.rivet,end);
 expect(h.result(s,1,seam,end)).toBeUndefined();
 expect(h.result(s,1,end,end)).toBe('success');
 s.lamps=0;expect(h.result(s,1,end,end)).toBe('loss');
});

it('stops the wheels and inspection team for four full seconds while residents cross',()=>{
 const h=new Handover('solo',{route:'bypass',meal:false,crew:{kitchen:'helper',inspect:'rivet',east:'patrol'}});
 const s=departure(false);
 for(let n=0;n<370;n++)h.advance(s,.05,seam,seam);
 expect(h.check(h.meeting)).toBe(true);
 const before=s.progress;
 for(let n=0;n<79;n++)h.advance(s,.05,seam,seam);
 expect(s.progress).toBe(before);expect(h.rivet).toEqual(seam);
 h.advance(s,.05,seam,seam);
 expect(s.progress).toBe(before);expect(h.pedestrians).toBe(0);
 h.advance(s,.05,seam,seam);expect(s.progress).toBeGreaterThan(before);
});
